/**
 * SessionCoordinator is the stable facade for session lifecycle operations.
 * Implementations live in domain modules under ./session-coordinator/.
 */
/* eslint-disable prefer-rest-params, @typescript-eslint/no-unused-vars -- preserve public signatures while forwarding the exact runtime argument list */
import { SessionListProjectionCache } from "./session-list-projection-cache.ts";
import { normalizeMemoryPressureOptions } from "./session-coordinator/helpers.ts";
import * as sessionSetup from "./session-coordinator/setup.ts";
import * as sessionCreation from "./session-coordinator/creation.ts";
import * as sessionWorkspace from "./session-coordinator/workspace.ts";
import * as sessionInteraction from "./session-coordinator/interaction.ts";
import * as modelCompaction from "./session-coordinator/model-compaction.ts";
import { SessionPermissionControlService } from "./session-coordinator/permissions.ts";
import { SessionThinkingLevelService } from "./session-coordinator/thinking-level-control.ts";
import * as sessionRuntime from "./session-coordinator/runtime.ts";
import * as sessionLoading from "./session-coordinator/loading.ts";
import * as sessionListing from "./session-coordinator/listing.ts";
import * as promptCache from "./session-coordinator/prompt-cache.ts";
import * as sessionMetadata from "./session-coordinator/metadata.ts";
import * as isolatedExecution from "./session-coordinator/isolated.ts";
export class SessionCoordinator {
  declare _d: any;
  declare _pendingModel: any;
  declare _session: any;
  declare _currentSessionPath: string;
  declare _sessionStarted: boolean;
  declare _sessions: Map<string, any>;
  declare _hibernatedSessionMeta: Map<string, any>;
  declare _runtimePressureTimers: Map<string, any>;
  declare _memoryPressure: any;
  declare _headlessOps: Set<string>;
  declare _titlesCache: Map<string, any>;
  declare _metaCache: Map<string, any>;
  declare _sessionListProjectionCache: SessionListProjectionCache;
  private readonly permissionControl: SessionPermissionControlService;
  private readonly thinkingLevelControl: SessionThinkingLevelService;
  declare _metaWriteQueue: Promise<any>;
  declare _prePromptAbortControllers: Map<string, AbortController>;
  declare _turnContextBySession: Map<string, any>;
  declare _nextTurnContextBySession: Map<string, any>;

  /**
   * @param {object} deps
   * @param {string} deps.agentsDir
   * @param {() => object} deps.getAgent - 当前焦点 agent
   * @param {() => string} deps.getActiveAgentId
   * @param {() => import('./model-manager.ts').ModelManager} deps.getModels
   * @param {() => object} deps.getResourceLoader
   * @param {() => import('./skill-manager.ts').SkillManager} deps.getSkills
   * @param {(cwd, customTools?, opts?) => object} deps.buildTools
   * @param {(event, sp) => void} deps.emitEvent
   * @param {() => string|null} deps.getHomeCwd
   * @param {(path) => string|null} deps.agentIdFromSessionPath
   * @param {(id) => Promise} deps.switchAgentOnly - 仅切换 agent 指针
   * @param {() => object} deps.getConfig
   * @param {() => Map} deps.getAgents
   * @param {(agentId) => object} deps.getActivityStore
   * @param {(agentId) => object|null} deps.getAgentById
   * @param {() => object} deps.listAgents - 列出所有 agent
   * @param {(cwd: string) => Promise<void>} [deps.onBeforeSessionCreate]
   * @param {(sessionPath: string, reason: string) => void|Promise<void>} [deps.onSessionRuntimeDiscarded]
   */
  constructor(deps: any) {
    this._d = deps;
    this._pendingModel = null;
    this._session = null;
    this._currentSessionPath = null;
    this._sessionStarted = false;
    this._sessions = new Map();
    this._hibernatedSessionMeta = new Map();
    this._runtimePressureTimers = new Map();
    this._memoryPressure = normalizeMemoryPressureOptions(deps.memoryPressure);
    this._headlessOps = new Set();
    this._titlesCache = new Map(); // sessionDir → { titles, ts }
    this._metaCache = new Map();   // metaPath → { data, ts }
    this._sessionListProjectionCache = deps.sessionListProjectionCache || new SessionListProjectionCache();
    this._metaWriteQueue = Promise.resolve();
    this._prePromptAbortControllers = new Map();
    this._turnContextBySession = new Map();
    this._nextTurnContextBySession = new Map();
    this.permissionControl = new SessionPermissionControlService({
      getCurrentSessionPath: () => this.currentSessionPath,
      getLiveEntry: (sessionPath) => this._sessions.get(sessionPath),
      getHibernatedEntry: (sessionPath) => this._hibernatedSessionMeta.get(sessionPath),
      getPreferences: () => this._d.getPrefs?.(),
      writeSessionMeta: (sessionPath, partial) => this.writeSessionMeta(sessionPath, partial),
      emitEvent: (event, sessionPath) => this._d.emitEvent(event, sessionPath),
      emitDevLog: (message, level) => this._d.emitDevLog(message, level),
    });
    this.thinkingLevelControl = new SessionThinkingLevelService({
      getCurrentSessionPath: () => this.currentSessionPath,
      getLiveEntry: (sessionPath) => this._sessions.get(sessionPath),
      getHibernatedEntry: (sessionPath) => this._hibernatedSessionMeta.get(sessionPath),
      getDefaultThinkingLevel: () => this.getDefaultThinkingLevel(),
      getModels: () => this._d.getModels(),
      writeSessionMeta: (sessionPath, partial) => this.writeSessionMeta(sessionPath, partial),
      emitMetadataUpdated: (sessionPath, metadata) => this._emitSessionMetadataUpdated(sessionPath, metadata),
    });
  }

  static _TITLES_TTL = 60_000; // 60 秒

  get session() { return this._session; }
  get sessionStarted() { return this._sessionStarted; }
  get sessions() { return this._sessions; }
  setPendingModel(model: any){
    return sessionSetup.setPendingModel.apply(this, arguments as any);
  }
  get pendingModel() { return this._pendingModel; }
  _getDefaultThinkingLevelForModel(model = null){
    return sessionSetup._getDefaultThinkingLevelForModel.apply(this, arguments as any);
  }
  getDefaultThinkingLevel(){
    return sessionSetup.getDefaultThinkingLevel.apply(this, arguments as any);
  }
  setNextTurnContext(sessionPath: string, rawContext: any, meta: any = {}){
    return sessionSetup.setNextTurnContext.apply(this, arguments as any);
  }
  consumeNextTurnContext(sessionPath: string){
    return sessionSetup.consumeNextTurnContext.apply(this, arguments as any);
  }
  _mergeTurnContexts(primary: any, secondary: any){
    return sessionSetup._mergeTurnContexts.apply(this, arguments as any);
  }
  async setDefaultThinkingLevel(level: any){
    return sessionSetup.setDefaultThinkingLevel.apply(this, arguments as any);
  }

  get currentSessionPath() {
    return this._session?.sessionManager?.getSessionFile?.() ?? this._currentSessionPath ?? null;
  }
  buildSessionCacheSnapshot(sessionPath: any, { reason = "unknown", messages = null }: any = {}){
    return sessionSetup.buildSessionCacheSnapshot.apply(this, arguments as any);
  }
  getSessionStreamFn(sessionPath: any){
    return sessionSetup.getSessionStreamFn.apply(this, arguments as any);
  }
  async reloadExtensionRunners(reason = "extension_factories_changed"){
    return sessionSetup.reloadExtensionRunners.apply(this, arguments as any);
  }
  async createSession(sessionMgr: any, cwd: any, memoryEnabled = true, model: any = null, {
    restore = false,
    agent: explicitAgent = null,
    agentId: explicitAgentId = null,
    preserveAgentMemoryState = false,
    workspaceFolders = [],
    authorizedFolders = [],
    visibleInSessionList = false,
    thinkingLevel = null,
    workspaceMountId = null,
    workspaceLabel = null,
    ownerPluginId = null,
    sessionKind = null,
    sessionVisibility = null,
    // #1624 显式刷新（fresh compact）：restore 时忽略冻结的 promptSnapshot/toolNames，
    // 按当前 agent 配置重建两份快照并持久化。只在用户显式触发时为 true。
    refreshCapabilitySnapshots = false,
  }: any = {}){
    return sessionCreation.createSession.apply(this, arguments as any);
  }
  _refreshAgentAppearanceSummaryAfterCreate(agent: any, targetModel: any){
    return sessionWorkspace._refreshAgentAppearanceSummaryAfterCreate.apply(this, arguments as any);
  }
  async createDetachedSession({
    sessionMgr = null,
    cwd = undefined,
    memoryEnabled = true,
    model = null,
    agent = null,
    agentId = null,
    preserveAgentMemoryState = false,
    workspaceFolders = [],
    authorizedFolders = [],
    visibleInSessionList = true,
    permissionMode = null,
    thinkingLevel = null,
    workspaceMountId = null,
    workspaceLabel = null,
    ownerPluginId = null,
    sessionKind = null,
    sessionVisibility = null,
  }: any = {}){
    return sessionWorkspace.createDetachedSession.apply(this, arguments as any);
  }
  async continueDeletedAgentSession(sourceSessionPath: any){
    return sessionWorkspace.continueDeletedAgentSession.apply(this, arguments as any);
  }
  async _freshCompactDeletedAgentContinuation(session: any, transcriptMessages: any[], { sourceSessionPath, sourceAgentId }: any){
    return sessionWorkspace._freshCompactDeletedAgentContinuation.apply(this, arguments as any);
  }
  getSessionWorkspaceFolders(sessionPath = this.currentSessionPath){
    return sessionWorkspace.getSessionWorkspaceFolders.apply(this, arguments as any);
  }
  getSessionWorkspaceMount(sessionPath = this.currentSessionPath){
    return sessionWorkspace.getSessionWorkspaceMount.apply(this, arguments as any);
  }
  getSessionAuthorizedFolders(sessionPath = this.currentSessionPath){
    return sessionWorkspace.getSessionAuthorizedFolders.apply(this, arguments as any);
  }
  isDeepSeekRoleplayReasoningPatchEnabled(sessionPath = this.currentSessionPath){
    return sessionWorkspace.isDeepSeekRoleplayReasoningPatchEnabled.apply(this, arguments as any);
  }
  getDeepSeekRoleplayReasoningContext(sessionPath = this.currentSessionPath){
    return sessionWorkspace.getDeepSeekRoleplayReasoningContext.apply(this, arguments as any);
  }
  getSessionFolderScope(sessionPath = this.currentSessionPath){
    return sessionWorkspace.getSessionFolderScope.apply(this, arguments as any);
  }
  async setSessionAuthorizedFolders(sessionPath: any, folders: any){
    return sessionWorkspace.setSessionAuthorizedFolders.apply(this, arguments as any);
  }
  async addSessionAuthorizedFolder(sessionPath: any, folder: any){
    return sessionWorkspace.addSessionAuthorizedFolder.apply(this, arguments as any);
  }
  async removeSessionAuthorizedFolder(sessionPath: any, folder: any){
    return sessionWorkspace.removeSessionAuthorizedFolder.apply(this, arguments as any);
  }
  _sessionFolderEntry(sessionPath: any){
    return sessionWorkspace._sessionFolderEntry.apply(this, arguments as any);
  }
  _sessionCwdFor(sessionPath: any, entry: any = null){
    return sessionWorkspace._sessionCwdFor.apply(this, arguments as any);
  }
  _readSessionMetaEntrySync(sessionPath: any){
    return sessionWorkspace._readSessionMetaEntrySync.apply(this, arguments as any);
  }
  _readSessionMemoryEnabledFromMeta(sessionPath: any){
    return sessionWorkspace._readSessionMemoryEnabledFromMeta.apply(this, arguments as any);
  }
  getSessionMemoryEnabled(sessionPath = this.currentSessionPath){
    return sessionWorkspace.getSessionMemoryEnabled.apply(this, arguments as any);
  }
  async setSessionMemoryEnabled(sessionPath: any, enabled: any){
    return sessionWorkspace.setSessionMemoryEnabled.apply(this, arguments as any);
  }
  _updateSessionFolderRuntimeMeta(sessionPath: any, patch: any){
    return sessionWorkspace._updateSessionFolderRuntimeMeta.apply(this, arguments as any);
  }
  async switchSession(sessionPath: any){
    return sessionInteraction.switchSession.apply(this, arguments as any);
  }
  _emitSessionHealthWarning(sessionPath: any){
    return sessionInteraction._emitSessionHealthWarning.apply(this, arguments as any);
  }
  _repairOrphanToolHistory(sessionPath: any){
    return sessionInteraction._repairOrphanToolHistory.apply(this, arguments as any);
  }
  _repairOversizedSessionHistory(sessionPath: any){
    return sessionInteraction._repairOversizedSessionHistory.apply(this, arguments as any);
  }
  _projectOversizedSessionHistory(session: any, sessionPath: any){
    return sessionInteraction._projectOversizedSessionHistory.apply(this, arguments as any);
  }
  _repairInlineMediaHistory(sessionPath: any){
    return sessionInteraction._repairInlineMediaHistory.apply(this, arguments as any);
  }
  async prompt(text: any, opts: any){
    return sessionInteraction.prompt.apply(this, arguments as any);
  }
  async abort(){
    return sessionInteraction.abort.apply(this, arguments as any);
  }
  steer(text: any){
    return sessionInteraction.steer.apply(this, arguments as any);
  }
  async promptSession(sessionPath: any, text: any, opts: any){
    return sessionInteraction.promptSession.apply(this, arguments as any);
  }
  steerSession(sessionPath: any, text: any){
    return sessionInteraction.steerSession.apply(this, arguments as any);
  }
  async deliverCustomMessage(sessionPath: any, message: any, options: any = {}){
    return sessionInteraction.deliverCustomMessage.apply(this, arguments as any);
  }
  recordCustomEntry(sessionPath: any, customType: any, data: any){
    return sessionInteraction.recordCustomEntry.apply(this, arguments as any);
  }
  _cleanupAbortedSessionSidecars(sessionPath: any, reason: any){
    return sessionInteraction._cleanupAbortedSessionSidecars.apply(this, arguments as any);
  }
  async abortSession(sessionPath: any){
    return sessionInteraction.abortSession.apply(this, arguments as any);
  }
  async switchSessionModel(sessionPath: any, newModel: any){
    return modelCompaction.switchSessionModel.apply(this, arguments as any);
  }
  async _compactWithModel(session: any, effectiveWindow: any, model: any){
    return modelCompaction._compactWithModel.apply(this, arguments as any);
  }
  async _hardTruncate(session: any, effectiveWindow: any){
    return modelCompaction._hardTruncate.apply(this, arguments as any);
  }
  getPlanMode(){
    return this.permissionControl.getPlanMode();
  }
  _readStoredPermissionModeDefault(){
    return this.permissionControl.readStoredDefault();
  }
  _getDefaultPermissionMode(){
    return this.permissionControl.getDefaultMode();
  }
  _setDefaultPermissionMode(mode: any, { persist = true }: any = {}){
    return this.permissionControl.setDefaultMode(mode, { persist });
  }
  getPermissionModeDefault(){
    return this.permissionControl.getDefaultMode();
  }
  getPermissionMode(sessionPath = this.currentSessionPath){
    return this.permissionControl.getPermissionMode(sessionPath);
  }
  getSessionThinkingLevel(sessionPath = this.currentSessionPath){
    return this.thinkingLevelControl.getSessionThinkingLevel(sessionPath);
  }
  async setSessionThinkingLevel(sessionPath: any, level: any){
    return this.thinkingLevelControl.setSessionThinkingLevel(sessionPath, level);
  }
  getAccessMode(sessionPath = this.currentSessionPath){
    return this.permissionControl.getAccessMode(sessionPath);
  }
  setPendingAccessMode(mode: any){
    return this.permissionControl.setPendingPermissionMode(mode);
  }
  setPendingPermissionMode(mode: any){
    return this.permissionControl.setPendingPermissionMode(mode);
  }
  _capturePendingPermissionMode(){
    return this.permissionControl.capturePendingMode();
  }
  _replacePendingPermissionMode(mode: any){
    return this.permissionControl.replacePendingMode(mode);
  }
  _resolveInitialPermissionMode(options: any = {}){
    return this.permissionControl.resolveInitialMode(options);
  }
  setCurrentSessionPermissionMode(mode: any){
    return this.permissionControl.setCurrentSessionPermissionMode(mode);
  }
  setSessionPermissionMode(sessionPath: any, mode: any, _options: any = {}){
    return this.permissionControl.setSessionPermissionMode(sessionPath, mode);
  }
  setPermissionMode(mode: any){
    return this.permissionControl.setPermissionMode(mode);
  }
  setAccessMode(mode: any){
    return this.permissionControl.setPermissionMode(mode);
  }
  setPlanMode(enabled: any){
    return this.permissionControl.setPlanMode(enabled);
  }
  _emitSessionMetadataUpdated(sessionPath: any, metadata: any){
    if (!sessionPath || !metadata || typeof metadata !== "object") return;
    this._d.emitEvent({
      type: "session_metadata_updated",
      metadata: { ...metadata },
    }, sessionPath);
  }
  getCurrentSessionModelRef(){
    return sessionRuntime.getCurrentSessionModelRef.apply(this, arguments as any);
  }
  async abortAllStreaming(){
    return sessionRuntime.abortAllStreaming.apply(this, arguments as any);
  }
  _forceReleaseStreamingSession(entry: any, sessionPath: any, reason: any){
    return sessionRuntime._forceReleaseStreamingSession.apply(this, arguments as any);
  }
  async _teardownSessionEntry(entry: any, sessionPath: any, reason: any){
    return sessionRuntime._teardownSessionEntry.apply(this, arguments as any);
  }
  _canHibernateSessionRuntime(entry: any, sessionPath: any){
    return sessionRuntime._canHibernateSessionRuntime.apply(this, arguments as any);
  }
  async hibernateSessionRuntime(sessionPath: any, reason = "memory_pressure"){
    return sessionRuntime.hibernateSessionRuntime.apply(this, arguments as any);
  }
  checkRuntimeMemoryPressure(sessionPath: any, reason = "manual"){
    return sessionRuntime.checkRuntimeMemoryPressure.apply(this, arguments as any);
  }
  async _checkRuntimeMemoryPressure(sessionPath: any, reason: any){
    return sessionRuntime._checkRuntimeMemoryPressure.apply(this, arguments as any);
  }
  _readMemoryUsage(){
    return sessionRuntime._readMemoryUsage.apply(this, arguments as any);
  }
  _scheduleRuntimePressureCheck(sessionPath: any, reason = "post_turn"){
    return sessionRuntime._scheduleRuntimePressureCheck.apply(this, arguments as any);
  }
  _clearRuntimePressureTimer(sessionPath: any){
    return sessionRuntime._clearRuntimePressureTimer.apply(this, arguments as any);
  }
  async discardSessionRuntime(sessionPath: any, reason = "discard"){
    return sessionRuntime.discardSessionRuntime.apply(this, arguments as any);
  }
  async discardSessionsForAgent(agentId: any, reason = "agent deleted"){
    return sessionRuntime.discardSessionsForAgent.apply(this, arguments as any);
  }
  async closeSession(sessionPath: any){
    return sessionRuntime.closeSession.apply(this, arguments as any);
  }
  async closeAllSessions(){
    return sessionRuntime.closeAllSessions.apply(this, arguments as any);
  }
  async cleanupSession(){
    return sessionRuntime.cleanupSession.apply(this, arguments as any);
  }
  refreshAllSessionsModels(){
    return sessionRuntime.refreshAllSessionsModels.apply(this, arguments as any);
  }
  getSessionByPath(sessionPath: any){
    return sessionLoading.getSessionByPath.apply(this, arguments as any);
  }
  getSessionContextUsage(sessionPath: any){
    return sessionLoading.getSessionContextUsage.apply(this, arguments as any);
  }
  _assertActiveDesktopSessionPath(sessionPath: any, operation: any){
    return sessionLoading._assertActiveDesktopSessionPath.apply(this, arguments as any);
  }
  _isDeletedAgentSessionPath(sessionPath: any){
    return sessionLoading._isDeletedAgentSessionPath.apply(this, arguments as any);
  }
  isRunnableSessionPath(sessionPath: any){
    return sessionLoading.isRunnableSessionPath.apply(this, arguments as any);
  }
  getSessionCapabilityDriftNotice(sessionPath: any){
    return sessionLoading.getSessionCapabilityDriftNotice.apply(this, arguments as any);
  }
  async dismissSessionCapabilityDrift(sessionPath: any, fingerprint: any){
    return sessionLoading.dismissSessionCapabilityDrift.apply(this, arguments as any);
  }
  async reloadSessionRuntime(sessionPath: any, { refreshCapabilitySnapshots = false }: any = {}){
    return sessionLoading.reloadSessionRuntime.apply(this, arguments as any);
  }
  async ensureSessionLoaded(sessionPath: any){
    return sessionLoading.ensureSessionLoaded.apply(this, arguments as any);
  }
  isSessionStreaming(sessionPath: any){
    return sessionLoading.isSessionStreaming.apply(this, arguments as any);
  }
  isSessionSwitching(sessionPath: any){
    return sessionLoading.isSessionSwitching.apply(this, arguments as any);
  }
  async abortSessionByPath(sessionPath: any){
    return sessionListing.abortSessionByPath.apply(this, arguments as any);
  }
  async listSessions(options: any = {}){
    return sessionListing.listSessions.apply(this, arguments as any);
  }
  async saveSessionTitle(sessionPath: any, title: any){
    return sessionListing.saveSessionTitle.apply(this, arguments as any);
  }
  async setSessionPinned(sessionPath: any, pinned: any){
    return sessionListing.setSessionPinned.apply(this, arguments as any);
  }
  async setSessionPluginMeta(sessionPath: any, patch: any = {}){
    return sessionListing.setSessionPluginMeta.apply(this, arguments as any);
  }
  async _verifySessionPinnedState(sessionPath: any, expectedPinnedAt: any){
    return sessionListing._verifySessionPinnedState.apply(this, arguments as any);
  }
  async clearSessionTitle(sessionPath: any){
    return sessionListing.clearSessionTitle.apply(this, arguments as any);
  }
  async listArchivedSessions(){
    return sessionListing.listArchivedSessions.apply(this, arguments as any);
  }
  async getTitlesForPaths(paths: any[]){
    return sessionListing.getTitlesForPaths.apply(this, arguments as any);
  }
  async _loadSessionTitlesFor(sessionDir: any){
    return promptCache._loadSessionTitlesFor.apply(this, arguments as any);
  }
  async _readMetaCached(metaPath: any){
    return promptCache._readMetaCached.apply(this, arguments as any);
  }
  async _readSessionPromptSnapshot(agent: any, sessionPath: any){
    return promptCache._readSessionPromptSnapshot.apply(this, arguments as any);
  }
  _resolvePromptModelFromSessionManager(sessionMgr: any, models: any){
    return promptCache._resolvePromptModelFromSessionManager.apply(this, arguments as any);
  }
  _getFinalSystemPrompt(session: any){
    return promptCache._getFinalSystemPrompt.apply(this, arguments as any);
  }
  _buildCachePrefixContract(entry: any, { model = null, context = null }: any = {}){
    return promptCache._buildCachePrefixContract.apply(this, arguments as any);
  }
  _renewCachePrefixContract(sessionPath: any, entry: any, reason: any, options: any = {}){
    return promptCache._renewCachePrefixContract.apply(this, arguments as any);
  }
  _assertCachePrefixContract(sessionPath: any, entry: any, { model = null, context = null }: any = {}){
    return promptCache._assertCachePrefixContract.apply(this, arguments as any);
  }
  _installCachePrefixGuard(sessionPath: any, entry: any){
    return promptCache._installCachePrefixGuard.apply(this, arguments as any);
  }
  _applyFinalPromptSnapshot(session: any, finalSystemPrompt: any){
    return promptCache._applyFinalPromptSnapshot.apply(this, arguments as any);
  }
  invalidateMetaCache(metaPath: any){
    return promptCache.invalidateMetaCache.apply(this, arguments as any);
  }
  writeSessionMeta(sessionPath: any, partial: any){
    return sessionMetadata.writeSessionMeta.apply(this, arguments as any);
  }
  async _doWriteSessionMeta(sessionPath: any, partial: any){
    return sessionMetadata._doWriteSessionMeta.apply(this, arguments as any);
  }
  _isSessionMetaPayloadRef(value: any, field?: any){
    return sessionMetadata._isSessionMetaPayloadRef.apply(this, arguments as any);
  }
  _sessionMetaPayloadRelativePath(sessKey: any, field: any){
    return sessionMetadata._sessionMetaPayloadRelativePath.apply(this, arguments as any);
  }
  _sessionMetaPayloadAbsolutePath(metaPath: any, refPath: any){
    return sessionMetadata._sessionMetaPayloadAbsolutePath.apply(this, arguments as any);
  }
  async _readSessionMetaIndexForWrite(metaPath: any){
    return sessionMetadata._readSessionMetaIndexForWrite.apply(this, arguments as any);
  }
  async _quarantineOversizedSessionMeta(metaPath: any){
    return sessionMetadata._quarantineOversizedSessionMeta.apply(this, arguments as any);
  }
  async _externalizeSessionMetaPayloads(metaPath: any, sessKey: any, entry: any){
    return sessionMetadata._externalizeSessionMetaPayloads.apply(this, arguments as any);
  }
  async _hydrateSessionMetaPayloads(metaPath: any, data: any){
    return sessionMetadata._hydrateSessionMetaPayloads.apply(this, arguments as any);
  }
  _sessionMetaPathFor(sessionPath: any){
    return sessionMetadata._sessionMetaPathFor.apply(this, arguments as any);
  }
  _isPromotableActivitySession(agent: any, sessionPath: any){
    return sessionMetadata._isPromotableActivitySession.apply(this, arguments as any);
  }
  async _writePromotableActivitySessionMeta(agent: any, activitySessionPath: any, partial: any){
    return sessionMetadata._writePromotableActivitySessionMeta.apply(this, arguments as any);
  }
  async _ensurePromotedActivitySessionToolMeta(agent: any, sessionPath: any){
    return sessionMetadata._ensurePromotedActivitySessionToolMeta.apply(this, arguments as any);
  }
  createSessionContext(){
    return sessionMetadata.createSessionContext.apply(this, arguments as any);
  }
  async promoteActivitySession(activitySessionFile: any, agentId: any){
    return sessionMetadata.promoteActivitySession.apply(this, arguments as any);
  }
  async executeIsolated(prompt: any, opts: any = {}){
    return isolatedExecution.executeIsolated.apply(this, arguments as any);
  }
  _createSettings(model: any){
    return isolatedExecution._createSettings.apply(this, arguments as any);
  }
}
