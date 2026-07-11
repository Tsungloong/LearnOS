/** Stable BridgeSessionManager facade. */
/* eslint-disable prefer-rest-params, @typescript-eslint/no-unused-vars -- preserve signatures while forwarding exact arguments */
import fs from "fs";
import path from "path";
import { createAgentSession, SessionManager } from "../lib/pi-sdk/index.ts";
import { createDefaultSettings } from "./session-defaults.ts";
import { compactSessionWithCachePreservation } from "./session-compactor.ts";
import { repairOrphanToolResultEntriesInFile } from "./session-health.ts";
import { debugLog, createModuleLogger } from "../lib/debug-log.ts";
import { t, getLocale } from "../lib/i18n.ts";
import { atomicWriteSync, safeReadJSON } from "../shared/safe-fs.ts";
import { findModel } from "../shared/model-ref.ts";
import { teardownSessionResources } from "./session-teardown.ts";
import {
  pruneSessionInlineMediaHistory,
  repairSessionInlineMediaEntriesInFile,
} from "./session-inline-media-prune.ts";
import { isAbortLikeError, prepareVisionInputForTextOnlyModel } from "./vision-prepare.ts";
import { prepareModelImageInputsForPrompt } from "./model-image-preprocess.ts";
import { withVisionContextInjectionExtension } from "./vision-context-injector.ts";
import { normalizeBridgePermissionMode, SESSION_PERMISSION_MODES } from "./session-permission-mode.ts";
import { uniqueToolNames } from "../shared/tool-categories.ts";
import { collectMediaItems } from "../lib/tools/media-details.ts";
import { formatSettingsUpdateText } from "../lib/tools/settings-update-result.ts";
import { materializeBridgeInboundFiles } from "../lib/session-files/bridge-inbound-files.ts";
import {
  modelSupportsDirectAudioInput,
  modelSupportsAudioInput,
  modelSupportsDirectVideoInput,
  modelSupportsVideoInput,
} from "../shared/model-capabilities.ts";
import {
  appendBridgePromptLine,
  bridgeContextIndexMeta,
  buildBridgeContext,
} from "../lib/bridge/bridge-context.ts";
import {
  buildFreshCompactMetaPatch,
  buildFreshCompactSnapshot,
  getFreshCompactNoopReason,
  normalizeFreshCompactNoopReason,
  shouldRunFreshCompact,
} from "../lib/fresh-compact/policy.ts";
import {
  buildSessionPromptSnapshot,
  createPromptSnapshotResourceLoader,
  normalizeSessionPromptSnapshot,
} from "./session-prompt-snapshot.ts";
import {
  normalizeSessionThinkingLevel,
  resolveModelDefaultThinkingLevel,
} from "./session-thinking-level.ts";
import { repairRestoredToolSnapshot, sameToolNames } from "./tool-snapshot-repair.ts";
import * as lifecycleIndex from "./bridge-session-manager/lifecycle-index.ts";
import * as bridgeContextOps from "./bridge-session-manager/context.ts";
import * as externalExecution from "./bridge-session-manager/execution.ts";
import * as messageRecording from "./bridge-session-manager/recording.ts";
import * as ownerOptions from "./bridge-session-manager/owner-options.ts";
import * as bridgeCompaction from "./bridge-session-manager/compaction.ts";
export class BridgeSessionManager {
  declare _activeSessionRoles: any;
  declare _activeSessions: any;
  declare _deps: any;
  declare _prePromptAbortControllers: any;
  declare _sessionPathBridgeContexts: any;
  /**
   * @param {object} deps - 注入依赖（不持有 engine 引用）
   * @param {() => object} deps.getAgent - 返回当前 agent（需 sessionDir, yuanPrompt）
   * @param {(id: string) => object|null} deps.getAgentById - 按 ID 获取 agent
   * @param {() => Map<string, object>|object[]|undefined} [deps.getAgents] - 返回所有 agent（reconcile 用）
   * @param {() => import('./model-manager.ts').ModelManager} deps.getModelManager
   * @param {() => object} deps.getResourceLoader
   * @param {() => object} deps.getPreferences
   * @param {(cwd: string, customTools?, opts?) => {tools: any[], customTools: any[]}} deps.buildTools
   * @param {() => string} deps.getHomeCwd
   * @param {() => boolean} [deps.isVisionAuxiliaryEnabled]
   */
  constructor(deps) {
    this._deps = deps;
    this._activeSessions = new Map();
    this._activeSessionRoles = new Map();
    this._prePromptAbortControllers = new Map();
    this._sessionPathBridgeContexts = new Map();
  }

  /** 活跃 bridge sessions（供 bridge-manager abort 用） */
  get activeSessions() { return this._activeSessions; }
  _emitSessionEvent(event, sessionPath){
    return lifecycleIndex._emitSessionEvent.apply(this, arguments as any);
  }
  _repairInlineMediaHistory(sessionPath, label){
    return lifecycleIndex._repairInlineMediaHistory.apply(this, arguments as any);
  }
  isSessionStreaming(sessionKey, opts: any = {}){
    return lifecycleIndex.isSessionStreaming.apply(this, arguments as any);
  }
  async abortSession(sessionKey){
    return lifecycleIndex.abortSession.apply(this, arguments as any);
  }
  _indexPath(agent){
    return lifecycleIndex._indexPath.apply(this, arguments as any);
  }
  _resolveAgent( opts: any = {}, operation = "operation"){
    return lifecycleIndex._resolveAgent.apply(this, arguments as any);
  }
  async _ensureAgentRuntime(agent, operation){
    return lifecycleIndex._ensureAgentRuntime.apply(this, arguments as any);
  }
  _listAgentsForReconcile(){
    return lifecycleIndex._listAgentsForReconcile.apply(this, arguments as any);
  }
  _activeSessionRoleMatches(sessionKey, role){
    return lifecycleIndex._activeSessionRoleMatches.apply(this, arguments as any);
  }
  reconcile(){
    return lifecycleIndex.reconcile.apply(this, arguments as any);
  }
  readIndex(agent){
    return lifecycleIndex.readIndex.apply(this, arguments as any);
  }
  writeIndex(index, agent){
    return lifecycleIndex.writeIndex.apply(this, arguments as any);
  }
  _normalizeIndexEntry(raw){
    return lifecycleIndex._normalizeIndexEntry.apply(this, arguments as any);
  }
  _serializeIndexEntry(previousRaw, entry){
    return lifecycleIndex._serializeIndexEntry.apply(this, arguments as any);
  }
  _inferIndexEntryRole(entry, file){
    return lifecycleIndex._inferIndexEntryRole.apply(this, arguments as any);
  }
  _relativeBridgeFile(bridgeDir, sessionPath){
    return lifecycleIndex._relativeBridgeFile.apply(this, arguments as any);
  }
  _syncIndexEntry(index, sessionKey, previousRaw, { bridgeDir, sessionPath, meta, resetRoleBoundState = false }){
    return lifecycleIndex._syncIndexEntry.apply(this, arguments as any);
  }
  _buildBridgeContext(sessionKey, meta: any = {}, opts: any = {}, agent = null){
    return bridgeContextOps._buildBridgeContext.apply(this, arguments as any);
  }
  _bridgeContextMeta(context, meta: any = {}){
    return bridgeContextOps._bridgeContextMeta.apply(this, arguments as any);
  }
  _normalizeToolNames(value){
    return bridgeContextOps._normalizeToolNames.apply(this, arguments as any);
  }
  _buildPromptSnapshot(agent, systemPrompt, {
    appendSystemPrompt = null,
    skillsResult = null,
    agentsFilesResult = null,
  } = {}){
    return bridgeContextOps._buildPromptSnapshot.apply(this, arguments as any);
  }
  _buildOwnerPromptSnapshot(agent, homeCwd, bridgeContext){
    return bridgeContextOps._buildOwnerPromptSnapshot.apply(this, arguments as any);
  }
  _buildGuestPromptSnapshot(agent, bridgeContext, opts: any = {}){
    return bridgeContextOps._buildGuestPromptSnapshot.apply(this, arguments as any);
  }
  _writeIndexEntryPatch(agent, sessionKey, patch){
    return bridgeContextOps._writeIndexEntryPatch.apply(this, arguments as any);
  }
  _resolveBridgeSessionEntry(agent, sessionKey, operation){
    return bridgeContextOps._resolveBridgeSessionEntry.apply(this, arguments as any);
  }
  _buildFreshCompactSatisfactionPatch(agent, {
    now = new Date(),
    reason = "daily", usage = {} as any,
    bridgeContext = null,
  } = {}){
    return bridgeContextOps._buildFreshCompactSatisfactionPatch.apply(this, arguments as any);
  }
  isFreshCompactAlreadySatisfied(sessionKey, opts: any = {}){
    return bridgeContextOps.isFreshCompactAlreadySatisfied.apply(this, arguments as any);
  }
  async markFreshCompactSatisfied(sessionKey, opts: any = {}){
    return bridgeContextOps.markFreshCompactSatisfied.apply(this, arguments as any);
  }
  _rememberBridgeContext(sessionPath, context){
    return bridgeContextOps._rememberBridgeContext.apply(this, arguments as any);
  }
  getBridgeContextForSessionPath(sessionPath, opts: any = {}){
    return bridgeContextOps.getBridgeContextForSessionPath.apply(this, arguments as any);
  }
  recordCustomEntryForSessionPath(sessionPath, customType, data, opts: any = {}){
    return bridgeContextOps.recordCustomEntryForSessionPath.apply(this, arguments as any);
  }
  _buildOwnerFreshCompactContext(agent, homeCwd, opts: any = {}){
    return bridgeContextOps._buildOwnerFreshCompactContext.apply(this, arguments as any);
  }
  listDailyFreshCompactTargets(agent, { now = new Date() } = {}){
    return bridgeContextOps.listDailyFreshCompactTargets.apply(this, arguments as any);
  }
  async executeExternalMessage(prompt, sessionKey, meta, opts: any = {}){
    return externalExecution.executeExternalMessage.apply(this, arguments as any);
  }
  steerSession(sessionKey, text, opts: any = {}){
    return externalExecution.steerSession.apply(this, arguments as any);
  }
  recordAssistantMessage(sessionKey, text, opts: any = {}){
    return messageRecording.recordAssistantMessage.apply(this, arguments as any);
  }
  injectMessage(sessionKey, text, opts: any = {}){
    return messageRecording.injectMessage.apply(this, arguments as any);
  }
  _buildRecordedAssistantMessage(agent, text){
    return messageRecording._buildRecordedAssistantMessage.apply(this, arguments as any);
  }
  _buildOwnerSessionOpts(agent, mm, homeCwd, sessionPathRef = { current: null }, targetModelRef = { current: null }, opts: any = {}){
    return ownerOptions._buildOwnerSessionOpts.apply(this, arguments as any);
  }
  async compactSession(sessionKey, opts: any = {}){
    return bridgeCompaction.compactSession.apply(this, arguments as any);
  }
  async freshCompactSession(sessionKey, opts: any = {}){
    return bridgeCompaction.freshCompactSession.apply(this, arguments as any);
  }
  _createSettings(_model){
    return bridgeCompaction._createSettings.apply(this, arguments as any);
  }
}
