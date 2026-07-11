/** EngineToolsEvents owns the tools-events responsibilities of HanaEngine. */
import path from "path";
import { createPluginDevTools } from ".././plugin-dev-tools.ts";
import { getToolSessionPath, normalizeToolRuntimeContext } from "../../lib/tools/tool-session.ts";
import { debugLog } from "../../lib/debug-log.ts";
import { createSandboxedTools } from "../../lib/sandbox/index.ts";
import { externalReadPathsFromSessionFiles } from "../../lib/sandbox/win32-policy.ts";
import { assertAllToolsCategorized } from "../../shared/tool-categories.ts";
import { workspaceRootsForSandbox } from "../../shared/workspace-scope.ts";
import { wrapWithCheckpoint } from "../../lib/checkpoint-wrapper.ts";
import { wrapWithSessionPermission } from "../../lib/tools/session-permission-wrapper.ts";
import { filterToolObjectsByAvailability } from ".././tool-availability.ts";
import { resolveChannelsEnabledForToolAvailability, EDUCATION_CORE_PLUGIN_ID, EDUCATION_BRIDGE_SYNC_REQUEST, unavailableEducationHostTool, educationWorkflowScript, moduleLog, toolAvailabilityLog } from "./helpers.ts";
import { EngineLifecycle } from "./lifecycle.ts";

export abstract class EngineToolsEvents extends EngineLifecycle {


  // ════════════════════════════
  //  工具构建
  // ════════════════════════════

  buildTools(cwd, customTools, opts: any = {}) {
    let ct = customTools;
    let agentId;
    let toolAgent;
    if (!ct) {
      // 通过 opts.agentDir 反查 agent 实例，避免隐式依赖焦点 agent
      if (opts.agentDir) {
        const dirAgentId = path.basename(opts.agentDir);
        const dirAgent = this.getAgent(dirAgentId);
        if (!dirAgent) throw new Error(`buildTools: agent "${dirAgentId}" not found`);
        ct = dirAgent.tools;
        agentId = dirAgentId;
        toolAgent = dirAgent;
      } else {
        ct = this.agent.tools;
        agentId = this.agent?.id || "";
        toolAgent = this.agent;
      }
    } else {
      agentId = opts.agentDir ? path.basename(opts.agentDir) : (this.agent?.id || "");
      toolAgent = opts.agentDir ? this.getAgent(agentId) : this.agent;
    }
    const getSessionPath = typeof opts.getSessionPath === "function"
      ? opts.getSessionPath
      : (() => null);

    // Append plugin tools
    const pluginTools = this._pluginManager?.getAllTools() || [];
    const executionBoundary = this._runtimeContext
      ? this.createExecutionBoundary({ workbenchRoot: cwd })
      : null;
    const executionScope = executionBoundary
      ? { serverNodeId: executionBoundary.serverNodeId, executionBoundary }
      : {};
    const educationHostToolLookup = { tools: [] as any[] };
    let educationHostToolCallSeq = 0;
    const findEducationHostTool = (name) =>
      educationHostToolLookup.tools.find((tool) => tool?.name === name && typeof tool.execute === "function") || null;
    const callEducationHostTool = async (toolName, params, runtimeCtx, signalOrRuntimeCtx, onUpdate) => {
      const hostTool = findEducationHostTool(toolName);
      if (!hostTool) return unavailableEducationHostTool(toolName, params);
      educationHostToolCallSeq += 1;
      return hostTool.execute(
        `education-orchestration-${toolName}-${educationHostToolCallSeq}`,
        params,
        signalOrRuntimeCtx,
        onUpdate,
        runtimeCtx,
      );
    };
    const createEducationOrchestrationAdapters = (runtimeCtx, signalOrRuntimeCtx, onUpdate) => ({
      subagent: (payload) => callEducationHostTool("subagent", payload, runtimeCtx, signalOrRuntimeCtx, onUpdate),
      workflow: (payload) => callEducationHostTool("workflow", {
        script: educationWorkflowScript(payload),
        args: { education: payload },
      }, runtimeCtx, signalOrRuntimeCtx, onUpdate),
      stageFiles: (payload) => callEducationHostTool("stage_files", payload, runtimeCtx, signalOrRuntimeCtx, onUpdate),
      notify: (payload) => callEducationHostTool("notify", payload, runtimeCtx, signalOrRuntimeCtx, onUpdate),
      bridgeSync: (payload) => {
        const bus = this._eventBus || this._hubCallbacks?.eventBus || null;
        if (typeof bus?.hasHandler !== "function" || !bus.hasHandler(EDUCATION_BRIDGE_SYNC_REQUEST)) {
          return unavailableEducationHostTool("bridge.sync", payload, "handler_unavailable");
        }
        return bus.request(EDUCATION_BRIDGE_SYNC_REQUEST, payload);
      },
    });
    const withRuntimeContext = (tool) => {
      if (!tool?.execute) return tool;
      return {
        ...tool,
        execute: (toolCallId, params, signalOrRuntimeCtx, onUpdate, piCtx) => {
          const { ctx: runtimeCtx } = normalizeToolRuntimeContext(signalOrRuntimeCtx, piCtx);
          const sessionPath = runtimeCtx?.sessionPath
            || getToolSessionPath(runtimeCtx)
            || getSessionPath()
            || null;
          const mergedCtx = {
            ...runtimeCtx,
            ...(sessionPath ? { sessionPath } : {}),
            ...(opts.bridgeContext ? { bridgeContext: opts.bridgeContext } : {}),
            agentId,
            ...executionScope,
          };
          return tool.execute(toolCallId, params, signalOrRuntimeCtx, onUpdate, mergedCtx);
        },
      };
    };
    const runtimeCustomTools = ct.map(withRuntimeContext);
    const wrappedPluginTools = pluginTools.map(t => ({
      ...t,
      execute: (toolCallId, params, signalOrRuntimeCtx, onUpdate, piCtx) => {
        const { ctx: runtimeCtx } = normalizeToolRuntimeContext(signalOrRuntimeCtx, piCtx);
        const sessionPath = runtimeCtx?.sessionPath
          || getToolSessionPath(runtimeCtx)
          || getSessionPath()
          || null;
        const mergedCtx = {
          ...runtimeCtx,
          ...(sessionPath ? { sessionPath } : {}),
          ...(opts.bridgeContext ? { bridgeContext: opts.bridgeContext } : {}),
          agentId,
          ...executionScope,
        };
        if (t._pluginId === EDUCATION_CORE_PLUGIN_ID && !mergedCtx.educationOrchestrationAdapters) {
          mergedCtx.educationOrchestrationAdapters = createEducationOrchestrationAdapters(
            mergedCtx,
            signalOrRuntimeCtx,
            onUpdate,
          );
        }
        return t.execute(toolCallId, params, signalOrRuntimeCtx, onUpdate, mergedCtx);
      },
    }));
    const pluginDevTools = this._pluginDevService && this._prefs.getPluginDevToolsEnabled?.() === true
      ? createPluginDevTools({
          pluginDevService: this._pluginDevService,
          getAgentId: () => agentId,
        })
      : [];
    const allTools = filterToolObjectsByAvailability(
      [...runtimeCustomTools, ...wrappedPluginTools, ...pluginDevTools],
      toolAgent?.config || {},
      {
        agentId,
        channelsEnabled: resolveChannelsEnabledForToolAvailability(this),
      },
      { warn: (msg) => toolAvailabilityLog.warn(msg) },
    );

    const effectiveAgentDir = opts.agentDir || this.agent.agentDir;
    const effectiveWorkspace = opts.workspace !== undefined ? opts.workspace : this.homeCwd;
    const workspaceFolders = opts.workspaceFolders || [];
    const staticAuthorizedFolders = Array.isArray(opts.authorizedFolders) ? opts.authorizedFolders : [];
    const getAuthorizedFolders = typeof opts.getAuthorizedFolders === "function"
      ? () => {
          const folders = opts.getAuthorizedFolders();
          return Array.isArray(folders) ? folders : [];
        }
      : () => staticAuthorizedFolders;
    const fileReadSessionPaths = Array.isArray(opts.fileReadSessionPaths)
      ? opts.fileReadSessionPaths.filter((sp) => typeof sp === "string" && sp.trim())
      : [];
    const getExternalReadPaths = () => {
      const sessionPaths = [];
      const seenSessionPaths = new Set();
      const addSessionPath = (sp) => {
        if (!sp || seenSessionPaths.has(sp)) return;
        seenSessionPaths.add(sp);
        sessionPaths.push(sp);
      };
      addSessionPath(getSessionPath());
      for (const sp of fileReadSessionPaths) addSessionPath(sp);
      if (!sessionPaths.length) return [];
      const files = typeof this.listSessionFiles === "function"
        ? sessionPaths.flatMap((sp) => this.listSessionFiles(sp))
        : [];
      return externalReadPathsFromSessionFiles(files, {
        workspaceRoots: workspaceRootsForSandbox(effectiveWorkspace, workspaceFolders, getAuthorizedFolders()),
        hanakoHome: this.hanakoHome,
      });
    };

    let result = createSandboxedTools(cwd, allTools, {
      agentDir: effectiveAgentDir,
      workspace: effectiveWorkspace,
      workspaceFolders,
      authorizedFolders: staticAuthorizedFolders,
      getAuthorizedFolders,
      hanakoHome: this.hanakoHome,
      executionBoundary,
      getSandboxEnabled: () => this._readPreferences().sandbox !== false,
      getSandboxNetworkEnabled: () => process.platform === "win32"
        ? true
        : this._readPreferences().sandbox_network !== false,
      getExternalReadPaths,
      getSessionPath,
      resolveSessionFile: (fileId, options: any = {}) => {
        const lookupSessionPath = options?.sessionPath || getSessionPath() || null;
        return this.getSessionFile?.(fileId, { sessionPath: lookupSessionPath }) || null;
      },
      recordFileOperation: (entry) => this.recordSessionFileOperation(entry),
      getVisionBridge: () => this.getVisionBridge(),
      isVisionAuxiliaryEnabled: () => this.isVisionAuxiliaryEnabled(),
      legacyCleanupQueue: this._win32LegacySandboxCleanupQueue,
    } as any);

    // Checkpoint wrapper (outside sandbox layer)
    const backupCfg = this._prefs.getFileBackup();
    if (backupCfg.enabled) {
      result = {
        ...result,
        tools: wrapWithCheckpoint(result.tools, {
          store: this._checkpointStore,
          maxFileSizeKb: backupCfg.max_file_size_kb,
          cwd,
          getSessionPath,
        }),
      };
    }

    const getPermissionMode = typeof opts.getPermissionMode === "function"
      ? opts.getPermissionMode
      : (sessionPath) => this.getSessionPermissionMode(sessionPath);
    // 拦截上下文（如 { isSubagent }）：classify 据此做与 mode 无关的固定边界（防自递归等）。
    const permissionContext = opts.permissionContext || null;
    const allowHumanApproval = opts.allowHumanApproval !== false;
    result = {
      ...result,
      tools: wrapWithSessionPermission(result.tools, {
        getSessionPath,
        getPermissionMode,
        permissionContext,
        allowHumanApproval,
        getConfirmStore: () => this._confirmStore,
        getApprovalGateway: () => this._approvalGateway,
        emitEvent: (event, sessionPath) => this._emitEvent(event, sessionPath),
      }),
      customTools: wrapWithSessionPermission(result.customTools, {
        getSessionPath,
        getPermissionMode,
        permissionContext,
        allowHumanApproval,
        getConfirmStore: () => this._confirmStore,
        getApprovalGateway: () => this._approvalGateway,
        emitEvent: (event, sessionPath) => this._emitEvent(event, sessionPath),
      }),
    };
    educationHostToolLookup.tools = [
      ...(Array.isArray(result.tools) ? result.tools : []),
      ...(Array.isArray(result.customTools) ? result.customTools : []),
    ];

    // Startup assertion: every built-in tool must be categorized in
    // shared/tool-categories.js. All session-creation paths route through
    // this function, so a single check here catches the whole surface.
    assertAllToolsCategorized([
      ...result.tools.map((t) => t.name).filter(Boolean),
      ...runtimeCustomTools
        .filter((t) => !t._pluginId)
        .map((t) => t.name)
        .filter(Boolean),
    ]);

    return result;
  }

  // ════════════════════════════
  //  事件系统
  // ════════════════════════════

  /**
   * Hub 构造后注入回调，替代旧的 engine._hub = this 双向引用。
   * Manager 通过 getHub() lazy getter 拿到这个对象。
   */
  setHubCallbacks(callbacks) {
    this._hubCallbacks = callbacks;
    // 把 hub 引用补给 slash dispatcher（Phase 3：bridge-manager / WS 入口都靠它路由命令）
    if (callbacks?.hub) this._slashSystem?.dispatcher?.setHub(callbacks.hub);
  }

  registerAgentPhoneAbortHandler(handler, meta: any = {}) {
    return this._hubCallbacks?.registerAgentPhoneAbortHandler?.(handler, meta) || (() => {});
  }

  setEventBus(bus) {
    for (const fn of this._listeners) bus.subscribe(fn);
    this._listeners.clear();
    this._eventBus = bus;
  }

  getEventBus() {
    return this._eventBus;
  }

  subscribe(listener) {
    if (this._eventBus) return this._eventBus.subscribe(listener);
    this._listeners.add(listener);
    return () => this._listeners.delete(listener);
  }

  _emitEvent(event, sessionPath) {
    if (this._eventBus) {
      this._eventBus.emit(event, sessionPath);
    } else {
      for (const fn of this._listeners) {
        // 单个 listener 抛错不能中断对其余 listener 的分发，但要记录避免静默漏处理事件。
        try { fn(event, sessionPath); } catch (err) { moduleLog.warn(`event listener threw for ${event?.type}: ${err?.message}`); }
      }
    }
  }

  emitEvent(event, sessionPath) { this._emitEvent(event, sessionPath); }

  _emitAppEvent(type, payload: any = {}) {
    if (typeof type !== "string" || !type) return;
    const normalizedPayload = payload && typeof payload === "object" && !Array.isArray(payload)
      ? payload
      : {};
    this._emitEvent({
      type: "app_event",
      event: {
        type,
        payload: normalizedPayload,
        source: "server",
      },
    }, null);
  }

  emitDevLog(text, level = "info") {
    const entry = { text, level, ts: Date.now() };
    this._devLogs.push(entry);
    if (this._devLogs.length > this._devLogsMax) {
      this._devLogs.shift();
    }
    const dl = debugLog();
    if (dl) {
      if (level === "error") dl.error("engine", text);
      else dl.log("engine", text);
    }
    this._emitEvent({ type: "devlog", text, level }, null);
  }

  getDevLogs() {
    return this._devLogs;
  }
}
