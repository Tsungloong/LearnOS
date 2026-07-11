/** runtime operations for SessionCoordinator. */
import path from "path";
import { refreshSessionModelFromRegistry } from "../../lib/pi-sdk/index.ts";
import { teardownSessionResources } from ".././session-teardown.ts";
import { log, estimateSessionRuntimeRetainedBytes } from "./helpers.ts";
/**
   * 获取当前焦点 session 的完整模型引用 {id, provider}。
   *
   * 数据源：entry 的 modelId + modelProvider 字段（session 创建和 switchSessionModel
   * 时成对写入）。找不到 provider（意味着 session 未完整初始化）返回 null——
   * 禁止按单 id 降级。
   */
  export function getCurrentSessionModelRef(this: any) {
    const sp = this.currentSessionPath;
    if (!sp) return null;
    const entry = this._sessions.get(sp) || this._hibernatedSessionMeta.get(sp);
    if (!entry?.modelId || !entry?.modelProvider) return null;
    return { id: entry.modelId, provider: entry.modelProvider };
  }

  /** 中断所有正在 streaming 的 session */
  export async function abortAllStreaming(this: any) {
    let count = 0;
    for (const [sp, entry] of this._sessions) {
      if (entry.session.isStreaming) {
        this._cleanupAbortedSessionSidecars(sp, "abort_all");
        if (this._forceReleaseStreamingSession(entry, sp, "abort_all")) count++;
      }
    }
    return count;
  }

  // ── Lifecycle teardown (统一入口) ──

  /**
   * 强制释放一个卡在 streaming 状态的 session。
   *
   * 停止按钮属于控制平面，不能等待 provider stream 自己收尾。这里先把
   * Hanako 侧的 sessionPath 控制权释放出来，再把 SDK abort 和资源清理
   * 丢到后台继续做。旧 session 的事件订阅和 SDK agent 连接会先断开，
   * 避免它之后恢复时把过期 delta 写回同一个前端会话或历史文件。
   *
   * @param {object} entry
   * @param {string} sessionPath
   * @param {string} reason
   * @returns {boolean}
   * @private
   */
  export function _forceReleaseStreamingSession(this: any, entry: any, sessionPath: any, reason: any) {
    if (!entry?.session?.isStreaming) return false;

    const session = entry.session;
    const spShort = sessionPath ? path.basename(sessionPath) : "(anon)";
    entry.lastTouchedAt = Date.now();

    this._clearRuntimePressureTimer(sessionPath);
    this._hibernatedSessionMeta.delete(sessionPath);
    this._sessions.delete(sessionPath);
    if (this._session === session || this.currentSessionPath === sessionPath) {
      this._session = null;
      this._currentSessionPath = null;
      this._sessionStarted = false;
    }

    const unsub = entry.unsub;
    entry.unsub = null;
    try {
      unsub?.();
    } catch (err) {
      log.warn(`forceRelease[${reason}] ${spShort}: unsub failed: ${err.message}`);
    }

    this._d.emitEvent?.({
      type: "session_status",
      isStreaming: false,
      aborted: true,
      reason,
    }, sessionPath);

    try {
      const abortPromise = session.abort?.();
      Promise.resolve(abortPromise).catch((err) =>
        log.warn(`forceRelease[${reason}] ${spShort}: abort failed: ${err.message}`),
      );
    } catch (err) {
      log.warn(`forceRelease[${reason}] ${spShort}: abort failed: ${err.message}`);
    }

    try {
      session.dispose?.();
    } catch (err) {
      log.warn(`forceRelease[${reason}] ${spShort}: session.dispose failed: ${err.message}`);
    }

    this._teardownSessionEntry(entry, sessionPath, reason).catch((err) =>
      log.warn(`forceRelease[${reason}] ${spShort}: teardown failed: ${err.message}`),
    );
    return true;
  }

  /**
   * 释放一个 sessionEntry 的所有资源。
   *
   * 三步契约:
   *   1. emit session_shutdown — 让 SDK 扩展清理 setInterval / store 订阅
   *   2. unsub — 取消 Hanako 层的 session 事件转发
   *   3. session.dispose — 让 SDK 释放 agent 订阅和 event listeners
   *
   * 任何一步失败都 log.warn 并继续下一步, 保证下游资源一定被释放。
   *
   * 契约背景: SDK 的 AgentSession.dispose() 本身不 emit session_shutdown,
   * 消费方必须显式 emit, 否则 deferred-result-ext 的 30 秒 setInterval
   * 永远不会被清理。
   *
   * @param {object} entry - sessionEntry (session, unsub, agentId, ...)
   * @param {string} sessionPath - 用于日志识别
   * @param {string} reason - teardown 原因 (lru / close / close_all / isolated)
   * @private
   */
  export async function _teardownSessionEntry(this: any, entry: any, sessionPath: any, reason: any) {
    if (!entry) return;
    const spShort = sessionPath ? path.basename(sessionPath) : "(anon)";
    await teardownSessionResources({
      session: entry.session,
      unsub: entry.unsub,
      label: `teardown[${reason}] ${spShort}`,
      warn: (msg) => log.warn(msg),
    });
  }

  export function _canHibernateSessionRuntime(this: any, entry: any, sessionPath: any) {
    if (!entry?.session || !sessionPath) return false;
    if (entry.session.isStreaming || entry.session.isCompacting || entry._switching) return false;
    if (this._prePromptAbortControllers.has(sessionPath)) return false;
    const pendingDeferred = this._d.getDeferredResultStore?.()?.listPending?.(sessionPath);
    if (Array.isArray(pendingDeferred) && pendingDeferred.length > 0) return false;
    return true;
  }

  export async function hibernateSessionRuntime(this: any, sessionPath: any, reason = "memory_pressure") {
    const entry = this._sessions.get(sessionPath);
    if (!entry) return false;
    if (!this._canHibernateSessionRuntime(entry, sessionPath)) return false;

    const isFocus = this._session === entry.session || this.currentSessionPath === sessionPath;
    if (isFocus) this._currentSessionPath = sessionPath;
    this._hibernatedSessionMeta.set(sessionPath, {
      agentId: entry.agentId,
      memoryEnabled: entry.memoryEnabled,
      experienceEnabled: entry.experienceEnabled,
      modelId: entry.modelId,
      modelProvider: entry.modelProvider,
      cwd: entry.cwd || entry.session?.sessionManager?.getCwd?.() || null,
      workspaceFolders: Array.isArray(entry.workspaceFolders) ? [...entry.workspaceFolders] : [],
      authorizedFolders: Array.isArray(entry.authorizedFolders) ? [...entry.authorizedFolders] : [],
      permissionMode: entry.permissionMode,
      accessMode: entry.accessMode,
      planMode: entry.planMode,
      thinkingLevel: entry.thinkingLevel,
      toolNames: Array.isArray(entry.toolNames) ? [...entry.toolNames] : entry.toolNames,
      contextUsage: entry.session?.getContextUsage?.() || null,
      hibernatedAt: Date.now(),
    });
    await this._teardownSessionEntry(entry, sessionPath, reason);
    this._sessions.delete(sessionPath);
    this._clearRuntimePressureTimer(sessionPath);
    if (isFocus) {
      this._session = null;
    }
    log.log(`session runtime hibernated (${reason}): ${path.basename(sessionPath)}`);
    return true;
  }

  export function checkRuntimeMemoryPressure(this: any, sessionPath: any, reason = "manual") {
    return this._checkRuntimeMemoryPressure(sessionPath, reason);
  }

  export async function _checkRuntimeMemoryPressure(this: any, sessionPath: any, reason: any) {
    const entry = this._sessions.get(sessionPath);
    if (!entry) return { hibernated: false, reason: "not_loaded" };
    if (!this._memoryPressure.enabled) return { hibernated: false, reason: "disabled" };
    if (!this._canHibernateSessionRuntime(entry, sessionPath)) {
      return { hibernated: false, reason: "busy" };
    }

    const retainedBytes = estimateSessionRuntimeRetainedBytes(entry.session);
    const memory = this._readMemoryUsage();
    const thresholds = this._memoryPressure.thresholds;
    const externalBytes = (memory.external || 0) + (memory.arrayBuffers || 0);
    const payloadPressure = retainedBytes >= thresholds.highPayloadBytes;
    const processPressure = memory.rss >= thresholds.highRssBytes || externalBytes >= thresholds.highExternalBytes;
    const shouldHibernate = payloadPressure || (processPressure && retainedBytes >= thresholds.minRetainedBytes);
    if (!shouldHibernate) {
      return { hibernated: false, reason: "below_threshold", retainedBytes, memory };
    }

    const hibernated = await this.hibernateSessionRuntime(sessionPath, `memory_pressure:${reason}`);
    return {
      hibernated,
      reason: hibernated ? "memory_pressure" : "busy",
      retainedBytes,
      memory,
    };
  }

  export function _readMemoryUsage(this: any) {
    try {
      const usage = this._memoryPressure.getMemoryUsage();
      return {
        rss: Number(usage?.rss) || 0,
        heapUsed: Number(usage?.heapUsed) || 0,
        external: Number(usage?.external) || 0,
        arrayBuffers: Number(usage?.arrayBuffers) || 0,
      };
    } catch (err) {
      log.warn(`memory pressure usage read failed: ${err.message}`);
      return { rss: 0, heapUsed: 0, external: 0, arrayBuffers: 0 };
    }
  }

  export function _scheduleRuntimePressureCheck(this: any, sessionPath: any, reason = "post_turn") {
    if (!this._memoryPressure.enabled || !sessionPath) return;
    const entry = this._sessions.get(sessionPath);
    if (!entry) return;
    const scheduledSession = entry.session;
    this._clearRuntimePressureTimer(sessionPath);
    const delay = Math.max(0, Number(this._memoryPressure.thresholds.checkDelayMs) || 0);
    const timer = setTimeout(() => {
      this._runtimePressureTimers.delete(sessionPath);
      const current = this._sessions.get(sessionPath);
      if (!current || current.session !== scheduledSession) return;
      this._checkRuntimeMemoryPressure(sessionPath, reason).catch((err) => {
        log.warn(`runtime pressure check failed for ${path.basename(sessionPath)}: ${err.message}`);
      });
    }, delay);
    timer.unref?.();
    this._runtimePressureTimers.set(sessionPath, timer);
  }

  export function _clearRuntimePressureTimer(this: any, sessionPath: any) {
    const timer = this._runtimePressureTimers.get(sessionPath);
    if (!timer) return;
    clearTimeout(timer);
    this._runtimePressureTimers.delete(sessionPath);
  }

  // ── Session 关闭 ──

  export async function discardSessionRuntime(this: any, sessionPath: any, reason = "discard") {
    if (!sessionPath) return false;
    this._clearRuntimePressureTimer(sessionPath);
    const hadHibernated = this._hibernatedSessionMeta.delete(sessionPath);
    const entry = this._sessions.get(sessionPath);
    if (entry) {
      const agent = this._d.getAgentById(entry.agentId) || this._d.getAgent();
      agent?._memoryTicker?.notifySessionEnd(sessionPath).catch((err) =>
        log.warn(`discardSessionRuntime ${path.basename(sessionPath)}: notifySessionEnd failed: ${err.message}`),
      );
      if (entry.session.isStreaming) {
        this._forceReleaseStreamingSession(entry, sessionPath, reason);
      } else {
        await this._teardownSessionEntry(entry, sessionPath, reason);
        this._sessions.delete(sessionPath);
      }
    }

    // 清理该 session 的 pending confirmation / deferred result
    this._d.getConfirmStore?.()?.abortBySession(sessionPath);
    this._d.getDeferredResultStore?.()?.clearBySession(sessionPath);
    if (sessionPath) {
      try {
        this._d.closeTerminalsForSession?.(sessionPath);
      } catch (err) {
        log.warn(`discardSessionRuntime ${path.basename(sessionPath)}: close terminals failed: ${err.message}`);
      }
    }
    if (sessionPath === this.currentSessionPath) {
      this._session = null;
      this._currentSessionPath = null;
      this._sessionStarted = false;
    }
    const discarded = !!entry || hadHibernated;
    if (discarded && typeof this._d.onSessionRuntimeDiscarded === "function") {
      try {
        await this._d.onSessionRuntimeDiscarded(sessionPath, reason);
      } catch (err) {
        log.warn(`discardSessionRuntime ${path.basename(sessionPath)}: runtime state cleanup failed: ${(err as any).message}`);
      }
    }
    return discarded;
  }

  export async function discardSessionsForAgent(this: any, agentId: any, reason = "agent deleted") {
    if (!agentId) return 0;
    const paths = new Set();
    for (const [sessionPath, entry] of this._sessions) {
      const entryAgentId = entry?.agentId || this._d.agentIdFromSessionPath?.(sessionPath);
      if (entryAgentId === agentId) paths.add(sessionPath);
    }
    for (const [sessionPath, entry] of this._hibernatedSessionMeta) {
      const entryAgentId = entry?.agentId || this._d.agentIdFromSessionPath?.(sessionPath);
      if (entryAgentId === agentId) paths.add(sessionPath);
    }
    let discarded = 0;
    for (const sessionPath of paths) {
      if (await this.discardSessionRuntime(sessionPath, reason)) discarded += 1;
    }
    return discarded;
  }

  export async function closeSession(this: any, sessionPath: any) {
    return this.discardSessionRuntime(sessionPath, "close");
  }

  export async function closeAllSessions(this: any) {
    for (const sessionPath of this._runtimePressureTimers.keys()) {
      this._clearRuntimePressureTimer(sessionPath);
    }
    // abort all streaming sessions + teardown（记忆收尾由 disposeAll 带超时处理）
    for (const [sessionPath, entry] of this._sessions) {
      if (entry.session.isStreaming) {
        this._forceReleaseStreamingSession(entry, sessionPath, "close_all");
      } else {
        await this._teardownSessionEntry(entry, sessionPath, "close_all");
      }
      // closeAll 只卸载运行时 sidecar，不代表删除 session。
      // pending confirmation 必须 abort；后台任务结果由 DeferredResultCoordinator
      // 按 sessionPath 持久投递，closeAll 只卸载 runtime，不应清掉 pending。
      this._d.getConfirmStore?.()?.abortBySession(sessionPath);
    }
    try {
      this._d.closeAllTerminals?.();
    } catch (err) {
      log.warn(`closeAllSessions: close terminals failed: ${err.message}`);
    }
    this._sessions.clear();
    this._hibernatedSessionMeta.clear();
    this._session = null;
    this._currentSessionPath = null;
  }

  export async function cleanupSession(this: any) {
    await this.closeAllSessions();
    log.log("sessions cleaned up");
  }

  /**
   * Provider 配置变更后，强制所有 active session 从 ModelRegistry 重新解析
   * 当前 model 对象。
   *
   * 必要性：Pi SDK 把 baseUrl 烤在 model 对象字段里，session 持的是创建时
   * 的对象引用。Hanako 这边 ModelRegistry.refresh() 之后会重建模型对象，
   * 但 session 还指向旧对象——下一个 turn 仍用旧 baseUrl 发请求。
   * 本方法由 engine.onProviderChanged() 触发。
   */
  export function refreshAllSessionsModels(this: any) {
    for (const [sessionPath, entry] of this._sessions) {
      try {
        refreshSessionModelFromRegistry(entry.session);
        this._renewCachePrefixContract(sessionPath, entry, "provider_refresh");
      } catch (err) {
        log.warn(`refreshAllSessionsModels: ${err.message}`);
      }
    }
  }
