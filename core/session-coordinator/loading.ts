/** loading operations for SessionCoordinator. */
/** loading operations for SessionCoordinator. */
import fs from "fs";
import { SessionManager } from "../../lib/pi-sdk/index.ts";
import { isActiveSessionPath } from ".././message-utils.ts";
// ── Session 查询 ──

  export function getSessionByPath(this: any, sessionPath: any) {
    return this._sessions.get(sessionPath)?.session ?? null;
  }

  export function getSessionContextUsage(this: any, sessionPath: any) {
    if (!sessionPath) return null;
    const live = this._sessions.get(sessionPath)?.session?.getContextUsage?.();
    if (live) return live;
    return this._hibernatedSessionMeta.get(sessionPath)?.contextUsage || null;
  }

  export function _assertActiveDesktopSessionPath(this: any, sessionPath: any, operation: any) {
    if (!isActiveSessionPath(sessionPath, this._d.agentsDir)) {
      throw new Error(`${operation}: path must be an active desktop session under agents/{id}/sessions/*.jsonl; got ${sessionPath}`);
    }
  }

  export function _isDeletedAgentSessionPath(this: any, sessionPath: any) {
    const agentId = this._d.agentIdFromSessionPath?.(sessionPath);
    return !!agentId && this._d.isAgentDeleted?.(agentId) === true;
  }

  export function isRunnableSessionPath(this: any, sessionPath: any) {
    if (!isActiveSessionPath(sessionPath, this._d.agentsDir)) return false;
    if (this._isDeletedAgentSessionPath(sessionPath)) return false;
    if (this._sessions.has(sessionPath) || this._hibernatedSessionMeta.has(sessionPath)) return true;
    try {
      return fs.existsSync(sessionPath);
    } catch {
      return false;
    }
  }

  /**
   * #1624：返回当前应展示的"工具能力有更新"提示数据；无漂移或已被 dismiss
   * （dismissed fingerprint === 当前 live fingerprint）时返回 null。
   * 数据在 restore 完成时算好挂在 sessionEntry 上，这里只做读取与 dismiss 过滤。
   */
  export function getSessionCapabilityDriftNotice(this: any, sessionPath: any) {
    const entry = this._sessions.get(sessionPath);
    const drift = entry?.capabilityDrift;
    if (!drift?.hasDrift) return null;
    if (entry.capabilityDriftDismissedFingerprint === drift.fingerprint) return null;
    return {
      ...drift,
      addedToolNames: [...drift.addedToolNames],
      removedToolNames: [...drift.removedToolNames],
      invalidToolNames: [...drift.invalidToolNames],
    };
  }

  /**
   * #1624：记录"用户关闭了当前 fingerprint 的提示"。持久化在 session-meta
   * （跟 session 走，跨重启生效）；指纹再次变化时才重新提示。
   */
  export async function dismissSessionCapabilityDrift(this: any, sessionPath: any, fingerprint: any) {
    this._assertActiveDesktopSessionPath(sessionPath, "dismissSessionCapabilityDrift");
    if (typeof fingerprint !== "string" || !fingerprint) {
      throw new Error("dismissSessionCapabilityDrift: fingerprint required");
    }
    const entry = this._sessions.get(sessionPath);
    if (entry) entry.capabilityDriftDismissedFingerprint = fingerprint;
    await this.writeSessionMeta(sessionPath, { capabilityDriftDismissedFingerprint: fingerprint });
    return { ok: true };
  }

  export async function reloadSessionRuntime(this: any, sessionPath: any, { refreshCapabilitySnapshots = false }: any = {}) {
    this._assertActiveDesktopSessionPath(sessionPath, "reloadSessionRuntime");
    if (this._isDeletedAgentSessionPath(sessionPath)) {
      throw new Error("reloadSessionRuntime: session belongs to a deleted agent");
    }
    const targetAgentId = this._d.agentIdFromSessionPath(sessionPath);
    if (!targetAgentId) {
      throw new Error(`reloadSessionRuntime: cannot resolve agentId for ${sessionPath}`);
    }
    const agent = this._d.getAgentById(targetAgentId);
    if (!agent) {
      throw new Error(`reloadSessionRuntime: agent "${targetAgentId}" not found`);
    }

    const oldEntry = this._sessions.get(sessionPath);
    if (oldEntry) {
      if (oldEntry.session?.isStreaming || oldEntry.session?.isCompacting || oldEntry._switching) {
        throw new Error("reloadSessionRuntime: session is busy");
      }
      await this._teardownSessionEntry(oldEntry, sessionPath, "reload");
      this._sessions.delete(sessionPath);
    }
    this._hibernatedSessionMeta.delete(sessionPath);

    const memoryEnabled = typeof oldEntry?.memoryEnabled === "boolean"
      ? oldEntry.memoryEnabled
      : this.getSessionMemoryEnabled(sessionPath);

    this._emitSessionHealthWarning(sessionPath);
    // #1285: 在 open 前修复坏会话的孤儿 toolResult（必须早于 SessionManager.open）
    this._repairOrphanToolHistory(sessionPath);
    this._repairInlineMediaHistory(sessionPath);
    const sessionMgr = SessionManager.open(sessionPath, agent.sessionDir);
    const cwd = sessionMgr.getCwd?.() || undefined;
    const result = await this.createSession(sessionMgr, cwd, memoryEnabled, null, {
      restore: true,
      agent,
      agentId: targetAgentId,
      preserveAgentMemoryState: true,
      refreshCapabilitySnapshots,
    });
    return result.session;
  }

  /**
   * 确保 sessionPath 已加载进 _sessions cache，但**不改 this._session（UI 焦点）**。
   *
   * 供 /rc 接管态使用：bridge 端操作桌面 session 时，该 session 可能未被
   * UI 打开过（不在 cache 里）。switchSession 会切焦点 + flush 旧 session，
   * 副作用太重。此方法走 createSession 的 cold-load 路径后回滚 this._session 指针，
   * 保证 UI 焦点和内存态不受影响。
   *
   * 幂等：已缓存则直接返回，刷新 lastTouchedAt。
   *
   * @param {string} sessionPath
   * @returns {Promise<object>} AgentSession 实例
   */
  export async function ensureSessionLoaded(this: any, sessionPath: any) {
    this._assertActiveDesktopSessionPath(sessionPath, "ensureSessionLoaded");
    if (this._isDeletedAgentSessionPath(sessionPath)) {
      throw new Error("ensureSessionLoaded: session belongs to a deleted agent");
    }
    const existing = this._sessions.get(sessionPath);
    if (existing) {
      existing.lastTouchedAt = Date.now();
      return existing.session;
    }

    const targetAgentId = this._d.agentIdFromSessionPath(sessionPath);
    if (!targetAgentId) {
      throw new Error(`ensureSessionLoaded: cannot resolve agentId for ${sessionPath}`);
    }
    const agent = this._d.getAgentById(targetAgentId);
    if (!agent) {
      throw new Error(`ensureSessionLoaded: agent "${targetAgentId}" not found`);
    }

    // memoryEnabled 从 session-owned state 恢复（跟 switchSession 同一份数据源）
    const memoryEnabled = this.getSessionMemoryEnabled(sessionPath);

    // 保存焦点：createSession 副作用会设 this._session / _sessionStarted，
    // /rc 这类纯 attach 路径结束后必须完整回滚，避免污染桌面 UI 的当前会话态。
    const prevFocus = this._session;
    const prevCurrentSessionPath = this._currentSessionPath;
    const prevSessionStarted = this._sessionStarted;
    try {
      // #521: attach 路径同样要做健康度评估，否则 bridge / RC 自动恢复时也会反复失败
      this._emitSessionHealthWarning(sessionPath);
      this._repairOversizedSessionHistory(sessionPath);
      // #1285: 在 open 前修复坏会话的孤儿 toolResult（必须早于 SessionManager.open）
      this._repairOrphanToolHistory(sessionPath);
      this._repairInlineMediaHistory(sessionPath);
      const sessionMgr = SessionManager.open(sessionPath, agent.sessionDir);
      const cwd = sessionMgr.getCwd?.() || undefined;
      await this.createSession(sessionMgr, cwd, memoryEnabled, null, {
        restore: true,
        agent,
        agentId: targetAgentId,
        preserveAgentMemoryState: true,
      });
    } finally {
      this._session = prevFocus;
      this._currentSessionPath = prevCurrentSessionPath;
      this._sessionStarted = prevSessionStarted;
    }

    const entry = this._sessions.get(sessionPath);
    if (!entry) throw new Error(`ensureSessionLoaded: session not in cache after createSession`);
    if (entry.agentId !== targetAgentId) {
      throw new Error(`ensureSessionLoaded: restored agentId mismatch (${entry.agentId} !== ${targetAgentId})`);
    }
    return entry.session;
  }

  export function isSessionStreaming(this: any, sessionPath: any) {
    return this._prePromptAbortControllers.has(sessionPath)
      || !!this.getSessionByPath(sessionPath)?.isStreaming;
  }

  export function isSessionSwitching(this: any, sessionPath: any) {
    return !!this._sessions.get(sessionPath)?._switching;
  }
