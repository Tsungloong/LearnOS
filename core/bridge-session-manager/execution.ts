/** execution operations for BridgeSessionManager. */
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
   * 执行外部平台消息：找到或创建持久 session，prompt 并捕获回复文本。
   *
   * 结果为结构化对象，正文 / 错误 / 截断三者正交（#1607）：
   *   - text: 可见正文（trim 后，空则 null）。provider/transport 出错时仍保留已生成的 partial text
   *   - toolMedia: 工具 details.media 合约产出的媒体
   *   - error: provider/transport 层错误信息（诊断用，发送侧不得将其作为聊天正文发出）
   *   - truncated: 正文是否因错误而不完整
   * 返回 null 仅出现在 prompt 开始前被中止（如 vision prepare 抛 AbortError）；
 * 流中中止（stopReason "aborted"）会正常 resolve 并返回已生成的 partial，error 为 null。
   *
   * @param {string} prompt - 格式化后的用户消息
   * @param {string} sessionKey - 会话标识（如 tg_dm_12345）
   * @param {object} [meta] - 元数据（name, avatarUrl, userId）
   * @param {object} [opts] - { guest: boolean, contextTag?: string, onDelta? }
   * @returns {Promise<{text: string|null, toolMedia: any[], error: string|null, truncated: boolean}|null>}
   */
  export async function executeExternalMessage(this: any, prompt, sessionKey, meta, opts: any = {}) {
    // 捕获状态提升到 try 外：错误路径（含 transport throw）也必须拿得到已生成内容（#1607）
    let capturedText = "";
    let providerErrorMessage = null;
    // 工具 details.media 收集器（被动提取 tool_execution_end 事件）
    const toolMediaUrls = [];
    try {
      let promptText = prompt;
      const isGuest = opts.guest === true;
      let agent = this._resolveAgent(opts, "executeExternalMessage");
      agent = await this._ensureAgentRuntime(agent, "executeExternalMessage");
      const bridgeContext = this._buildBridgeContext(sessionKey, meta, opts, agent);
      const mm = this._deps.getModelManager();
      const bridgeDir = path.join(agent.sessionDir, "bridge");
      const subDir = opts.guest ? "guests" : "owner";
      const sessionDir = path.join(bridgeDir, subDir);
      fs.mkdirSync(sessionDir, { recursive: true });

      // 查找已有 session（兼容旧格式字符串和新格式对象）
      const index = this.readIndex(agent);
      const raw = index[sessionKey];
      const entry = this._normalizeIndexEntry(raw);
      const existingFile = typeof raw === "string" ? raw : raw?.file || null;
      const previousRole = this._inferIndexEntryRole(entry, existingFile);
      const currentRole = bridgeContext.role || (isGuest ? "guest" : "owner");
      const roleChanged = !!previousRole && previousRole !== currentRole;
      let promptSnapshot = roleChanged ? null : normalizeSessionPromptSnapshot(entry.promptSnapshot);
      const existingPath = existingFile ? path.join(bridgeDir, existingFile) : null;

      let mgr;
      let reopenError = null;
      if (existingPath && !roleChanged) {
        // #1285 读时结构修复：在 open 之前清理已落盘 bridge session 里的孤儿 toolResult entry。
        // 失败不阻塞 restore（运行时 provider-compat 兜底仍会防 400）。
        try {
          const { repaired, removed } = repairOrphanToolResultEntriesInFile(existingPath);
          if (repaired) {
            log.warn(
              `bridge session restore: ${path.basename(existingPath)} 清理 ${removed} 条孤儿 toolResult `
              + `(父 tool_calls 属于 error/aborted assistant，会被 SDK 丢弃) — see #1285.`
            );
          }
        } catch (err) {
          log.warn(`orphan tool history repair failed for bridge ${path.basename(existingPath)}: ${err.message}`);
        }
        this._repairInlineMediaHistory(existingPath, "bridge session restore");
        try {
          mgr = SessionManager.open(existingPath, sessionDir);
        } catch (err) {
          reopenError = err;
          mgr = null;
          log.warn(`existing session open failed (${sessionKey}): ${err.message}; creating a new session and rebinding index`);
          debugLog()?.log("bridge-session", `open failed for ${sessionKey}: ${err.message}`);
        }
      }
      const homeCwd = this._deps.getHomeCwd(agent.id) || process.cwd();
      if (!mgr) {
        mgr = SessionManager.create(homeCwd, sessionDir);
      }

      let sessionOpts;
      const sessionPathRef = { current: null };
      const targetModelRef = { current: null };

      if (isGuest) {
        // guest 模式：yuan + public-ishiki + contextTag，主模型，无工具
        promptSnapshot ||= this._buildGuestPromptSnapshot(agent, bridgeContext, opts);
        const guestResourceLoaderBase = createPromptSnapshotResourceLoader(
          this._deps.getResourceLoader?.(),
          promptSnapshot,
        );
        const guestResourceLoader = withVisionContextInjectionExtension(guestResourceLoaderBase, {
          path: "hana-vision-context-injection",
          sessionPathRef,
          targetModelRef,
          getVisionBridge: () => this._deps.getVisionBridge?.(),
          isVisionAuxiliaryEnabled: () => this._deps.isVisionAuxiliaryEnabled?.() === true,
          warn: warnVisionContextInjection,
          resolveSessionFile: ({ fileId, filePath, sessionPath }) => {
            const lookupSessionPath = sessionPath || sessionPathRef.current || null;
            if (fileId) return this._deps.getSessionFile?.(fileId, { sessionPath: lookupSessionPath });
            if (filePath) return this._deps.getSessionFileByPath?.(filePath, { sessionPath: lookupSessionPath });
            return null;
          },
        });

        // 使用 agent 配置的模型，而非 defaultModel。
        // migration #5 之后 models.chat 必为 {id, provider} 对象；缺 provider 视为未配置。
        const chatRef = agent.config?.models?.chat;
        const ref = (typeof chatRef === "object" && chatRef?.id && chatRef?.provider) ? chatRef : null;
        if (!ref) {
          throw new Error(t("error.bridgeAgentNoChatModel", { name: agent.agentName }));
        }
        const chatModel = findModel(mm.availableModels, ref.id, ref.provider);
        if (!chatModel) {
          throw new Error(t("error.bridgeAgentModelNotAvailable", { name: agent.agentName, model: `${ref.provider}/${ref.id}` }));
        }
        targetModelRef.current = chatModel;

        sessionOpts = {
          model: chatModel,
          thinkingLevel: "off",
          resourceLoader: guestResourceLoader,
          tools: [],
          customTools: [],
          settingsManager: this._createSettings(chatModel),
        };
      } else {
        // owner 模式：完整 agent。抽出 _buildOwnerSessionOpts 后，compactSession 也能复用同一构造逻辑
        promptSnapshot ||= this._buildOwnerPromptSnapshot(agent, homeCwd, bridgeContext);
        sessionOpts = this._buildOwnerSessionOpts(agent, mm, homeCwd, sessionPathRef, targetModelRef, {
          bridgeContext,
          promptSnapshot,
          toolNames: entry.toolNames,
        });
      }
      const activeToolNames = this._normalizeToolNames(sessionOpts.activeToolNames);
      delete sessionOpts.activeToolNames;

      const { session } = await createAgentSession({
        cwd: homeCwd,
        sessionManager: mgr,
        authStorage: mm.authStorage,
        modelRegistry: mm.modelRegistry,
        ...sessionOpts,
      });

      const activeSessionPath = session.sessionManager?.getSessionFile?.() || null;
      sessionPathRef.current = activeSessionPath;
      targetModelRef.current = session.model || sessionOpts.model || targetModelRef.current || null;
      if (activeToolNames.length) {
        session.setActiveToolsByName?.(activeToolNames);
      }
      this._rememberBridgeContext(activeSessionPath, bridgeContext);
      this._activeSessions.set(sessionKey, session);
      this._activeSessionRoles.set(sessionKey, currentRole);

      let displayAttachments = [];
      if (opts.inboundFiles?.length && !activeSessionPath) {
        throw new Error("bridge inbound files require a resolved sessionPath");
      }
      if (opts.inboundFiles?.length && activeSessionPath) {
        const materialized = await materializeBridgeInboundFiles({
          hanakoHome: this._deps.getHanakoHome?.(),
          sessionPath: activeSessionPath,
          files: opts.inboundFiles,
          registerSessionFile: this._deps.registerSessionFile,
        });
        if (materialized.imageAttachmentPaths.length) {
          promptText = addAttachedImageMarkers(promptText, materialized.imageAttachmentPaths);
          opts = {
            ...opts,
            imageAttachmentPaths: [
              ...(opts.imageAttachmentPaths || []),
              ...materialized.imageAttachmentPaths,
            ],
          };
        }
        displayAttachments = materialized.displayAttachments || [];
      }

      this._emitSessionEvent({ type: "session_status", isStreaming: true }, activeSessionPath);
      const displayMessage = {
        timestamp: Date.now(),
        ...(opts.displayMessage || {}),
        text: opts.displayMessage?.text ?? promptText,
        source: opts.displayMessage?.source || "bridge",
        bridgeSessionKey: sessionKey,
      };
      if (displayAttachments.length && !displayMessage.attachments?.length) {
        displayMessage.attachments = displayAttachments;
      }
      this._emitSessionEvent({
        type: "session_user_message",
        message: displayMessage,
      }, activeSessionPath);

      // 捕获文本输出（capturedText / providerErrorMessage 声明见方法顶部）
      const unsub = session.subscribe((event) => {
        recordBridgeAssistantUsage({
          ledger: this._deps.getUsageLedger?.(),
          event,
          sessionPath: activeSessionPath,
          agent,
          model: session.model,
          bridgeContext,
        });
        if (event.type === "message_update") {
          const sub = event.assistantMessageEvent;
          if (sub?.type === "text_delta") {
            const delta = sub.delta || "";
            capturedText += delta;
            try { opts.onDelta?.(delta, capturedText); } catch {}
          }
        } else if (event.type === "tool_execution_end" && !event.isError) {
          toolMediaUrls.push(...collectMediaItems(event.result?.details?.media));
          const automationSuggestionText = formatAutomationSuggestionText(
            event.result?.details?.automationSuggestion || event.result?.details?.automationSuggestions,
            {
              getAgentById: this._deps.getAgentById,
              bridgeContext,
            },
          );
          if (automationSuggestionText) {
            capturedText += (capturedText ? "\n\n" : "") + automationSuggestionText;
          }
          const card = event.result?.details?.card;
          if (card?.description) {
            capturedText += (capturedText ? "\n\n" : "") + card.description;
          }
          const settingsUpdateText = formatSettingsUpdateText(event.result?.details?.settingsUpdate);
          if (settingsUpdateText) {
            capturedText += (capturedText ? "\n\n" : "") + settingsUpdateText;
          }
        }
        const messageEndError = getProviderMessageEndError(event);
        if (messageEndError) providerErrorMessage = messageEndError;
        this._emitSessionEvent(event, activeSessionPath);
      });

      try {
        const abortController = new AbortController();
        this._prePromptAbortControllers.set(sessionKey, abortController);
        ({ text: promptText, opts } = await prepareVisionInputForTextOnlyModel({
          targetModel: session.model,
          text: promptText,
          opts,
          sessionPath: activeSessionPath,
          getVisionBridge: () => this._deps.getVisionBridge?.(),
          visionPolicyTarget: {
            isVisionAuxiliaryEnabled: this._deps.isVisionAuxiliaryEnabled,
          },
          warn: (msg) => log.warn(msg),
          signal: abortController.signal,
        }));
        ({ text: promptText, opts } = await prepareModelImageInputsForPrompt({
          text: promptText,
          opts,
          signal: abortController.signal,
        }));
        if (this._prePromptAbortControllers.get(sessionKey) === abortController) {
          this._prePromptAbortControllers.delete(sessionKey);
        }
        assertVideoInputSupported(session.model, opts?.videos);
        assertAudioInputSupported(session.model, opts?.audios);
        const promptOpts = buildPromptMediaOptions(opts);
        const nativeMediaTurn = this._deps.beginCurrentTurnNativeMedia?.(activeSessionPath, opts);
        try {
          await session.prompt(promptText, promptOpts);
        } finally {
          this._deps.endCurrentTurnNativeMedia?.(nativeMediaTurn);
        }
      } finally {
        this._prePromptAbortControllers.delete(sessionKey);
        try {
          pruneSessionInlineMediaHistory(session);
        } catch (err) {
          log.warn(`bridge inline media prune failed (${sessionKey}): ${err?.message || err}`);
        }
        await teardownSessionResources({
          session,
          unsub,
          label: `bridge.executeExternalMessage[${sessionKey}]`,
          warn: (msg) => log.warn(msg),
        });
        this._activeSessions.delete(sessionKey);
        this._activeSessionRoles.delete(sessionKey);
        this._emitSessionEvent({ type: "session_status", isStreaming: false }, activeSessionPath);
      }

      // 更新索引 + 元数据
      const sessionPath = activeSessionPath || session.sessionManager?.getSessionFile?.();
      if (sessionPath) {
        const { changed, file } = this._syncIndexEntry(index, sessionKey, raw, {
          bridgeDir,
          sessionPath,
          resetRoleBoundState: roleChanged,
          meta: {
            ...this._bridgeContextMeta(bridgeContext, meta),
            promptSnapshot,
            ...(activeToolNames.length ? { toolNames: activeToolNames } : {}),
          },
        });
        if (changed) {
          if (existingFile && existingFile !== file) {
            debugLog()?.log("bridge-session", `rebound ${sessionKey}: ${existingFile} -> ${file}`);
            if (reopenError) {
              log.log(`${sessionKey} 已自愈：${existingFile} -> ${file}`);
            }
          }
          this.writeIndex(index, agent);
        }
      }
      if (!isGuest && sessionPath) {
        try {
          agent.memoryTicker?.notifyTurn?.(sessionPath);
        } catch (err) {
          log.warn(`bridge memory notifyTurn failed (${sessionKey}): ${err?.message || err}`);
        }
      }
      if (toolMediaUrls.length) {
        debugLog()?.log("bridge-session", `tool media → ${toolMediaUrls.length} url(s) via details.media`);
      }
      return buildExternalMessageResult({
        capturedText,
        toolMedia: toolMediaUrls,
        error: providerErrorMessage,
      });
    } catch (err) {
      if (isAbortLikeError(err)) return null;
      log.error(`external message failed (${sessionKey}): ${err.message}`);
      return buildExternalMessageResult({
        capturedText,
        toolMedia: toolMediaUrls,
        // message_end 携带的 provider 错误（若有）比 transport throw 更贴近根因，优先保留
        error: providerErrorMessage || err.message || String(err),
      });
    }
  }

  /**
   * 向正在 streaming 的 bridge session 注入 steer 消息
   * @param {string} sessionKey
   * @param {string} text
   * @returns {boolean} 是否成功注入
   */
  export function steerSession(this: any, sessionKey, text, opts: any = {}) {
    if (!this._activeSessionRoleMatches(sessionKey, opts.role)) return false;
    const session = this._activeSessions.get(sessionKey);
    if (!session?.isStreaming) return false;
    session.steer(text);
    return true;
  }
