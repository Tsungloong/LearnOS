/** context operations for BridgeSessionManager. */
import fs from "fs";
import path from "path";
import { createAgentSession, SessionManager } from "../../lib/pi-sdk/index.ts";
import { createDefaultSettings } from ".././session-defaults.ts";
import { compactSessionWithCachePreservation } from ".././session-compactor.ts";
import { repairOrphanToolResultEntriesInFile } from ".././session-health.ts";
import { debugLog, createModuleLogger } from "../../lib/debug-log.ts";
import { t, getLocale } from "../../lib/i18n.ts";
import { atomicWriteSync, safeReadJSON } from "../../shared/safe-fs.ts";
import { findModel } from "../../shared/model-ref.ts";
import { teardownSessionResources } from ".././session-teardown.ts";
import {
  pruneSessionInlineMediaHistory,
  repairSessionInlineMediaEntriesInFile,
} from ".././session-inline-media-prune.ts";
import { isAbortLikeError, prepareVisionInputForTextOnlyModel } from ".././vision-prepare.ts";
import { prepareModelImageInputsForPrompt } from ".././model-image-preprocess.ts";
import { withVisionContextInjectionExtension } from ".././vision-context-injector.ts";
import { normalizeBridgePermissionMode, SESSION_PERMISSION_MODES } from ".././session-permission-mode.ts";
import { uniqueToolNames } from "../../shared/tool-categories.ts";
import { collectMediaItems } from "../../lib/tools/media-details.ts";
import { formatSettingsUpdateText } from "../../lib/tools/settings-update-result.ts";
import { materializeBridgeInboundFiles } from "../../lib/session-files/bridge-inbound-files.ts";
import {
  modelSupportsDirectAudioInput,
  modelSupportsAudioInput,
  modelSupportsDirectVideoInput,
  modelSupportsVideoInput,
} from "../../shared/model-capabilities.ts";
import {
  appendBridgePromptLine,
  bridgeContextIndexMeta,
  buildBridgeContext,
} from "../../lib/bridge/bridge-context.ts";
import {
  buildFreshCompactMetaPatch,
  buildFreshCompactSnapshot,
  getFreshCompactNoopReason,
  normalizeFreshCompactNoopReason,
  shouldRunFreshCompact,
} from "../../lib/fresh-compact/policy.ts";
import {
  buildSessionPromptSnapshot,
  createPromptSnapshotResourceLoader,
  normalizeSessionPromptSnapshot,
} from ".././session-prompt-snapshot.ts";
import {
  normalizeSessionThinkingLevel,
  resolveModelDefaultThinkingLevel,
} from ".././session-thinking-level.ts";
import { repairRestoredToolSnapshot, sameToolNames } from ".././tool-snapshot-repair.ts";
import {
  log,
  assertVideoInputSupported,
  assertAudioInputSupported,
  buildPromptMediaOptions,
  getProviderMessageEndError,
  valueText,
  valueRecord,
  formatCronDaily,
  formatAutomationSchedule,
  formatBridgePlatform,
  resolveAutomationAgentLabel,
  formatAutomationSuggestionText,
  recordBridgeAssistantUsage,
  buildExternalMessageResult,
  zeroUsage,
  warnVisionContextInjection,
  readLastJsonlEntry,
  addAttachedImageMarkers,
} from "./helpers.ts";
export function _buildBridgeContext(this: any, sessionKey, meta: any = {}, opts: any = {}, agent = null) {
    return buildBridgeContext({
      ...(meta || {}),
      sessionKey,
      role: opts.guest === true ? "guest" : "owner",
      agentId: agent?.id || opts.agentId || null,
    }, getLocale());
  }

  export function _bridgeContextMeta(this: any, context, meta: any = {}) {
    return bridgeContextIndexMeta(context, meta || {});
  }

  export function _normalizeToolNames(this: any, value) {
    return uniqueToolNames(Array.isArray(value) ? value : []);
  }

  export function _buildPromptSnapshot(this: any, agent, systemPrompt, {
    appendSystemPrompt = null,
    skillsResult = null,
    agentsFilesResult = null,
  } = {}) {
    const baseResourceLoader = this._deps.getResourceLoader?.() || {};
    const skillsManager = this._deps.getSkills?.();
    return buildSessionPromptSnapshot({
      systemPrompt,
      appendSystemPrompt: appendSystemPrompt ?? baseResourceLoader.getAppendSystemPrompt?.() ?? [],
      skillsResult: skillsResult ?? (
        skillsManager?.getSkillsForAgent
          ? skillsManager.getSkillsForAgent(agent)
          : baseResourceLoader.getSkills?.()
      ),
      agentsFilesResult: agentsFilesResult ?? baseResourceLoader.getAgentsFiles?.(),
    });
  }

  export function _buildOwnerPromptSnapshot(this: any, agent, homeCwd, bridgeContext) {
    const ownerPromptBase = agent.buildSystemPrompt({
      cwdOverride: homeCwd,
      forceMemoryEnabled: agent.memoryMasterEnabled,
      ...(typeof agent.experienceEnabled === "boolean"
        ? { forceExperienceEnabled: agent.experienceEnabled === true }
        : {}),
    });
    const systemPrompt = appendBridgePromptLine(ownerPromptBase, bridgeContext, getLocale());
    return this._buildPromptSnapshot(agent, systemPrompt);
  }

  export function _buildGuestPromptSnapshot(this: any, agent, bridgeContext, opts: any = {}) {
    const bridgePromptLine = appendBridgePromptLine("", bridgeContext, getLocale()).trim();
    const parts = [agent.yuanPrompt, agent.publicIshiki, opts.contextTag, bridgePromptLine].filter(Boolean);
    return this._buildPromptSnapshot(agent, parts.join("\n\n"), {
      appendSystemPrompt: [],
      skillsResult: { skills: [], diagnostics: [] },
      agentsFilesResult: { agentsFiles: [] },
    });
  }

  export function _writeIndexEntryPatch(this: any, agent, sessionKey, patch) {
    const index = this.readIndex(agent);
    const raw = index[sessionKey];
    const entry = this._normalizeIndexEntry(raw);
    if (!entry.file) return false;
    Object.assign(entry, patch);
    index[sessionKey] = this._serializeIndexEntry(raw, entry);
    this.writeIndex(index, agent);
    return true;
  }

  export function _resolveBridgeSessionEntry(this: any, agent, sessionKey, operation) {
    const bridgeDir = path.join(agent.sessionDir, "bridge");
    const index = this.readIndex(agent);
    const raw = index[sessionKey];
    const entry = this._normalizeIndexEntry(raw);
    const existingFile = entry.file || null;
    if (!existingFile) {
      throw new Error(`bridge ${operation}: session "${sessionKey}" not found or has no history`);
    }
    const sessionFilePath = path.join(bridgeDir, existingFile);
    if (!fs.existsSync(sessionFilePath)) {
      throw new Error(`bridge ${operation}: session file missing on disk: ${sessionFilePath}`);
    }
    return { bridgeDir, index, raw, entry, sessionFilePath };
  }

  export function _buildFreshCompactSatisfactionPatch(this: any, agent, {
    now = new Date(),
    reason = "daily", usage = {} as any,
    bridgeContext = null,
  } = {}) {
    const homeCwd = this._deps.getHomeCwd(agent.id) || process.cwd();
    const freshContext = this._buildOwnerFreshCompactContext(agent, homeCwd, { bridgeContext });
    const patch = buildFreshCompactMetaPatch({
      snapshot: freshContext.snapshot,
      reason,
      now,
      usage,
    });
    return {
      patch,
      promptSnapshot: freshContext.promptSnapshot,
    };
  }

  export function isFreshCompactAlreadySatisfied(this: any, sessionKey, opts: any = {}) {
    const agent = this._resolveAgent(opts, "fresh compact inspect");
    const sessionPath = opts.sessionPath || this._resolveBridgeSessionEntry(agent, sessionKey, "fresh compact inspect").sessionFilePath;
    const lastEntry = readLastJsonlEntry(sessionPath);
    if (lastEntry?.type === "compaction") {
      return { satisfied: true, reason: "already_compacted" };
    }
    return { satisfied: false, reason: null };
  }

  export async function markFreshCompactSatisfied(this: any, sessionKey, opts: any = {}) {
    const agent = this._resolveAgent(opts, "fresh compact mark");
    const { entry, sessionFilePath } = this._resolveBridgeSessionEntry(agent, sessionKey, "fresh compact mark");
    const bridgeContext = this.getBridgeContextForSessionPath(sessionFilePath, { agentId: agent.id })
      || this._buildBridgeContext(sessionKey, entry, { guest: false }, agent);
    const noopReason = normalizeFreshCompactNoopReason(opts.noopReason);
    const before = typeof opts.tokensBefore === "number" ? opts.tokensBefore : null;
    const after = typeof opts.tokensAfter === "number"
      ? opts.tokensAfter
      : (before ?? null);
    const contextWindow = typeof opts.contextWindow === "number" ? opts.contextWindow : null;
    const usage = {
      tokensBefore: before,
      tokensAfter: after,
      contextWindow,
    };
    const { patch, promptSnapshot } = this._buildFreshCompactSatisfactionPatch(agent, {
      now: opts.now || new Date(),
      reason: opts.reason || "daily",
      usage,
      bridgeContext,
    });
    this._writeIndexEntryPatch(agent, sessionKey, { freshCompact: patch, promptSnapshot });
    return {
      tokensBefore: before,
      tokensAfter: after,
      contextWindow,
      fresh: true,
      reason: opts.reason || "daily",
      noop: !!noopReason,
      noopReason,
    };
  }

  export function _rememberBridgeContext(this: any, sessionPath, context) {
    if (!sessionPath || context?.isBridgeSession !== true) return;
    const raw = { ...context };
    delete raw.platformLabel;
    delete raw.notificationHint;
    // 派生字段：重建时由 buildBridgeContext 按平台声明表附加，不缓存代码版本化的能力对象
    delete raw.interactionCapabilities;
    this._sessionPathBridgeContexts.set(path.resolve(sessionPath), raw);
  }

  export function getBridgeContextForSessionPath(this: any, sessionPath, opts: any = {}) {
    if (!sessionPath) return null;
    const resolved = path.resolve(sessionPath);
    const cached = this._sessionPathBridgeContexts.get(resolved);
    if (cached) return buildBridgeContext(cached, getLocale());

    const agents = opts.agentId
      ? [this._resolveAgent(opts, "getBridgeContextForSessionPath")]
      : this._listAgentsForReconcile();
    for (const agent of agents) {
      const index = this.readIndex(agent);
      const bridgeDir = path.join(agent.sessionDir, "bridge");
      for (const [sessionKey, raw] of Object.entries(index)) {
        const entry = this._normalizeIndexEntry(raw);
        if (!entry.file) continue;
        const entryPath = path.resolve(bridgeDir, entry.file);
        if (entryPath !== resolved) continue;
        const fileRoot = String(entry.file).split(/[\\/]/)[0];
        return buildBridgeContext({
          ...entry,
          role: entry.role || (fileRoot === "guests" ? "guest" : "owner"),
          sessionKey,
          agentId: agent.id,
        }, getLocale());
      }
    }
    return null;
  }

  export function recordCustomEntryForSessionPath(this: any, sessionPath, customType, data, opts: any = {}) {
    if (!sessionPath) throw new Error("recordCustomEntryForSessionPath: sessionPath is required");
    if (!customType) throw new Error("recordCustomEntryForSessionPath: customType is required");
    const context = this.getBridgeContextForSessionPath(sessionPath, opts);
    if (context?.isBridgeSession !== true) return null;

    const resolved = path.resolve(sessionPath);
    for (const session of this._activeSessions.values()) {
      const activePath = session?.sessionManager?.getSessionFile?.();
      if (!activePath || path.resolve(activePath) !== resolved) continue;
      if (typeof session.sessionManager?.appendCustomEntry !== "function") {
        throw new Error("recordCustomEntryForSessionPath: active bridge session does not support custom entries");
      }
      session.sessionManager.appendCustomEntry(customType, data);
      return { ok: true, mode: "bridge-live" };
    }

    if (!fs.existsSync(resolved)) {
      throw new Error(`recordCustomEntryForSessionPath: session file not found: ${sessionPath}`);
    }
    const manager = SessionManager.open(resolved, path.dirname(resolved));
    manager.appendCustomEntry(customType, data);
    return { ok: true, mode: "bridge-file" };
  }

  export function _buildOwnerFreshCompactContext(this: any, agent, homeCwd, opts: any = {}) {
    const prefs = this._deps.getPreferences();
    const mm = this._deps.getModelManager();
    const chatRef = agent.config?.models?.chat;
    const ref = (typeof chatRef === "object" && chatRef?.id && chatRef?.provider) ? chatRef : null;
    const ownerModel = ref ? findModel(mm.availableModels, ref.id, ref.provider) : null;
    const bridgeContext = opts.bridgeContext || null;
    const promptSnapshot = this._buildOwnerPromptSnapshot(agent, homeCwd, bridgeContext);
    const state = {
      bridgePermissionMode: normalizeBridgePermissionMode(prefs?.bridge || {}),
      bridgeReadOnly: normalizeBridgePermissionMode(prefs?.bridge || {}) === SESSION_PERMISSION_MODES.READ_ONLY,
      experienceEnabled: agent.experienceEnabled === true,
      memoryMasterEnabled: agent.memoryMasterEnabled !== false,
      model: chatRef || null,
      thinkingLevel: resolveModelDefaultThinkingLevel(ownerModel, normalizeSessionThinkingLevel(prefs?.thinking_level)),
    };
    return {
      promptSnapshot,
      systemPrompt: promptSnapshot.systemPrompt,
      snapshot: buildFreshCompactSnapshot({ systemPrompt: promptSnapshot.systemPrompt, state }),
    };
  }

  export function listDailyFreshCompactTargets(this: any, agent, { now = new Date() } = {}) {
    const index = this.readIndex(agent);
    const bridgeDir = path.join(agent.sessionDir, "bridge");
    const targets = [];
    for (const [sessionKey, raw] of Object.entries(index)) {
      const entry = this._normalizeIndexEntry(raw);
      if (!entry.file) continue;
      const root = String(entry.file).split(/[\\/]/)[0];
      if (root !== "owner") continue;
      const sessionPath = path.join(bridgeDir, entry.file);
      if (!fs.existsSync(sessionPath)) continue;
      if (this.isSessionStreaming(sessionKey)) continue;
      const decision = shouldRunFreshCompact({ meta: entry, now });
      if (decision.run) {
        targets.push({ sessionKey, sessionPath, reason: decision.reason || "daily" });
      }
    }
    return targets;
  }
