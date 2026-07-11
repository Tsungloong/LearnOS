/** owner-options operations for BridgeSessionManager. */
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
   * 构造 owner 模式 bridge session 的 createAgentSession opts。
   * 从 executeExternalMessage 的 owner 分支抽出，以便 compactSession 复用同一配置。
   *
   * 纯函数（相对于 this._deps）：不写 _activeSessions，不落盘索引。
   *
   * @param {object} agent
   * @param {import('./model-manager.ts').ModelManager} mm
   * @param {string} homeCwd
   * @returns {object} sessionOpts for createAgentSession
   */
  export function _buildOwnerSessionOpts(this: any, agent, mm, homeCwd, sessionPathRef = { current: null }, targetModelRef = { current: null }, opts: any = {}) {
    const prefs = this._deps.getPreferences();
    const bridgePermissionMode = normalizeBridgePermissionMode(prefs?.bridge || {});
    const agentToolsSnapshot = typeof agent.getToolsSnapshot === "function"
      ? agent.getToolsSnapshot({
        forceMemoryEnabled: agent.memoryMasterEnabled !== false,
        ...(typeof agent.experienceEnabled === "boolean"
          ? { forceExperienceEnabled: agent.experienceEnabled === true }
          : {}),
      })
      : agent.tools;
    const { tools: baseTools, customTools: baseCustomTools } = this._deps.buildTools(
      homeCwd, agentToolsSnapshot,
      {
        workspace: homeCwd,
        agentDir: agent.agentDir,
        getSessionPath: () => sessionPathRef.current,
        getPermissionMode: () => bridgePermissionMode,
        allowHumanApproval: false,
        bridgeContext: opts.bridgeContext || null,
      },
    );

    // 使用 agent 配置的模型（必须是带 provider 的复合键对象）
    const ownerRef = agent.config?.models?.chat;
    const ref = (typeof ownerRef === "object" && ownerRef?.id && ownerRef?.provider) ? ownerRef : null;
    if (!ref) {
      throw new Error(t("error.bridgeAgentNoChatModel", { name: agent.agentName }));
    }
    const ownerModel = findModel(mm.availableModels, ref.id, ref.provider);
    if (!ownerModel) {
      throw new Error(t("error.bridgeAgentModelNotAvailable", { name: agent.agentName, model: `${ref.provider}/${ref.id}` }));
    }
    targetModelRef.current = ownerModel;

    // 快照 prompt，隔离于其他 session 的 prompt 变更（与 SessionCoordinator.createSession 一致）。
    // Bridge owner 是独立长期 session：普通消息复用它自己的持久 snapshot；
    // fresh compact 才刷新 snapshot。
    const promptSnapshot = normalizeSessionPromptSnapshot(opts.promptSnapshot)
      || this._buildOwnerPromptSnapshot(agent, homeCwd, opts.bridgeContext || null);
    const ownerResourceLoader = createPromptSnapshotResourceLoader(
      this._deps.getResourceLoader?.(),
      promptSnapshot,
    );
    const visionResourceLoader = withVisionContextInjectionExtension(ownerResourceLoader, {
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

    const allToolNames = uniqueToolNames([
      ...(baseTools || []).map((tool) => tool?.name),
      ...(baseCustomTools || []).map((tool) => tool?.name),
    ]);
    const restoredToolNames = this._normalizeToolNames(opts.toolNames);

    return {
      model: ownerModel,
      thinkingLevel: mm.resolveThinkingLevel(resolveModelDefaultThinkingLevel(
        ownerModel,
        normalizeSessionThinkingLevel(prefs?.thinking_level),
      )),
      resourceLoader: visionResourceLoader,
      tools: baseTools,
      customTools: baseCustomTools,
      settingsManager: this._createSettings(ownerModel),
      activeToolNames: restoredToolNames.length
        ? repairRestoredToolSnapshot(restoredToolNames, allToolNames)
        : allToolNames,
    };
  }
