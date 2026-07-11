/** workspace operations for SessionCoordinator. */
/** workspace operations for SessionCoordinator. */
import fs from "fs";
import fsp from "fs/promises";
import path from "path";
import { SessionManager, estimateTokens } from "../../lib/pi-sdk/index.ts";
import { appendCompactionResultToSession, createCachePreservingCompactionResult } from ".././session-compactor.ts";
import { normalizeSessionPermissionMode } from ".././session-permission-mode.ts";
import { normalizeSessionFolderScope } from "../../shared/workspace-scope.ts";
import { log, SESSION_META_INDEX_MAX_BYTES, normalizeDeletedAgentTranscriptMessage, readSessionBranchMessages, normalizeSessionExperimentFlags, normalizeSessionWorkspaceMount } from "./helpers.ts";
export function _refreshAgentAppearanceSummaryAfterCreate(this: any, agent: any, targetModel: any) {
    if (!agent || typeof agent.refreshAppearanceSummary !== "function") return;
    setTimeout(() => {
      void Promise.resolve()
        .then(() => agent.refreshAppearanceSummary({ targetModel, rebuildSystemPrompt: true }))
        .catch((err) => {
          log.warn(`agent appearance summary refresh failed: ${err?.message || err}`);
        });
    }, 0);
  }

  export async function createDetachedSession(this: any, {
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
  }: any = {}) {
    const prevFocus = this._session;
    const prevCurrentSessionPath = this._currentSessionPath;
    const prevSessionStarted = this._sessionStarted;
    const prevPendingPermissionMode = this._pendingPermissionMode;

    if (permissionMode !== null && permissionMode !== undefined) {
      this._pendingPermissionMode = normalizeSessionPermissionMode(permissionMode);
    }

    try {
      return await this.createSession(sessionMgr, cwd, memoryEnabled, model, {
        agent,
        agentId,
        preserveAgentMemoryState,
        workspaceFolders,
        authorizedFolders,
        visibleInSessionList,
        thinkingLevel,
        workspaceMountId,
        workspaceLabel,
        ownerPluginId,
        sessionKind,
        sessionVisibility,
      });
    } finally {
      this._session = prevFocus;
      this._currentSessionPath = prevCurrentSessionPath;
      this._sessionStarted = prevSessionStarted;
      this._pendingPermissionMode = prevPendingPermissionMode;
    }
  }

  export async function continueDeletedAgentSession(this: any, sourceSessionPath: any) {
    this._assertActiveDesktopSessionPath(sourceSessionPath, "continueDeletedAgentSession");
    const sourceAgentId = this._d.agentIdFromSessionPath(sourceSessionPath);
    if (!sourceAgentId) {
      throw new Error(`continueDeletedAgentSession: cannot resolve source agentId for ${sourceSessionPath}`);
    }
    if (!this._d.isAgentDeleted?.(sourceAgentId)) {
      throw new Error(`continueDeletedAgentSession: source agent "${sourceAgentId}" is not deleted`);
    }
    try {
      await fsp.access(sourceSessionPath);
    } catch {
      throw new Error(`continueDeletedAgentSession: source session not found`);
    }

    const primaryAgentId = this._d.getPrefs?.()?.getPrimaryAgent?.() || this._d.getActiveAgentId?.();
    const targetAgent = primaryAgentId ? this._d.getAgentById?.(primaryAgentId) : this._d.getAgent();
    if (!targetAgent) {
      throw new Error(`continueDeletedAgentSession: primary agent "${primaryAgentId || "(missing)"}" not found`);
    }
    if (this._d.isAgentDeleted?.(targetAgent.id)) {
      throw new Error(`continueDeletedAgentSession: primary agent "${targetAgent.id}" has been deleted`);
    }

    const sourceManager = SessionManager.open(sourceSessionPath, path.dirname(sourceSessionPath));
    const sourceCwd = sourceManager.getCwd?.() || null;
    const targetCwd = sourceCwd || this._d.getHomeCwd(targetAgent.id) || process.cwd();
    const sourceMessages = readSessionBranchMessages(sourceSessionPath);
    const transcriptMessages = sourceMessages
      .map(normalizeDeletedAgentTranscriptMessage)
      .filter(Boolean);
    if (transcriptMessages.length === 0) {
      throw new Error("continueDeletedAgentSession: source session has no displayable transcript");
    }

    let createdSessionPath = null;
    try {
      const result = await this.createSession(null, targetCwd, true, null, {
        agent: targetAgent,
        agentId: targetAgent.id,
        visibleInSessionList: true,
      });
      const session = result.session;
      createdSessionPath = result.sessionPath;
      const manager = session.sessionManager;
      for (const message of transcriptMessages) {
        manager.appendMessage(message as any);
      }
      if (session.model?.provider && session.model?.id) {
        manager.appendModelChange(session.model.provider, session.model.id);
      }
      (manager as any)._rewriteFile?.();

      await this.writeSessionMeta(createdSessionPath, {
        continuedFrom: {
          sourceSessionPath,
          sourceAgentId,
          sourceAgentDeleted: true,
          migratedAt: new Date().toISOString(),
        },
      });
      await this._freshCompactDeletedAgentContinuation(session, transcriptMessages, {
        sourceSessionPath,
        sourceAgentId,
      });
      (manager as any)._rewriteFile?.();
      return {
        session,
        sessionPath: createdSessionPath,
        agentId: targetAgent.id,
        agentName: targetAgent.agentName || targetAgent.name || targetAgent.id,
        cwd: manager.getCwd?.() || targetCwd,
        workspaceFolders: this.getSessionWorkspaceFolders(createdSessionPath),
        compacted: true,
      };
    } catch (err) {
      if (createdSessionPath) {
        try { await this.discardSessionRuntime(createdSessionPath, "deleted agent continuation failed"); } catch {}
        try { await fsp.rm(createdSessionPath, { force: true }); } catch {}
      }
      throw err;
    }
  }

  export async function _freshCompactDeletedAgentContinuation(this: any, session: any, transcriptMessages: any[], { sourceSessionPath, sourceAgentId }: any) {
    if (!session?.sessionManager) throw new Error("deleted-agent continuation compaction requires a session manager");
    const model = session.model;
    if (!model) throw new Error("deleted-agent continuation compaction requires a model");
    const settings = session.settingsManager?.getCompactionSettings?.() || this._createSettings(model)?.getCompactionSettings?.();
    const tokensBefore = transcriptMessages.reduce((sum, message) => sum + estimateTokens(message), 0);
    const preparation = {
      messagesToSummarize: transcriptMessages,
      turnPrefixMessages: [],
      previousSummary: null,
      isSplitTurn: false,
      firstKeptEntryId: null,
      tokensBefore,
      settings,
      fileOps: { read: new Set(), written: new Set(), edited: new Set() },
    };
    session?._emit?.({ type: "compaction_start", reason: "deleted_agent_continue" });
    try {
      const result = await createCachePreservingCompactionResult({
        preparation,
        model,
        systemPrompt: session.agent?.state?.systemPrompt ?? session.systemPrompt,
        customInstructions: [
          "This is a fresh continuation summary created from a read-only session whose Agent was deleted.",
          `Source agent id: ${sourceAgentId}.`,
          `Source session path: ${sourceSessionPath}.`,
          "Summarize the old transcript so the new primary Agent can continue without depending on the deleted Agent runtime.",
        ].join(" "),
        thinkingLevel: session.thinkingLevel ?? session.agent?.state?.thinkingLevel,
        streamFn: session.agent?.streamFn,
        streamOptions: {
          sessionId: session.agent?.sessionId,
          onPayload: session.agent?.onPayload,
          onResponse: session.agent?.onResponse,
          transport: session.agent?.transport,
          thinkingBudgets: session.agent?.thinkingBudgets,
          maxRetryDelayMs: session.agent?.maxRetryDelayMs,
        },
        convertToLlm: session.agent?.convertToLlm,
        usageLedger: this._d.getUsageLedger?.(),
        usageContext: {
          source: {
            subsystem: "compaction",
            operation: "deleted_agent_continue",
            surface: "desktop",
            trigger: "user",
          },
          attribution: {
            kind: "session",
            agentId: session.agentId || session.agent?.id || null,
            sessionPath: session.sessionManager?.getSessionFile?.() || null,
          },
        },
      } as any);
      const saved = await appendCompactionResultToSession(session, result, { fromExtension: false });
      session?._emit?.({
        type: "compaction_end",
        reason: "deleted_agent_continue",
        result: saved,
        aborted: false,
        willRetry: false,
      });
      return saved;
    } catch (error) {
      session?._emit?.({
        type: "compaction_end",
        reason: "deleted_agent_continue",
        aborted: false,
        willRetry: false,
        errorMessage: `Compaction failed: ${error.message || error}`,
      });
      throw error;
    }
  }

  export function getSessionWorkspaceFolders(this: any, sessionPath = this.currentSessionPath) {
    if (!sessionPath) return [];
    const entry = this._sessionFolderEntry(sessionPath);
    const folders = Array.isArray(entry?.workspaceFolders)
      ? entry.workspaceFolders
      : this._readSessionMetaEntrySync(sessionPath)?.workspaceFolders;
    return Array.isArray(folders) ? [...folders] : [];
  }

  export function getSessionWorkspaceMount(this: any, sessionPath = this.currentSessionPath) {
    if (!sessionPath) return null;
    const entry = this._sessionFolderEntry(sessionPath);
    const metaEntry = entry ? null : this._readSessionMetaEntrySync(sessionPath);
    return normalizeSessionWorkspaceMount({
      workspaceMountId: entry?.workspaceMountId ?? metaEntry?.workspaceMountId,
      workspaceLabel: entry?.workspaceLabel ?? metaEntry?.workspaceLabel,
    });
  }

  export function getSessionAuthorizedFolders(this: any, sessionPath = this.currentSessionPath) {
    if (!sessionPath) return [];
    const entry = this._sessionFolderEntry(sessionPath);
    const folders = Array.isArray(entry?.authorizedFolders)
      ? entry.authorizedFolders
      : this._readSessionMetaEntrySync(sessionPath)?.authorizedFolders;
    return Array.isArray(folders) ? [...folders] : [];
  }

  export function isDeepSeekRoleplayReasoningPatchEnabled(this: any, sessionPath = this.currentSessionPath) {
    if (!sessionPath) return false;
    const entry = this._sessions.get(sessionPath);
    const flags = entry?.experiments
      || this._readSessionMetaEntrySync(sessionPath)?.experiments;
    return normalizeSessionExperimentFlags(flags).deepseekRoleplayReasoningPatch === true;
  }

  export function getDeepSeekRoleplayReasoningContext(this: any, sessionPath = this.currentSessionPath) {
    if (!sessionPath) return null;
    const entry = this._sessions.get(sessionPath);
    const flags = entry?.experiments
      || this._readSessionMetaEntrySync(sessionPath)?.experiments;
    const normalized = normalizeSessionExperimentFlags(flags);
    return normalized.deepseekRoleplayReasoningPatch === true
      ? normalized.deepseekRoleplayReasoningContext || null
      : null;
  }

  export function getSessionFolderScope(this: any, sessionPath = this.currentSessionPath) {
    const entry = sessionPath ? this._sessionFolderEntry(sessionPath) : null;
    const metaEntry = sessionPath && !entry ? this._readSessionMetaEntrySync(sessionPath) : null;
    const cwd = this._sessionCwdFor(sessionPath, entry) || null;
    const scope = normalizeSessionFolderScope({
      primaryCwd: cwd,
      workspaceFolders: Array.isArray(entry?.workspaceFolders)
        ? entry.workspaceFolders
        : metaEntry?.workspaceFolders,
      authorizedFolders: Array.isArray(entry?.authorizedFolders)
        ? entry.authorizedFolders
        : metaEntry?.authorizedFolders,
    });
    return {
      sessionPath: sessionPath || null,
      cwd: scope.primaryCwd,
      workspaceFolders: scope.workspaceFolders,
      authorizedFolders: scope.authorizedFolders,
      sandboxFolders: scope.sandboxFolders,
    };
  }

  export async function setSessionAuthorizedFolders(this: any, sessionPath: any, folders: any) {
    this._assertActiveDesktopSessionPath(sessionPath, "setSessionAuthorizedFolders");
    if (this._isDeletedAgentSessionPath(sessionPath)) {
      throw new Error("setSessionAuthorizedFolders: session belongs to a deleted agent");
    }
    const current = this.getSessionFolderScope(sessionPath);
    const scope = normalizeSessionFolderScope({
      primaryCwd: current.cwd,
      workspaceFolders: current.workspaceFolders,
      authorizedFolders: folders,
    });
    this._updateSessionFolderRuntimeMeta(sessionPath, {
      cwd: current.cwd,
      workspaceFolders: scope.workspaceFolders,
      authorizedFolders: scope.authorizedFolders,
    });
    await this.writeSessionMeta(sessionPath, {
      workspaceFolders: scope.workspaceFolders,
      authorizedFolders: scope.authorizedFolders,
    });
    this._d.emitEvent?.({
      type: "app_event",
      event: {
        type: "session-authorized-folders-updated",
        payload: {
          sessionPath,
          authorizedFolders: scope.authorizedFolders,
          workspaceFolders: scope.workspaceFolders,
          sandboxFolders: scope.sandboxFolders,
        },
        source: "server",
      },
    }, sessionPath);
    return this.getSessionFolderScope(sessionPath);
  }

  export async function addSessionAuthorizedFolder(this: any, sessionPath: any, folder: any) {
    const current = this.getSessionAuthorizedFolders(sessionPath);
    return this.setSessionAuthorizedFolders(sessionPath, [...current, folder]);
  }

  export async function removeSessionAuthorizedFolder(this: any, sessionPath: any, folder: any) {
    const target = normalizeSessionFolderScope({ authorizedFolders: [folder] }).authorizedFolders[0];
    const current = this.getSessionAuthorizedFolders(sessionPath);
    const next = target
      ? current.filter((item) => item !== target)
      : current;
    return this.setSessionAuthorizedFolders(sessionPath, next);
  }

  export function _sessionFolderEntry(this: any, sessionPath: any) {
    if (!sessionPath) return null;
    return this._sessions.get(sessionPath) || this._hibernatedSessionMeta.get(sessionPath) || null;
  }

  export function _sessionCwdFor(this: any, sessionPath: any, entry: any = null) {
    if (entry?.cwd) return entry.cwd;
    const liveCwd = entry?.session?.sessionManager?.getCwd?.();
    if (liveCwd) return liveCwd;
    if (sessionPath && this._session?.sessionManager?.getSessionFile?.() === sessionPath) {
      return this._session.sessionManager?.getCwd?.() || null;
    }
    if (!sessionPath) return null;
    try {
      return SessionManager.open(sessionPath, path.dirname(sessionPath)).getCwd?.() || null;
    } catch {
      return null;
    }
  }

  export function _readSessionMetaEntrySync(this: any, sessionPath: any) {
    if (!sessionPath) return null;
    try {
      const metaPath = this._sessionMetaPathFor(sessionPath);
      const stat = fs.statSync(metaPath);
      if (stat.size > SESSION_META_INDEX_MAX_BYTES) {
        log.warn(`session-meta is too large to parse safely (${stat.size} bytes): ${metaPath}`);
        return null;
      }
      const meta = JSON.parse(fs.readFileSync(metaPath, "utf-8"));
      const entry = meta[path.basename(sessionPath)];
      return entry && typeof entry === "object" ? entry : null;
    } catch {
      return null;
    }
  }

  export function _readSessionMemoryEnabledFromMeta(this: any, sessionPath: any) {
    const metaEntry = this._readSessionMetaEntrySync(sessionPath);
    return typeof metaEntry?.memoryEnabled === "boolean" ? metaEntry.memoryEnabled : null;
  }

  export function getSessionMemoryEnabled(this: any, sessionPath = this.currentSessionPath) {
    if (!sessionPath) return true;
    const liveEntry = this._sessions.get(sessionPath);
    if (typeof liveEntry?.memoryEnabled === "boolean") return liveEntry.memoryEnabled;
    const hibernatedEntry = this._hibernatedSessionMeta.get(sessionPath);
    if (typeof hibernatedEntry?.memoryEnabled === "boolean") return hibernatedEntry.memoryEnabled;
    const stored = this._readSessionMemoryEnabledFromMeta(sessionPath);
    return typeof stored === "boolean" ? stored : true;
  }

  export async function setSessionMemoryEnabled(this: any, sessionPath: any, enabled: any) {
    if (!sessionPath) {
      return { ok: false, error: "session memory requires sessionPath", memoryEnabled: true };
    }
    this._assertActiveDesktopSessionPath(sessionPath, "setSessionMemoryEnabled");
    if (this._isDeletedAgentSessionPath(sessionPath)) {
      throw new Error("setSessionMemoryEnabled: session belongs to a deleted agent");
    }
    const next = enabled !== false;
    const liveEntry = this._sessions.get(sessionPath);
    if (liveEntry) liveEntry.memoryEnabled = next;
    const hibernatedEntry = this._hibernatedSessionMeta.get(sessionPath);
    if (hibernatedEntry) hibernatedEntry.memoryEnabled = next;
    await this.writeSessionMeta(sessionPath, { memoryEnabled: next });
    this._emitSessionMetadataUpdated(sessionPath, { memoryEnabled: next });
    return { ok: true, memoryEnabled: next };
  }

  export function _updateSessionFolderRuntimeMeta(this: any, sessionPath: any, patch: any) {
    const liveEntry = this._sessions.get(sessionPath);
    if (liveEntry) {
      if (patch.cwd) liveEntry.cwd = patch.cwd;
      liveEntry.workspaceFolders = [...(patch.workspaceFolders || [])];
      liveEntry.authorizedFolders = [...(patch.authorizedFolders || [])];
    }
    const hibernated = this._hibernatedSessionMeta.get(sessionPath);
    if (hibernated) {
      if (patch.cwd) hibernated.cwd = patch.cwd;
      hibernated.workspaceFolders = [...(patch.workspaceFolders || [])];
      hibernated.authorizedFolders = [...(patch.authorizedFolders || [])];
    }
  }
