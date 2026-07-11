/** compaction operations for BridgeSessionManager. */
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
   * 对指定 bridge session 执行真正的上下文压缩。
   *
   * 流程：
   *   1. 从 index 定位 jsonl 文件
   *   2. 若当前正 streaming → 抛错（禁止并发压缩+生成）
   *   3. SessionManager.open + createAgentSession 组装临时 owner session
   *   4. 读取压缩前 token 占用 → Hana cache-preserving compaction → 读取压缩后
   *   5. 不把临时 session 写入 _activeSessions（它不承担 LLM 生成，isStreaming 语义无关）
   *
   * 返回值为结构化对象，上层 /compact handler 负责消息文案。
   *
   * @param {string} sessionKey
   * @param {{ agentId?: string }} opts
   * @returns {Promise<{ tokensBefore: number|null, tokensAfter: number|null, contextWindow: number|null }>}
   */
  export async function compactSession(this: any, sessionKey, opts: any = {}) {
    // 1. 定位 agent
    let agent = this._resolveAgent(opts, "compactSession");
    agent = await this._ensureAgentRuntime(agent, "compactSession");

    // 2. 并发保护：正在生成回复时禁止压缩（SDK 内部冲突）
    const active = this._activeSessions.get(sessionKey);
    if (active?.isStreaming) {
      throw new Error("bridge compact: session is streaming, try again after the reply completes");
    }

    // 3. 读索引 → 拿到 jsonl 绝对路径
    const bridgeDir = path.join(agent.sessionDir, "bridge");
    const index = this.readIndex(agent);
    const raw = index[sessionKey];
    const entry = this._normalizeIndexEntry(raw);
    const existingFile = entry.file || null;
    if (!existingFile) {
      throw new Error(`bridge compact: session "${sessionKey}" not found or has no history`);
    }
    const sessionFilePath = path.join(bridgeDir, existingFile);
    if (!fs.existsSync(sessionFilePath)) {
      throw new Error(`bridge compact: session file missing on disk: ${sessionFilePath}`);
    }

    // 4. 打开 SessionManager + 组装 owner 模式 createAgentSession opts
    const mm = this._deps.getModelManager();
    const homeCwd = this._deps.getHomeCwd(agent.id) || process.cwd();
    const sessionDir = path.dirname(sessionFilePath);
    // #1285 读时结构修复：在 open 之前清理已落盘 bridge session 里的孤儿 toolResult entry。
    // 失败不阻塞 compaction（运行时 provider-compat 兜底仍会防 400）。
    try {
      const { repaired, removed } = repairOrphanToolResultEntriesInFile(sessionFilePath);
      if (repaired) {
        log.warn(
          `bridge compact reopen: ${path.basename(sessionFilePath)} 清理 ${removed} 条孤儿 toolResult `
          + `(父 tool_calls 属于 error/aborted assistant，会被 SDK 丢弃) — see #1285.`
        );
      }
    } catch (err) {
      log.warn(`orphan tool history repair failed for bridge compact ${path.basename(sessionFilePath)}: ${err.message}`);
    }
    this._repairInlineMediaHistory(sessionFilePath, "bridge compact reopen");
    const mgr = SessionManager.open(sessionFilePath, sessionDir);
    const bridgeContext = this.getBridgeContextForSessionPath(sessionFilePath, { agentId: agent.id })
      || this._buildBridgeContext(sessionKey, entry, { guest: false }, agent);
    const freshContext = opts.fresh === true
      ? this._buildOwnerFreshCompactContext(agent, homeCwd, { bridgeContext })
      : null;
    const restoredPromptSnapshot = normalizeSessionPromptSnapshot(entry.promptSnapshot);
    const promptSnapshot = freshContext?.promptSnapshot
      || restoredPromptSnapshot
      || this._buildOwnerPromptSnapshot(agent, homeCwd, bridgeContext);
    const sessionOpts = this._buildOwnerSessionOpts(agent, mm, homeCwd, { current: sessionFilePath }, { current: null }, {
      bridgeContext,
      promptSnapshot,
      toolNames: entry.toolNames,
    });
    const activeToolNames = this._normalizeToolNames(sessionOpts.activeToolNames);
    delete sessionOpts.activeToolNames;

    const { session } = await createAgentSession({
      cwd: homeCwd,
      sessionManager: mgr,
      authStorage: mm.authStorage,
      modelRegistry: mm.modelRegistry,
      ...sessionOpts,
    });
    if (activeToolNames.length) {
      session.setActiveToolsByName?.(activeToolNames);
    }

    try {
      // 5. 读 usage → compact → 读 usage
      const before = session.getContextUsage?.() ?? null;
      if (session.isCompacting) {
        throw new Error("bridge compact: already compacting");
      }
      let after = null;
      try {
        await compactSessionWithCachePreservation(session, undefined);
        after = session.getContextUsage?.() ?? null;
      } catch (err) {
        const noopReason = freshContext ? getFreshCompactNoopReason(err) : null;
        if (!noopReason) throw err;
        const tokensBefore = before?.tokens ?? null;
        return await this.markFreshCompactSatisfied(sessionKey, {
          agentId: agent.id,
          reason: opts.reason || "manual",
          now: opts.now || new Date(),
          noopReason,
          tokensBefore,
          tokensAfter: tokensBefore,
          contextWindow: before?.contextWindow ?? null,
        });
      }

      const result = {
        tokensBefore: before?.tokens ?? null,
        tokensAfter: after?.tokens ?? null,
        contextWindow: after?.contextWindow ?? before?.contextWindow ?? null,
      };

      if (freshContext) {
        const reason = opts.reason || "manual";
        const patch = buildFreshCompactMetaPatch({
          snapshot: freshContext.snapshot,
          reason,
          now: opts.now || new Date(),
          usage: result,
        });
        this._writeIndexEntryPatch(agent, sessionKey, {
          freshCompact: patch,
          promptSnapshot,
          ...(activeToolNames.length ? { toolNames: activeToolNames } : {}),
        });
        return { ...result, fresh: true, reason };
      }

      const shouldPersistToolNames = activeToolNames.length && !sameToolNames(activeToolNames, entry.toolNames);
      if (!restoredPromptSnapshot || shouldPersistToolNames) {
        const patch: any = {};
        if (!restoredPromptSnapshot) patch.promptSnapshot = promptSnapshot;
        if (activeToolNames.length) patch.toolNames = activeToolNames;
        this._writeIndexEntryPatch(agent, sessionKey, patch);
      }

      return result;
    } finally {
      await teardownSessionResources({
        session,
        label: `bridge.compactSession[${sessionKey}]`,
        warn: (msg) => log.warn(msg),
      } as any);
    }
  }

  export async function freshCompactSession(this: any, sessionKey, opts: any = {}) {
    return this.compactSession(sessionKey, {
      ...opts,
      fresh: true,
      reason: opts.reason || "manual",
    });
  }

  /** 创建 bridge 专用 settings：compaction 由 SDK 默认触发（contextWindow - 16384） */
  export function _createSettings(this: any, _model) {
    return createDefaultSettings();
  }
