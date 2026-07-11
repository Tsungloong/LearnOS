/** recording operations for BridgeSessionManager. */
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
/**
   * 往指定 bridge session 追加一条 assistant 消息（不触发 LLM）。
   * createIfMissing 仅用于真实外发成功后的主动通知记录。
   *
   * @param {string} sessionKey - bridge session 标识
   * @param {string} text - 要追加的 assistant 消息文本
   * @param {object} [opts] - { agentId?: string, createIfMissing?: boolean, meta?: object }
   * @returns {boolean}
   */
  export function recordAssistantMessage(this: any, sessionKey, text, opts: any = {}) {
    const agent = this._resolveAgent(opts, "recordAssistantMessage");
    try {
      const bridgeContext = this._buildBridgeContext(sessionKey, opts.meta, { ...opts, guest: false }, agent);
      const index = this.readIndex(agent);
      const raw = index[sessionKey];
      const existingFile = typeof raw === "string" ? raw : raw?.file || null;
      const bridgeDir = path.join(agent.sessionDir, "bridge");
      const sessionDir = path.join(bridgeDir, "owner");
      fs.mkdirSync(sessionDir, { recursive: true });

      let mgr = null;
      let sessionPath = null;
      if (existingFile) {
        sessionPath = path.join(bridgeDir, existingFile);
        if (fs.existsSync(sessionPath)) {
          mgr = SessionManager.open(sessionPath, path.dirname(sessionPath));
        } else if (!opts.createIfMissing) {
          log.warn(`recordAssistantMessage: session 文件不存在: ${sessionPath}`);
          return false;
        }
      } else if (!opts.createIfMissing) {
        log.warn(`recordAssistantMessage: sessionKey "${sessionKey}" 不存在`);
        return false;
      }

      if (!mgr) {
        const homeCwd = this._deps.getHomeCwd(agent.id) || process.cwd();
        mgr = SessionManager.create(homeCwd, sessionDir);
        sessionPath = mgr.getSessionFile?.() || null;
        if (!sessionPath) {
          log.warn(`recordAssistantMessage: new session path unavailable for "${sessionKey}"`);
          return false;
        }
      }

      mgr.appendMessage(this._buildRecordedAssistantMessage(agent, text));

      if (sessionPath) {
        this._rememberBridgeContext(sessionPath, bridgeContext);
        const { changed } = this._syncIndexEntry(index, sessionKey, raw, {
          bridgeDir,
          sessionPath,
          meta: this._bridgeContextMeta(bridgeContext, opts.meta || null),
        });
        if (changed) this.writeIndex(index, agent);
      }

      debugLog()?.log("bridge-session", `recorded assistant message to ${sessionKey} (${text.length} chars)`);
      return true;
    } catch (err) {
      log.error(`recordAssistantMessage failed: ${err.message}`);
      return false;
    }
  }

  /**
   * Back-compat wrapper used by slash/session ops.
   */
  export function injectMessage(this: any, sessionKey, text, opts: any = {}) {
    return this.recordAssistantMessage(sessionKey, text, { ...opts, createIfMissing: false });
  }

  export function _buildRecordedAssistantMessage(this: any, agent, text) {
    const mm = this._deps.getModelManager();
    const chatRef = agent.config?.models?.chat;
    const ref = (typeof chatRef === "object" && chatRef?.id && chatRef?.provider) ? chatRef : null;
    if (!ref) {
      throw new Error(t("error.bridgeAgentNoChatModel", { name: agent.agentName }));
    }
    const chatModel = findModel(mm.availableModels, ref.id, ref.provider);
    if (!chatModel) {
      throw new Error(t("error.bridgeAgentModelNotAvailable", { name: agent.agentName, model: `${ref.provider}/${ref.id}` }));
    }
    return {
      role: "assistant",
      content: [{ type: "text", text }],
      api: chatModel.api || "openai-completions",
      provider: chatModel.provider,
      model: chatModel.id,
      usage: zeroUsage(),
      stopReason: "stop",
      timestamp: Date.now(),
    };
  }
