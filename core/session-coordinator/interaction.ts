/** interaction operations for SessionCoordinator. */
import path from "path";
import { SessionManager } from "../../lib/pi-sdk/index.ts";
import { evaluateSessionHealth, repairOrphanToolResultEntriesInFile } from ".././session-health.ts";
import { BrowserManager } from "../../lib/browser/browser-manager.ts";
import { t } from "../../lib/i18n.ts";
import { isActiveSessionPath } from ".././message-utils.ts";
import { prepareVisionInputForTextOnlyModel } from ".././vision-prepare.ts";
import { prepareModelImageInputsForPrompt } from ".././model-image-preprocess.ts";
import { pruneSessionInlineMediaHistory, repairSessionInlineMediaEntriesInFile } from ".././session-inline-media-prune.ts";
import { repairOversizedSessionEntries, repairOversizedSessionEntriesInFile } from ".././session-jsonl-file.ts";
import { normalizeSessionTurnContext } from ".././session-turn-context.ts";
import { log, assertVideoInputSupported, assertAudioInputSupported, buildPromptMediaOptions } from "./helpers.ts";
export async function switchSession(this: any, sessionPath: any) {
    // 只接受"对话焦点"路径，拒绝 subagent-sessions/、activity/、.ephemeral/ 等旁路
    // 目录下的 session 文件。一旦这类路径混入焦点指针，listSessions 的占位逻辑会把
    // 它伪造成"新对话"幻影条目（不能归档、重启即消失）。
    if (!isActiveSessionPath(sessionPath, this._d.agentsDir)) {
      throw new Error(`switchSession: path must be in active desktop session agents/{id}/sessions/*.jsonl; got ${sessionPath}`);
    }
    if (this._isDeletedAgentSessionPath(sessionPath)) {
      throw new Error("switchSession: session belongs to a deleted agent");
    }

    // 切到已有 session 时清空 pendingModel（用户的临时选择不应跟到别的 session）
    this._pendingModel = null;

    const targetAgentId = this._d.agentIdFromSessionPath(sessionPath);
    if (targetAgentId && targetAgentId !== this._d.getActiveAgentId()) {
      // Phase 1: 跨 agent 切换只切指针，不清旧 session
      await this._d.switchAgentOnly(targetAgentId);
    }

    // 从 session-owned state 恢复记忆开关（model 由 PI SDK 从 JSONL 恢复，不在此处读取）
    const memoryEnabled = this.getSessionMemoryEnabled(sessionPath);

    // 如果已在 map 中，切指针
    const existing = this._sessions.get(sessionPath);
    if (existing) {
      if (this._session && this._session !== existing.session) {
        const oldSp = this._session.sessionManager?.getSessionFile?.();
        if (oldSp) {
          const oldEntry = this._sessions.get(oldSp);
          const oldAgent = oldEntry ? this._d.getAgentById(oldEntry.agentId) : this._d.getAgent();
          // fire-and-forget：memory flush 不阻塞 switch。memory.md 由 onCompiled 回调
          // 刷到 agent._systemPrompt，只影响下次新建 session；老 session 用自己创建时的
          // 快照，对后台异步刷新完全透明。
          oldAgent?._memoryTicker?.notifySessionEnd(oldSp).catch((err) =>
            log.warn(`switchSession ${path.basename(oldSp)}: notifySessionEnd failed: ${err.message}`),
          );
        }
      }
      this._session = existing.session;
      this._currentSessionPath = sessionPath;
      existing.lastTouchedAt = Date.now();
      return existing.session;
    }

    // 不在 map 中，先触发旧 session 的 memory flush（后台跑），再新建
    if (this._session) {
      const oldSp = this._session.sessionManager?.getSessionFile?.();
      if (oldSp) {
        const oldEntry = this._sessions.get(oldSp);
        const oldAgent = oldEntry ? this._d.getAgentById(oldEntry.agentId) : this._d.getAgent();
        oldAgent?._memoryTicker?.notifySessionEnd(oldSp).catch((err) =>
          log.warn(`switchSession ${path.basename(oldSp)}: notifySessionEnd failed: ${err.message}`),
        );
      }
    }
    // #521: 在恢复前扫描会话尾部，若最近 N 条 assistant 大量 stopReason=error
    // 说明用户已经撞到了"反复 empty_stream"循环，给前端发警告事件让 UI 提示用户
    // 新建会话或修复。restore 本身仍然继续，避免破坏用户预期。
    this._emitSessionHealthWarning(sessionPath);
    // 在 open 前修复巨型/坏 JSONL 行，避免 SessionManager.open 整文件 parse 卡住。
    this._repairOversizedSessionHistory(sessionPath);
    // #1285: 在 open 前修复坏会话的孤儿 toolResult（必须早于 SessionManager.open）
    this._repairOrphanToolHistory(sessionPath);
    this._repairInlineMediaHistory(sessionPath);

    // 冷启动恢复：model 由 PI SDK 从 session JSONL 恢复（单一数据源），不从 session-meta.json 读
    const sessionMgr = SessionManager.open(sessionPath, this._d.getAgent().sessionDir);
    const cwd = sessionMgr.getCwd?.() || undefined;
    const result = await this.createSession(sessionMgr, cwd, memoryEnabled, null, {
      restore: true,
      agent: this._d.getAgent(),
      agentId: targetAgentId || this._d.getActiveAgentId(),
    });
    return result.session;
  }

  /** @private 检查 session 健康度并在 unhealthy 时 log + emit 事件，不抛错 */
  export function _emitSessionHealthWarning(this: any, sessionPath: any) {
    try {
      const health = evaluateSessionHealth(sessionPath);
      if (health.healthy) return;
      log.warn(
        `session restore: ${path.basename(sessionPath)} unhealthy (`
        + `${health.recentErrors}/${health.totalChecked} recent assistant messages had stopReason=error). `
        + `User may need to start a new session — see #521.`
      );
      this._d.emitEvent?.({
        type: "session_unhealthy_warning",
        recentErrors: health.recentErrors,
        totalChecked: health.totalChecked,
      }, sessionPath);
    } catch (err) {
      // 健康度检查不能阻塞 restore，吃掉所有错误
      log.warn(`session health check failed for ${path.basename(sessionPath)}: ${err.message}`);
    }
  }

  /**
   * @private #1285 读时结构修复：在 SessionManager.open 之前清理已落盘坏会话里的孤儿
   * toolResult entry（父 toolCall 属于会被 SDK 丢弃的 error/aborted assistant），避免
   * 重放时序列化出无前驱 tool_calls 的 role:"tool" → OpenAI-compatible provider 400。
   *
   * 必须在 open 之前调用：修复发生在文件层，open 之后 SessionManager 从已清理文件加载。
   * 容错不阻塞 restore（异常吃掉；运行时 provider-compat 兜底仍会防 400）。
   */
  export function _repairOrphanToolHistory(this: any, sessionPath: any) {
    try {
      const { repaired, removed } = repairOrphanToolResultEntriesInFile(sessionPath);
      if (repaired) {
        log.warn(
          `session restore: ${path.basename(sessionPath)} 清理 ${removed} 条孤儿 toolResult `
          + `(父 tool_calls 属于 error/aborted assistant，会被 SDK 丢弃) — see #1285.`
        );
      }
    } catch (err) {
      log.warn(`orphan tool history repair failed for ${path.basename(sessionPath)}: ${err.message}`);
    }
  }

  export function _repairOversizedSessionHistory(this: any, sessionPath: any) {
    try {
      const result = repairOversizedSessionEntriesInFile(sessionPath);
      if (result.repaired) {
        log.warn(
          `session restore: ${path.basename(sessionPath)} repaired oversized JSONL lines `
          + `(projected=${result.projected}, skipped=${result.skipped})`
        );
      }
    } catch (err) {
      log.warn(`oversized session history repair failed for ${path.basename(sessionPath)}: ${err.message}`);
    }
  }

  export function _projectOversizedSessionHistory(this: any, session: any, sessionPath: any) {
    try {
      const manager = session?.sessionManager;
      if (!Array.isArray(manager?.fileEntries)) return;
      const result = repairOversizedSessionEntries(manager.fileEntries);
      if (result.projected === 0) return;
      manager.fileEntries = result.entries;
      manager._buildIndex?.();
      manager._rewriteFile?.();
      log.warn(
        `session turn: ${path.basename(sessionPath || manager.getSessionFile?.() || "session")} `
        + `projected ${result.projected} oversized JSONL entries`
      );
    } catch (err) {
      log.warn(`oversized session projection failed: ${err.message}`);
    }
  }

  export function _repairInlineMediaHistory(this: any, sessionPath: any) {
    try {
      const result = repairSessionInlineMediaEntriesInFile(sessionPath);
      if (result.repaired) {
        log.warn(
          `session restore: ${path.basename(sessionPath)} 清理 ${result.stripped} 个 inline media `
          + `(image=${result.strippedImages}, video=${result.strippedVideos}, audio=${result.strippedAudios})`
        );
      }
    } catch (err) {
      log.warn(`inline media history repair failed for ${path.basename(sessionPath)}: ${err.message}`);
    }
  }

  export async function prompt(this: any, text: any, opts: any) {
    let turnContext = normalizeSessionTurnContext(opts?.context);
    if (!this._session) {
      const currentPath = this.currentSessionPath;
      if (!currentPath) throw new Error(t("error.noActiveSessionPrompt"));
      this._session = await this.ensureSessionLoaded(currentPath);
    }
    this._sessionStarted = true;
    const sp = this._session.sessionManager?.getSessionFile?.();
    if (sp) {
      const entry = this._sessions.get(sp);
      if (entry) entry.lastTouchedAt = Date.now();
    }
    const engine = this._d.getEngine?.();
    ({ text, opts } = await prepareVisionInputForTextOnlyModel({
      targetModel: this._session.model,
      text,
      opts,
      sessionPath: sp,
      getVisionBridge: () => engine?.getVisionBridge?.(),
      visionPolicyTarget: engine,
      warn: (msg) => (engine?.log || console).warn?.(`[session] ${msg}`),
      signal: null,
    } as any));
    ({ text, opts } = await prepareModelImageInputsForPrompt({ text, opts }));
    assertVideoInputSupported(this._session.model, opts?.videos);
    assertAudioInputSupported(this._session.model, opts?.audios);
    const promptOpts = buildPromptMediaOptions(opts);
    const nativeMediaTurn = engine?.beginCurrentTurnNativeMedia?.(sp, opts);
    if (sp) turnContext = this._mergeTurnContexts(turnContext, this.consumeNextTurnContext(sp));
    if (sp && turnContext) this._turnContextBySession.set(sp, turnContext);
    try {
      await this._session.prompt(text, promptOpts);
    } finally {
      if (sp && turnContext) this._turnContextBySession.delete(sp);
      engine?.endCurrentTurnNativeMedia?.(nativeMediaTurn);
      pruneSessionInlineMediaHistory(this._session);
      this._projectOversizedSessionHistory(this._session, sp);
      if (sp) this._scheduleRuntimePressureCheck(sp, "prompt");
    }
    if (sp) {
      const entry = this._sessions.get(sp);
      const agent = entry ? this._d.getAgentById(entry.agentId) : this._d.getAgent();
      agent?._memoryTicker?.notifyTurn(sp);
    }
  }

  export async function abort(this: any) {
    const sessionPath = this.currentSessionPath;
    if (sessionPath) return this.abortSession(sessionPath);
    if (!this._session?.isStreaming) return false;

    try {
      this._session.abort()?.catch?.((err) =>
        log.warn(`abort focus session: abort failed: ${err.message}`),
      );
    } catch (err) {
      log.warn(`abort focus session: abort failed: ${err.message}`);
    }
    this._session = null;
    this._currentSessionPath = null;
    this._sessionStarted = false;
    return true;
  }

  export function steer(this: any, text: any) {
    if (!this._session?.isStreaming) return false;
    const sp = this._session.sessionManager?.getSessionFile?.();
    if (sp) {
      const entry = this._sessions.get(sp);
      if (entry) entry.lastTouchedAt = Date.now();
    }
    this._session.steer(text);
    return true;
  }

  // ── Path 感知 API（Phase 2） ──

  export async function promptSession(this: any, sessionPath: any, text: any, opts: any) {
    let turnContext = normalizeSessionTurnContext(opts?.context);
    this._assertActiveDesktopSessionPath(sessionPath, "promptSession");
    let entry = this._sessions.get(sessionPath);
    if (!entry) {
      await this.ensureSessionLoaded(sessionPath);
      entry = this._sessions.get(sessionPath);
    }
    if (!entry) throw new Error(t("error.sessionNotInCache", { path: sessionPath }));
    if (sessionPath === this.currentSessionPath && this._session !== entry.session) {
      this._session = entry.session;
    }
    entry.lastTouchedAt = Date.now();
    if (entry.sessionVisibility !== "plugin_private" && entry.sessionVisibility !== "private") {
      entry.visibleInSessionList = true;
    }
    if (sessionPath === this.currentSessionPath) this._sessionStarted = true;
    const engine = this._d.getEngine?.();
    const abortController = new AbortController();
    this._prePromptAbortControllers.set(sessionPath, abortController);
    try {
      ({ text, opts } = await prepareVisionInputForTextOnlyModel({
        targetModel: entry.session.model,
        text,
        opts,
        sessionPath,
        getVisionBridge: () => engine?.getVisionBridge?.(),
        visionPolicyTarget: engine,
        warn: (msg) => (engine?.log || console).warn?.(`[session] ${msg}`),
        signal: abortController.signal,
      }));
      ({ text, opts } = await prepareModelImageInputsForPrompt({
        text,
        opts,
        signal: abortController.signal,
      }));
    } finally {
      if (this._prePromptAbortControllers.get(sessionPath) === abortController) {
        this._prePromptAbortControllers.delete(sessionPath);
      }
    }
    assertVideoInputSupported(entry.session.model, opts?.videos);
    assertAudioInputSupported(entry.session.model, opts?.audios);
    const promptOpts = buildPromptMediaOptions(opts);
    const nativeMediaTurn = engine?.beginCurrentTurnNativeMedia?.(sessionPath, opts);
    turnContext = this._mergeTurnContexts(turnContext, this.consumeNextTurnContext(sessionPath));
    if (turnContext) this._turnContextBySession.set(sessionPath, turnContext);
    try {
      await entry.session.prompt(text, promptOpts);
    } finally {
      if (turnContext) this._turnContextBySession.delete(sessionPath);
      engine?.endCurrentTurnNativeMedia?.(nativeMediaTurn);
      pruneSessionInlineMediaHistory(entry.session);
      this._projectOversizedSessionHistory(entry.session, sessionPath);
      this._scheduleRuntimePressureCheck(sessionPath, "prompt_session");
    }
    const agent = this._d.getAgentById(entry.agentId) || this._d.getAgent();
    agent?._memoryTicker?.notifyTurn(sessionPath);
  }

  export function steerSession(this: any, sessionPath: any, text: any) {
    const entry = this._sessions.get(sessionPath);
    if (!entry?.session.isStreaming) return false;
    entry.lastTouchedAt = Date.now();
    entry.session.steer(text);
    return true;
  }

  export async function deliverCustomMessage(this: any, sessionPath: any, message: any, options: any = {}) {
    if (!sessionPath) throw new Error("deliverCustomMessage: sessionPath is required");
    this._assertActiveDesktopSessionPath(sessionPath, "deliverCustomMessage");
    let entry = this._sessions.get(sessionPath);
    if (!entry) {
      await this.ensureSessionLoaded(sessionPath);
      entry = this._sessions.get(sessionPath);
    }
    if (!entry?.session) {
      throw new Error(`deliverCustomMessage: session not loaded for ${sessionPath}`);
    }
    if (typeof entry.session.sendCustomMessage !== "function") {
      throw new Error("deliverCustomMessage: session does not support custom messages");
    }

    entry.lastTouchedAt = Date.now();
    if (entry.session.isStreaming) {
      await entry.session.sendCustomMessage(message, { deliverAs: "followUp" });
      return { ok: true, mode: "followUp" };
    }

    const triggerTurn = options?.triggerTurn !== false;
    await entry.session.sendCustomMessage(message, { triggerTurn });
    return { ok: true, mode: triggerTurn ? "triggerTurn" : "notifyOnly" };
  }

  export function recordCustomEntry(this: any, sessionPath: any, customType: any, data: any) {
    if (!sessionPath) throw new Error("recordCustomEntry: sessionPath is required");
    if (!customType) throw new Error("recordCustomEntry: customType is required");
    this._assertActiveDesktopSessionPath(sessionPath, "recordCustomEntry");

    const liveManager = this._sessions.get(sessionPath)?.session?.sessionManager;
    if (typeof liveManager?.appendCustomEntry === "function") {
      liveManager.appendCustomEntry(customType, data);
      return { ok: true, mode: "live" };
    }

    const manager = SessionManager.open(sessionPath, path.dirname(sessionPath));
    manager.appendCustomEntry(customType, data);
    return { ok: true, mode: "file" };
  }

  export function _cleanupAbortedSessionSidecars(this: any, sessionPath: any, reason: any) {
    if (!sessionPath) return;
    const shortPath = path.basename(sessionPath);
    const taskRegistry = this._d.getTaskRegistry?.() || this._d.taskRegistry || this._d.getEngine?.()?.taskRegistry;
    const subagentRuns = this._d.getSubagentRunStore?.() || this._d.subagentRuns || this._d.getEngine?.()?.subagentRuns;
    const subagentThreads = this._d.getSubagentThreadStore?.() || this._d.subagentThreads || this._d.getEngine?.()?.subagentThreads;
    const deferredResults = this._d.getDeferredResultStore?.() || this._d.deferredResults || this._d.getEngine?.()?.deferredResults;
    const confirmStore = this._d.getConfirmStore?.() || this._d.confirmStore || this._d.getEngine?.()?.confirmStore;

    try {
      taskRegistry?.abortByParentSession?.(sessionPath, reason);
    } catch (err) {
      log.warn(`abort cleanup ${shortPath}: task cleanup failed: ${err.message}`);
    }
    try {
      subagentRuns?.abortByParentSession?.(sessionPath, reason);
    } catch (err) {
      log.warn(`abort cleanup ${shortPath}: subagent run cleanup failed: ${err.message}`);
    }
    try {
      subagentThreads?.removeBySession?.(sessionPath);
    } catch (err) {
      log.warn(`abort cleanup ${shortPath}: subagent thread cleanup failed: ${err.message}`);
    }
    try {
      deferredResults?.suppressBySession?.(sessionPath, reason);
    } catch (err) {
      log.warn(`abort cleanup ${shortPath}: deferred cleanup failed: ${err.message}`);
    }
    try {
      confirmStore?.abortBySession?.(sessionPath);
    } catch (err) {
      log.warn(`abort cleanup ${shortPath}: confirm cleanup failed: ${err.message}`);
    }
    try {
      this._d.closeTerminalsForSession?.(sessionPath);
    } catch (err) {
      log.warn(`abort cleanup ${shortPath}: terminal cleanup failed: ${err.message}`);
    }
    try {
      const closeBrowser = BrowserManager.instance().closeBrowserForSession(sessionPath);
      Promise.resolve(closeBrowser).catch((err) =>
        log.warn(`abort cleanup ${shortPath}: browser cleanup failed: ${err.message}`),
      );
    } catch (err) {
      log.warn(`abort cleanup ${shortPath}: browser cleanup failed: ${err.message}`);
    }
  }

  export async function abortSession(this: any, sessionPath: any) {
    const pending = this._prePromptAbortControllers.get(sessionPath);
    if (pending) {
      pending.abort();
      this._prePromptAbortControllers.delete(sessionPath);
      this._cleanupAbortedSessionSidecars(sessionPath, "abort");
      return true;
    }
    const entry = this._sessions.get(sessionPath);
    if (!entry?.session.isStreaming) return false;
    this._cleanupAbortedSessionSidecars(sessionPath, "abort");
    return this._forceReleaseStreamingSession(entry, sessionPath, "abort");
  }
