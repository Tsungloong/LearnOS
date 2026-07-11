/** creation operations for SessionCoordinator. */
import path from "path";
import { createAgentSession, SessionManager } from "../../lib/pi-sdk/index.ts";
import { t, getLocale } from "../../lib/i18n.ts";
import { isReadOnlyPermissionMode, legacyAccessModeFromPermissionMode, normalizeSessionPermissionMode } from ".././session-permission-mode.ts";
import { findModel } from "../../shared/model-ref.ts";
import { computeToolSnapshot, DEFAULT_DISABLED_TOOL_NAMES, uniqueToolNames } from "../../shared/tool-categories.ts";
import { computeRuntimeDisabledToolNames, getStableFeatureDisabledToolNames, toolNamesFromObjects } from ".././tool-availability.ts";
import { normalizeSessionFolderScope, normalizeWorkspaceScope } from "../../shared/workspace-scope.ts";
import { getProviderPromptPatches } from ".././provider-prompt-patches.ts";
import { createVisionContextInjectionExtension } from ".././vision-context-injector.ts";
import { createSessionTurnContextExtension } from ".././session-turn-context.ts";
import { normalizeSessionThinkingLevel, normalizeThinkingLevelForModel } from ".././session-thinking-level.ts";
import { resolveSessionSkillsForRuntime, snapshotSkillsForSession } from "../../lib/skills/session-skill-snapshot.ts";
import { repairRestoredToolSnapshotDetailed, sameToolNames } from ".././tool-snapshot-repair.ts";
import { SESSION_PROMPT_SNAPSHOT_VERSION, freezeAgentsFilesResult, freezeSkillsResult } from ".././session-prompt-snapshot.ts";
import { log, normalizePluginSessionMeta, activeToolDefinitionsFromSnapshot, recordAssistantUsage, MAX_CACHED_SESSIONS, buildAppendSystemPromptSnapshot, readDeepSeekRoleplayExperimentFlag, buildDeepSeekRoleplayReasoningContext, normalizeSessionExperimentFlags, sessionExperimentFlagsForMeta, normalizeSessionWorkspaceMount } from "./helpers.ts";
// ── Session 创建 / 切换 ──

  export async function createSession(this: any, sessionMgr: any, cwd: any, memoryEnabled = true, model: any = null, {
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
  }: any = {}) {
    const t0 = Date.now();
    const agent = explicitAgent
      || (explicitAgentId ? this._d.getAgentById?.(explicitAgentId) : null)
      || this._d.getAgent();
    if (!agent) {
      throw new Error("createSession: target agent unavailable");
    }
    const ownerAgentId = explicitAgentId || agent.id || this._d.getActiveAgentId();
    const effectiveCwd = cwd || this._d.getHomeCwd(agent.id) || process.cwd();
    const models = this._d.getModels();
    // restore 模式：不指定 model，让 PI SDK 从 JSONL 恢复（session model 单一数据源）
    const effectiveModel = restore ? null : (model || this._pendingModel || models.currentModel);
    this._pendingModel = null;
    log.log(`createSession cwd=${effectiveCwd} restore=${restore} (传入: ${cwd || "未指定"})`);

    await this._d.onBeforeSessionCreate?.(effectiveCwd);

    if (!restore && !effectiveModel) {
      throw new Error(t("error.noAvailableModel"));
    }
    if (!sessionMgr) {
      sessionMgr = SessionManager.create(effectiveCwd, agent.sessionDir);
    }
    const sessionPathForMeta = sessionMgr.getSessionFile?.() || null;
    let restoredThinkingLevel = null;
    if (restore && sessionPathForMeta) {
      try {
        const metaPath = path.join(agent.sessionDir, "session-meta.json");
        const meta = await this._readMetaCached(metaPath);
        const metaEntry = meta[path.basename(sessionPathForMeta)];
        if (typeof metaEntry?.thinkingLevel === "string") {
          restoredThinkingLevel = metaEntry.thinkingLevel;
        }
      } catch (err) {
        if (err.code !== "ENOENT") {
          log.warn(`session thinking level restore failed: ${err.message}`);
        }
      }
    }
    // #1624 refreshCapabilitySnapshots：跳过冻结 promptSnapshot，下游 fresh-build
    // 路径会按当前配置重建并在 metaPatch 持久化（与 !restoredPromptSnapshot 同一条路）。
    const restoredPromptSnapshot = restore && sessionPathForMeta && !refreshCapabilitySnapshots
      ? await this._readSessionPromptSnapshot(agent, sessionPathForMeta)
      : null;
    const restoredPromptModel = restore && !restoredPromptSnapshot
      ? this._resolvePromptModelFromSessionManager(sessionMgr, models)
      : null;
    const promptPatchModel = restoredPromptSnapshot ? null : (effectiveModel || restoredPromptModel);
    const requestedThinkingLevel = normalizeSessionThinkingLevel(
      restore
        ? (restoredThinkingLevel || this._getDefaultThinkingLevelForModel(promptPatchModel))
        : (thinkingLevel ?? this._getDefaultThinkingLevelForModel(effectiveModel)),
    );
    let initialThinkingLevel = normalizeThinkingLevelForModel(requestedThinkingLevel, promptPatchModel);
    let resolvedThinkingLevel = models.resolveThinkingLevel(initialThinkingLevel);
    const providerPromptPatches = promptPatchModel
      ? getProviderPromptPatches(promptPatchModel, {
        reasoningLevel: resolvedThinkingLevel,
        locale: agent.config?.locale || getLocale(),
      })
      : [];
    let workspaceMount = normalizeSessionWorkspaceMount({ workspaceMountId, workspaceLabel });
    let workspaceScope = normalizeWorkspaceScope({
      primaryCwd: effectiveCwd,
      workspaceFolders,
    });
    let folderScope = normalizeSessionFolderScope({
      primaryCwd: effectiveCwd,
      workspaceFolders: workspaceScope.workspaceFolders,
      authorizedFolders,
    });
    if (restore && sessionPathForMeta) {
      try {
        const metaPath = path.join(agent.sessionDir, "session-meta.json");
        const meta = await this._readMetaCached(metaPath);
        const metaEntry = meta[path.basename(sessionPathForMeta)];
        const restoredFolders = metaEntry?.workspaceFolders;
        const restoredAuthorizedFolders = metaEntry?.authorizedFolders;
        workspaceMount = normalizeSessionWorkspaceMount(metaEntry);
        workspaceScope = normalizeWorkspaceScope({
          primaryCwd: effectiveCwd,
          workspaceFolders: restoredFolders,
        });
        folderScope = normalizeSessionFolderScope({
          primaryCwd: effectiveCwd,
          workspaceFolders: workspaceScope.workspaceFolders,
          authorizedFolders: restoredAuthorizedFolders,
        });
      } catch {
        // session-meta 可选：读取或解析失败时沿用上面 fresh 算出的 workspaceScope。
      }
    }
    // 冻结当前 session 的有效记忆参与态。
    // fresh create: 以"创建当下实际会进入 prompt 前缀的状态"为准（master && session）
    // restore: 以 session-meta 里冻结下来的 memoryEnabled 为准。
    // 这样已有 session 的 prefix 身份不会被后续 master 开关漂移打穿。
    const restoredMemoryEnabled = restore && sessionPathForMeta
      ? this._readSessionMemoryEnabledFromMeta(sessionPathForMeta)
      : null;
    const frozenMemoryEnabled = restore
      ? (typeof restoredMemoryEnabled === "boolean" ? restoredMemoryEnabled : !!memoryEnabled)
      : (agent.memoryMasterEnabled !== false && !!memoryEnabled);
    let restoredExperienceEnabled = false;
    let restoredExperimentFlags = null;
    if (restore && sessionPathForMeta) {
      try {
        const metaPath = path.join(agent.sessionDir, "session-meta.json");
        const meta = await this._readMetaCached(metaPath);
        const metaEntry = meta[path.basename(sessionPathForMeta)];
        restoredExperienceEnabled = metaEntry?.experienceEnabled === true;
        restoredExperimentFlags = normalizeSessionExperimentFlags(metaEntry?.experiments);
      } catch (err) {
        if (err.code !== "ENOENT") {
          log.warn(`session-meta.json 读取 experienceEnabled 失败: ${err.message}`);
        }
      }
    }
    const agentHasExperienceSwitch = typeof agent.experienceEnabled === "boolean";
    const frozenExperienceEnabled = restore
      ? restoredExperienceEnabled
      : (agentHasExperienceSwitch ? agent.experienceEnabled === true : false);
    const freshDeepSeekRoleplayEnabled = !restore
      && readDeepSeekRoleplayExperimentFlag(this._d.getPrefs?.());
    const frozenExperimentFlags = restore
      ? normalizeSessionExperimentFlags(restoredExperimentFlags)
      : normalizeSessionExperimentFlags({
        deepseekRoleplayReasoningPatch: freshDeepSeekRoleplayEnabled,
        deepseekRoleplayReasoningContext: freshDeepSeekRoleplayEnabled
          ? buildDeepSeekRoleplayReasoningContext(agent)
          : null,
      });

    const baseResourceLoader = this._d.getResourceLoader();
    let restoredPermissionMode = null;
    if (restore && sessionPathForMeta) {
      try {
        const metaPath = path.join(agent.sessionDir, "session-meta.json");
        const meta = await this._readMetaCached(metaPath);
        const metaEntry = meta[path.basename(sessionPathForMeta)];
        if (metaEntry) {
          restoredPermissionMode = normalizeSessionPermissionMode(metaEntry);
        }
      } catch (err) {
        if (err.code !== "ENOENT") {
          log.warn(`session permission mode restore failed: ${err.message}`);
        }
      }
    }
    let initialPermissionMode = restore
      ? normalizeSessionPermissionMode(restoredPermissionMode)
      : normalizeSessionPermissionMode(this._pendingPermissionMode || this._getDefaultPermissionMode());
    this._pendingPermissionMode = null;
    let initialAccessMode = legacyAccessModeFromPermissionMode(initialPermissionMode);
    let initialPlanMode = isReadOnlyPermissionMode(initialPermissionMode);
    const sessionEntry = {
      permissionMode: initialPermissionMode,
      accessMode: initialAccessMode,
      planMode: initialPlanMode,
      thinkingLevel: initialThinkingLevel,
      experiments: frozenExperimentFlags,
      visibleInSessionList: visibleInSessionList === true && !restore,
    }; // pre-populated for resourceLoader proxy
    const pluginSessionMeta = normalizePluginSessionMeta({ ownerPluginId, sessionKind, sessionVisibility });

    // 快照当前 system prompt，per-session 隔离。
    // 后续记忆编译、技能变更只影响新对话，已有对话的 prompt 不变（保护 prefix cache）。
    const systemPromptSnapshot = restoredPromptSnapshot?.systemPrompt
      ?? agent.buildSystemPrompt({
        forceMemoryEnabled: frozenMemoryEnabled,
        forceExperienceEnabled: frozenExperienceEnabled,
        cwdOverride: effectiveCwd,
        targetModel: promptPatchModel,
      });
    const memoryReflectionSnapshot = (!restore && typeof agent.buildMemoryReflectionSnapshot === "function")
      ? agent.buildMemoryReflectionSnapshot({ forceMemoryEnabled: frozenMemoryEnabled })
      : null;

    const localeSnapshot = agent.config?.locale || getLocale();
    const skills = this._d.getSkills?.();
    const appendSystemPromptSnapshot = restoredPromptSnapshot?.appendSystemPrompt
      ?? buildAppendSystemPromptSnapshot({
        baseAppend: baseResourceLoader.getAppendSystemPrompt?.() || [],
        providerPromptPatches,
        hasDeferredResultStore: !!this._d.getDeferredResultStore?.(),
        locale: localeSnapshot,
        workspaceScope,
      });
    const rawSkillsResultSnapshot = restoredPromptSnapshot?.skillsResult
      ?? (
        skills?.getSkillsForAgent
          ? freezeSkillsResult(skills.getSkillsForAgent(agent))
          : freezeSkillsResult(baseResourceLoader.getSkills?.())
      );
    const skillsResultSnapshot = restoredPromptSnapshot?.skillsResult
      ? freezeSkillsResult(restoredPromptSnapshot.skillsResult)
      : freezeSkillsResult(await snapshotSkillsForSession(rawSkillsResultSnapshot, sessionPathForMeta));
    const agentsFilesResultSnapshot = restoredPromptSnapshot?.agentsFilesResult
      ?? freezeAgentsFilesResult(baseResourceLoader.getAgentsFiles?.());
    const promptSnapshotForPersist = restoredPromptSnapshot || {
      version: SESSION_PROMPT_SNAPSHOT_VERSION,
      systemPrompt: systemPromptSnapshot,
      appendSystemPrompt: appendSystemPromptSnapshot,
      skillsResult: skillsResultSnapshot,
      agentsFilesResult: agentsFilesResultSnapshot,
    };

    const sessionPathRef = { current: sessionPathForMeta };
    const targetModelRef = { current: promptPatchModel || effectiveModel || null };
    const warnVisionContextInjection = (entry) => {
      if (typeof entry === "string") {
        log.warn(entry);
        return;
      }
      log.warn(`vision context injection diagnostic: ${JSON.stringify(entry)}`);
    };

    // Vision 辅助注入扩展：只在目标模型需要图片辅助笔记时注入视觉上下文。
    // 注入器由 Hana 持有 session/model 引用，不读取 Pi SDK ctx，避免 restore 后 stale ctx 丢失 sidecar 笔记。
    // 用户当前 UI 视野不再自动注入；需要时由 current_status(ui_context) 显式查询。
    const getEngine = this._d.getEngine;
    const visionAuxiliaryExtension = createVisionContextInjectionExtension({
      path: "hana-desktop-vision-context-injection",
      sessionPathRef,
      targetModelRef,
      getVisionBridge: () => getEngine?.()?.getVisionBridge?.(),
      isVisionAuxiliaryEnabled: () => getEngine?.()?.isVisionAuxiliaryEnabled?.() === true,
      resolveSessionFile: ({ fileId, filePath, sessionPath }) => {
        const engine = getEngine?.();
        const lookupSessionPath = sessionPath || sessionPathRef.current || null;
        if (fileId) return engine?.getSessionFile?.(fileId, { sessionPath: lookupSessionPath });
        if (filePath) return engine?.getSessionFileByPath?.(filePath, { sessionPath: lookupSessionPath });
        return null;
      },
      warn: warnVisionContextInjection,
    });
    const turnContextExtension = createSessionTurnContextExtension({
      path: "hana-desktop-session-turn-context",
      sessionPathRef,
      getTurnContext: (sessionPath) => sessionPath
        ? this._turnContextBySession.get(sessionPath) || null
        : null,
    });

    // Wrap resourceLoader: per-session prompt snapshot + plan mode injection + vision auxiliary extension
    const resourceLoaderProps = {
      getSystemPrompt: {
        value: () => systemPromptSnapshot,
      },
      getExtensions: {
        value: () => {
          const base = baseResourceLoader.getExtensions?.() ?? { extensions: [], errors: [] };
          return {
            ...base,
            extensions: [turnContextExtension, visionAuxiliaryExtension, ...(base.extensions || [])],
          };
        },
      },
      getAppendSystemPrompt: {
        value: () => [...appendSystemPromptSnapshot],
      },
      getSkills: {
        value: () => resolveSessionSkillsForRuntime(skillsResultSnapshot),
      },
      getAgentsFiles: {
        value: () => freezeAgentsFilesResult(agentsFilesResultSnapshot),
      },
    };
    const resourceLoader = Object.create(baseResourceLoader, resourceLoaderProps);

    const toolSnapshotOptions: any = { forceMemoryEnabled: frozenMemoryEnabled, model: effectiveModel };
    if (agentHasExperienceSwitch) {
      toolSnapshotOptions.forceExperienceEnabled = frozenExperienceEnabled;
    }
    const agentToolsSnapshot = typeof agent.getToolsSnapshot === "function"
      ? agent.getToolsSnapshot(toolSnapshotOptions)
      : agent.tools;
    const { tools: sessionTools, customTools: sessionCustomTools } = this._d.buildTools(
      effectiveCwd,
      agentToolsSnapshot,
      {
        workspace: effectiveCwd,
        workspaceFolders: workspaceScope.workspaceFolders,
        authorizedFolders: folderScope.authorizedFolders,
        getAuthorizedFolders: () => this.getSessionAuthorizedFolders(sessionPathRef.current || sessionPathForMeta),
        agentDir: agent.agentDir,
      },
    );
    const sessionOpts: any = {
      cwd: effectiveCwd,
      sessionManager: sessionMgr,
      settingsManager: this._createSettings(effectiveModel),
      authStorage: models.authStorage,
      modelRegistry: models.modelRegistry,
      thinkingLevel: resolvedThinkingLevel,
      resourceLoader,
      tools: sessionTools,
      customTools: sessionCustomTools,
    };
    // 新建 session 传 model；恢复 session 不传，让 PI SDK 从 JSONL 读取（单一数据源）
    if (effectiveModel) sessionOpts.model = effectiveModel;
    const { session, modelFallbackMessage } = await createAgentSession(sessionOpts);
    if (modelFallbackMessage) {
      log.warn(`session model fallback: ${modelFallbackMessage}`);
    }
    const resolvedModel = session.model;
    const actualThinkingLevel = normalizeThinkingLevelForModel(initialThinkingLevel, resolvedModel);
    if (actualThinkingLevel !== initialThinkingLevel) {
      initialThinkingLevel = actualThinkingLevel;
      resolvedThinkingLevel = models.resolveThinkingLevel(initialThinkingLevel);
      session.setThinkingLevel?.(resolvedThinkingLevel);
    }
    const elapsed = Date.now() - t0;
    log.log(`session created (${elapsed}ms), model=${resolvedModel?.name || effectiveModel?.name || "?"}`);

    // 事件转发（附带 agentId，供订阅者按 agent 过滤）
    const sessionPath = session.sessionManager?.getSessionFile?.();
    sessionPathRef.current = sessionPath || sessionPathRef.current || null;
    targetModelRef.current = resolvedModel || targetModelRef.current || null;
    this._session = session;
    this._currentSessionPath = sessionPath || null;
    this._sessionStarted = false;
    if (restore && sessionPath && restoredPermissionMode === null) {
      try {
        const metaPath = path.join(agent.sessionDir, "session-meta.json");
        const meta = await this._readMetaCached(metaPath);
        const metaEntry = meta[path.basename(sessionPath)];
        if (metaEntry) {
          initialPermissionMode = normalizeSessionPermissionMode(metaEntry);
          initialAccessMode = legacyAccessModeFromPermissionMode(initialPermissionMode);
          initialPlanMode = isReadOnlyPermissionMode(initialPermissionMode);
          sessionEntry.permissionMode = initialPermissionMode;
          sessionEntry.accessMode = initialAccessMode;
          sessionEntry.planMode = initialPlanMode;
        }
      } catch (err) {
        if (err.code !== "ENOENT") {
          log.warn(`session permission mode restore failed: ${err.message}`);
        }
      }
    }
    const creatingAgentId = ownerAgentId;
    const unsub = session.subscribe((event) => {
      recordAssistantUsage({
        ledger: this._d.getUsageLedger?.(),
        event,
        sessionPath,
        agentId: creatingAgentId,
        model: resolvedModel,
        resolveModel: (ref) => findModel(this._d.getModels?.()?.availableModels, ref.id, ref.provider),
        source: {
          subsystem: "session",
          operation: "reply",
          surface: "desktop",
          trigger: "user",
        },
      });
      this._d.emitEvent(
        (event as any).agentId ? event : { ...event, agentId: creatingAgentId },
        sessionPath,
      );
    });

    // 存入 map（SessionEntry）— sessionEntry is the same object the resourceLoader proxy references
    const mapKey = sessionPath || `_anon_${Date.now()}`;
    const old = this._sessions.get(mapKey);
    if (old) old.unsub();

    // ── Tool snapshot for session-tool-isolation (parallels session-model-isolation) ──
    // Three branches:
    //   A. restore=true + meta has toolNames  → replay the snapshot (applied below)
    //   B. restore=true + meta missing        → legacy session, keep all tools
    //   C. restore=false                       → fresh compute from agent config
    //
    // allToolNames must cover the COMPLETE active set: Pi SDK built-ins
    // (read/bash/edit/write/grep/find/ls) from sessionTools + HanaAgent
    // customs + plugin tools from sessionCustomTools. Using only agent.tools
    // would silently drop SDK built-ins and plugin tools when
    // setActiveToolsByName is applied.
    const allToolObjects = [
      ...(sessionTools || []),
      ...(sessionCustomTools || []),
    ];
    const allToolNames = toolNamesFromObjects(allToolObjects);
    const stableRestoreToolNames = toolNamesFromObjects(allToolObjects, {
      includePluginTools: false,
    });
    const channelsEnabled = this._d.getPrefs?.()?.getChannelsEnabled?.();
    const stableFeatureDisabledToolNames = getStableFeatureDisabledToolNames({
      channelsEnabled,
    });
    const runtimeDisabledToolNames = computeRuntimeDisabledToolNames(
      allToolObjects,
      agent.config,
      { agentId: creatingAgentId, restore, channelsEnabled },
      { warn: (msg) => log.warn(msg) },
    );
    const extraDisabledToolNames = [
      ...stableFeatureDisabledToolNames,
      ...runtimeDisabledToolNames,
    ];
    let snapshotToolNames = null;  // null signals "do not call setActiveToolsByName"
    let shouldPersistRestoredToolNames = false;
    // #1624：dismissed fingerprint 仍从 session-meta 读出，保留未来手动提示链路。
    let restoredDriftDismissedFingerprint: string | null = null;

    if (restore) {
      if (sessionPath) {
        const metaPathForRestore = path.join(agent.sessionDir, "session-meta.json");
        let metaEntry = null;
        try {
          const meta = await this._readMetaCached(metaPathForRestore);
          metaEntry = meta[path.basename(sessionPath)];
        } catch (err) {
          if (err.code !== "ENOENT") {
            log.warn(`session-meta read for tool-snapshot restore failed, recomputing from current agent config: ${err.message}`);
          }
        }
        restoredDriftDismissedFingerprint =
          typeof metaEntry?.capabilityDriftDismissedFingerprint === "string"
            ? metaEntry.capabilityDriftDismissedFingerprint
            : null;
        if (refreshCapabilitySnapshots) {
          // #1624 显式刷新：Case C 语义重算（含插件工具），强制持久化，
          // 并清空 dismissed 状态（旧 fingerprint 对新快照没有意义）。
          const disabled = agent.config?.tools?.disabled ?? DEFAULT_DISABLED_TOOL_NAMES;
          snapshotToolNames = computeToolSnapshot(allToolNames, disabled, {
            extraDisabled: extraDisabledToolNames,
          });
          shouldPersistRestoredToolNames = true;
          restoredDriftDismissedFingerprint = null;
        } else if (metaEntry && Array.isArray(metaEntry.toolNames)) {
          const restoredToolNames = uniqueToolNames(metaEntry.toolNames);
          const gatedRestoredToolNames = computeToolSnapshot(restoredToolNames, [], {
            extraDisabled: stableFeatureDisabledToolNames,
          });  // Case A, with current global feature gates enforced
          const repair = repairRestoredToolSnapshotDetailed(gatedRestoredToolNames, allToolNames);
          snapshotToolNames = repair.toolNames;
          shouldPersistRestoredToolNames = !sameToolNames(snapshotToolNames, metaEntry.toolNames);
        } else {
          // Legacy sessions created before tool snapshots had no stable tool
          // identity boundary. Establish one on first restore so future plugin
          // or dynamic tool registrations only affect newly created sessions.
          const disabled = agent.config?.tools?.disabled ?? DEFAULT_DISABLED_TOOL_NAMES;
          snapshotToolNames = computeToolSnapshot(stableRestoreToolNames, disabled, {
            extraDisabled: extraDisabledToolNames,
          });
          shouldPersistRestoredToolNames = true;
        }
      }
    } else {
      // Case C. Fresh agents (and agents upgrading from a pre-feature version)
      // have no tools.disabled field — apply DEFAULT_DISABLED_TOOL_NAMES so
      // dm is off by default. Explicit `[]` means "all on"
      // and is preserved via nullish-coalescing rather than `||`.
      const disabled = agent.config?.tools?.disabled ?? DEFAULT_DISABLED_TOOL_NAMES;
      snapshotToolNames = computeToolSnapshot(allToolNames, disabled, {
        extraDisabled: extraDisabledToolNames,
      });
    }

    // #1624 的能力漂移提示模板保留，但 restore 不再主动计算/唤醒。
    // 这里刻意不构造 live prompt / tool diff，避免切换旧会话时为隐藏提醒付出额外成本。
    let capabilityDrift = null;

    Object.assign(sessionEntry, {
      session,
      agentId: creatingAgentId,
      memoryEnabled: frozenMemoryEnabled,
      experienceEnabled: frozenExperienceEnabled,
      modelId: resolvedModel?.id || effectiveModel?.id || null,
      modelProvider: resolvedModel?.provider || effectiveModel?.provider || null,
      cwd: effectiveCwd,
      workspaceFolders: workspaceScope.workspaceFolders,
      workspaceMountId: workspaceMount?.mountId || null,
      workspaceLabel: workspaceMount?.label || null,
      authorizedFolders: folderScope.authorizedFolders,
      permissionMode: initialPermissionMode,
      accessMode: initialAccessMode,
      planMode: initialPlanMode,
      thinkingLevel: initialThinkingLevel,
      experiments: frozenExperimentFlags,
      toolNames: snapshotToolNames,  // null for legacy sessions (Case B), array otherwise
      activeToolDefinitions: activeToolDefinitionsFromSnapshot(allToolObjects, snapshotToolNames),
      ownerPluginId: pluginSessionMeta?.ownerPluginId || null,
      sessionKind: pluginSessionMeta?.kind || null,
      sessionVisibility: pluginSessionMeta?.visibility || "public",
      memoryReflectionSnapshot,
      // #1624：session 级提示数据，归属 sessionEntry（keyed by sessionPath），不挂 agent/engine
      capabilityDrift,
      capabilityDriftDismissedFingerprint: restoredDriftDismissedFingerprint,
      lastTouchedAt: Date.now(),
      unsub,
    });
    this._sessions.set(mapKey, sessionEntry);
    this._hibernatedSessionMeta.delete(mapKey);

    // Apply tool snapshot (Case A / Case C). Permission mode is a runtime
    // policy and does not change the stable tool schema.
    if (snapshotToolNames !== null) {
      session.setActiveToolsByName(snapshotToolNames);
    }

    if (restoredPromptSnapshot?.finalSystemPrompt) {
      this._applyFinalPromptSnapshot(session, restoredPromptSnapshot.finalSystemPrompt);
    }
    const finalSystemPrompt = this._getFinalSystemPrompt(session);
    const promptSnapshotToWrite = finalSystemPrompt
      ? { ...promptSnapshotForPersist, finalSystemPrompt }
      : promptSnapshotForPersist;
    this._renewCachePrefixContract(mapKey, sessionEntry, restore ? "session_restore" : "new_session");
    this._installCachePrefixGuard(mapKey, sessionEntry);

    // Persist fresh snapshots and repair/establish restored snapshots. Restored
    // legacy sessions with missing toolNames get a baseline on first restore,
    // so later plugin/dynamic tool registrations do not drift into old history.
    // writeSessionMeta is serialized and never rejects; awaiting gives
    // createSession a clean post-return state.
    if (!restore && sessionPath) {
      const metaPatch: any = {
        memoryEnabled: frozenMemoryEnabled,
        experienceEnabled: frozenExperienceEnabled,
        workspaceFolders: workspaceScope.workspaceFolders,
        authorizedFolders: folderScope.authorizedFolders,
        permissionMode: initialPermissionMode,
        accessMode: initialAccessMode,
        planMode: initialPlanMode,
        thinkingLevel: initialThinkingLevel,
        promptSnapshot: promptSnapshotToWrite,
      };
      if (workspaceMount?.mountId) {
        metaPatch.workspaceMountId = workspaceMount.mountId;
        metaPatch.workspaceLabel = workspaceMount.label || null;
      }
      const experimentsForMeta = sessionExperimentFlagsForMeta(frozenExperimentFlags);
      if (experimentsForMeta) {
        metaPatch.experiments = experimentsForMeta;
      }
      if (memoryReflectionSnapshot) {
        metaPatch.memoryReflectionSnapshot = memoryReflectionSnapshot;
      }
      if (pluginSessionMeta) {
        metaPatch.plugin = pluginSessionMeta;
      }
      if (snapshotToolNames !== null) metaPatch.toolNames = snapshotToolNames;
      await this.writeSessionMeta(sessionPath, metaPatch);
    } else if (restore && sessionPath) {
      const metaPatch: any = {};
      if (!restoredPromptSnapshot) metaPatch.promptSnapshot = promptSnapshotToWrite;
      if (shouldPersistRestoredToolNames && snapshotToolNames !== null) {
        metaPatch.toolNames = snapshotToolNames;
      }
      if (refreshCapabilitySnapshots) {
        // #1624 显式刷新：dismissed 状态随旧快照一并失效
        metaPatch.capabilityDriftDismissedFingerprint = null;
      }
      if (Object.keys(metaPatch).length > 0) {
        await this.writeSessionMeta(sessionPath, metaPatch);
      }
    }

    // LRU 淘汰：按 lastTouchedAt 排序，跳过 streaming 和焦点 session
    if (this._sessions.size > MAX_CACHED_SESSIONS) {
      const focusPath = this.currentSessionPath;
      const candidates = [...this._sessions.entries()]
        .filter(([key, e]) => key !== mapKey && key !== focusPath && !e.session.isStreaming)
        .sort((a, b) => a[1].lastTouchedAt - b[1].lastTouchedAt);
      for (const [key, entry] of candidates) {
        // 记忆收尾（fire-and-forget，淘汰场景不阻塞）
        const agent = this._d.getAgentById(entry.agentId) || this._d.getAgent();
        agent?._memoryTicker?.notifySessionEnd(key).catch((err) =>
          log.warn(`LRU 淘汰 ${path.basename(key)}: notifySessionEnd failed: ${err.message}`),
        );
        await this._teardownSessionEntry(entry, key, "lru");
        this._sessions.delete(key);
        if (this._sessions.size <= MAX_CACHED_SESSIONS) break;
      }
    }

    if (!restore) {
      this._refreshAgentAppearanceSummaryAfterCreate(agent, resolvedModel || effectiveModel || null);
    }

    return { session, sessionPath: sessionPath || mapKey, agentId: creatingAgentId };
  }
