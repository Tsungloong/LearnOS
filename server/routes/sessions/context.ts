/** Shared state and pure helpers for the session route modules. */
import fs from "fs/promises";
import path from "path";
import { BrowserManager } from "../../../lib/browser/browser-manager.ts";
import { sessionIdFromFilename } from "../../../lib/session-jsonl.ts";
import { DEFERRED_RESULT_MESSAGE_TYPE, DEFERRED_RESULT_RECORD_TYPE, parseDeferredResultNotification, parseDeferredResultRecord } from "../../../lib/deferred-result-notification.ts";
import { materializeExecutorIdentity, readSubagentSessionMetaSync } from "../../../lib/subagent-executor-metadata.ts";
import { loadLatestAssistantSummaryFromSessionFile } from "../../../core/message-utils.ts";
import { sessionFileRevision } from "../../../core/session-list-projection-cache.ts";
import { SessionManager } from "../../../lib/pi-sdk/index.ts";
import { serializeSessionFile } from "../../../lib/session-files/session-file-response.ts";
import { browserScreenshotPath } from "../../../lib/session-files/browser-screenshot-file.ts";
import { createModuleLogger } from "../../../lib/debug-log.ts";
import { MountAwareFileError, MountAwareFileService } from "../../../core/mount-aware-file-service.ts";
export const log = createModuleLogger("sessions");
export const lifecycleLog = createModuleLogger("sessions/lifecycle");
export const switchLog = createModuleLogger("sessions/switch");
export const SESSION_SEARCH_QUERY_MAX_LENGTH = 512;

export function rcPlatformFromSessionKey(sessionKey) {
  const match = /^([a-z]+)_/i.exec(sessionKey || "");
  return match ? match[1] : "bridge";
}

export async function pathExists(filePath) {
  try {
    await fs.access(filePath);
    return true;
  } catch {
    return false;
  }
}

export function completeTodoItems(todos) {
  return (Array.isArray(todos) ? todos : []).map((todo) => ({
    ...todo,
    status: "completed",
  }));
}

export function getWritableSessionManager(engine, sessionPath) {
  const liveSession = engine.getSessionByPath?.(sessionPath);
  if (liveSession?.sessionManager) return liveSession.sessionManager;
  return SessionManager.open(sessionPath, path.dirname(sessionPath));
}

export function authorizeSessionRoute(requestContext, capability, target) {
  if (requestContext.authPrincipal?.kind === "unknown") return { allowed: true, reason: "legacy_test_context" };
  if (typeof requestContext.authorize !== "function") return { allowed: false, reason: "missing_policy" };
  return requestContext.authorize(capability, target);
}

export function resolveSessionWorkspaceSelection(engine, requestContext, body) {
  const mountId = typeof body?.workspaceMountId === "string" && body.workspaceMountId.trim()
    ? body.workspaceMountId.trim()
    : null;
  if (!mountId) {
    return {
      cwd: typeof body?.cwd === "string" && body.cwd.trim() ? body.cwd : null,
      mount: null,
    };
  }
  if (typeof body?.cwd === "string" && body.cwd.trim()) {
    throw routeError("cwd and workspaceMountId cannot be combined", "ambiguous_workspace", 400);
  }
  try {
    const files = new MountAwareFileService({
      hanakoHome: engine.hanakoHome,
      defaultRoot: engine.defaultDeskCwd || engine.homeCwd || engine.deskCwd,
      studioId: requestContext?.studioId || engine.getRuntimeContext?.()?.studioId || null,
    });
    const root = files.resolveRoot(mountId);
    return {
      cwd: files.resolveDirectory(mountId, ""),
      mount: {
        mountId: root.mountId || root.id || mountId,
        label: root.label || null,
      },
    };
  } catch (err) {
    if (err instanceof MountAwareFileError) {
      throw routeError(err.message, err.code, err.status);
    }
    throw err;
  }
}

export function sessionWorkspaceMountFields(engine, sessionPath, fallback = null) {
  const mount = engine.getSessionWorkspaceMount?.(sessionPath) || fallback || null;
  if (!mount?.mountId) return {};
  return {
    workspaceMountId: mount.mountId,
    workspaceLabel: mount.label || null,
  };
}

export function routeError(message, code, status) {
  const err: any = new Error(message);
  err.code = code;
  err.status = status;
  return err;
}

export function classifySessionCreationError(err) {
  const message = err?.message || String(err);
  if (err?.status && Number.isInteger(err.status)) {
    return { status: err.status, body: { error: message, code: err.code || "session_create_failed" } };
  }
  if (
    /no available model/i.test(message)
    || /no available models/i.test(message)
    || /没有可用的模型/.test(message)
    || /沒有可用的模型/.test(message)
    || /利用可能なモデルがありません/.test(message)
    || /사용 가능한 모델이 없/.test(message)
  ) {
    return { status: 409, body: { error: message, code: "no_available_model" } };
  }
  return { status: 500, body: { error: message } };
}

export const TODO_COMPLETE_MESSAGE =
  "[Hana Todo] The user marked the current todo list as completed and removed it from the session UI. Treat every item in that list as completed. Create a new todo list only if new work needs tracking.";

export function stripInlineThinkText(text) {
  return String(text || "").replace(/<think(?:ing)?>([\s\S]*?)<\/think(?:ing)?>\n*/g, "");
}

export function hasInlineImageContent(content) {
  if (!Array.isArray(content)) return false;
  return content.some(block => block?.type === "image" && (block.data || block.source?.data));
}

export function hasTextBlockContent(content, { stripThink = false } = {}) {
  if (typeof content === "string") {
    const text = stripThink ? stripInlineThinkText(content) : content;
    return text.length > 0;
  }
  if (!Array.isArray(content)) return false;
  return content.some(block => block?.type === "text" && block.text);
}

export function hasToolUseContent(content) {
  if (!Array.isArray(content)) return false;
  return content.some(block => (block?.type === "tool_use" || block?.type === "toolCall") && !!block.name);
}

export function isDisplayableHistoryMessage(message) {
  if (!message || typeof message !== "object") return false;
  if (message.role === "user") {
    return hasTextBlockContent(message.content) || hasInlineImageContent(message.content);
  }
  if (message.role === "assistant") {
    return hasTextBlockContent(message.content, { stripThink: true }) || hasToolUseContent(message.content);
  }
  return false;
}

export function resolveHistoryPageBounds(sourceMessages, { beforeId, limit, forceAll }) {
  let total = 0;
  for (const message of sourceMessages) {
    if (isDisplayableHistoryMessage(message)) total += 1;
  }
  if (forceAll) return { total, startIdx: 0, endIdx: total, hasMore: false };
  const endIdx = (beforeId != null && beforeId > 0)
    ? Math.min(beforeId, total)
    : total;
  const startIdx = Math.max(0, endIdx - limit);
  return { total, startIdx, endIdx, hasMore: startIdx > 0 };
}

/**
 * 读取会话文件的磁盘修订点（stat 签名，与 /api/sessions 列表投影同源同格式）。
 * stat 失败（请求竞态中文件被归档/删除）返回 null —— 显式的「修订点未知」，
 * 前端对 null 的策略是下次触发时重新校验，不会把差异静默吞掉。
 */
export async function readSessionFileRevision(sessionPath) {
  if (!sessionPath) return null;
  try {
    return sessionFileRevision(await fs.stat(sessionPath));
  } catch {
    return null;
  }
}

export function patchSessionFileLifecycleBlocks(blocks, engine, sessionPath) {
  if (!sessionPath) return;
  for (const block of blocks || []) {
    if (!block) continue;
    if (!["file", "artifact", "skill", "screenshot"].includes(block.type)) continue;
    let file = null;
    if (block.fileId && typeof engine?.getSessionFile === "function") {
      file = engine.getSessionFile(block.fileId, { sessionPath });
    }
    if (!file && block.filePath && typeof engine?.getSessionFileByPath === "function") {
      file = engine.getSessionFileByPath(block.filePath, { sessionPath });
    }
    if (!file && block.type === "screenshot" && block.base64 && engine?.hanakoHome && typeof engine?.getSessionFileByPath === "function") {
      try {
        const filePath = browserScreenshotPath(engine.hanakoHome, sessionPath, {
          base64: block.base64,
          mimeType: block.mimeType,
        });
        file = engine.getSessionFileByPath(filePath, { sessionPath });
        if (file) block.type = "file";
      } catch {}
    }
    if (!file) continue;
    const patch = sessionFileLifecycleFields(file, engine);
    Object.assign(block, patch);
    if (block.type === "skill" && block.installedFile) {
      block.installedFile = { ...block.installedFile, ...patch };
    }
  }
}

export function listSessionRegistryFiles(engine, sessionPath) {
  if (!sessionPath || typeof engine?.listSessionFiles !== "function") return [];
  return engine.listSessionFiles(sessionPath)
    .map(file => {
      if (typeof engine.serializeSessionFile === "function") return engine.serializeSessionFile(file);
      return serializeSessionFile(file, { runtimeContext: engine?.runtimeContext || null });
    })
    .filter(Boolean);
}

export function isMediaGenerationDeferredResult(result) {
  return result?.type === "image-generation" || result?.type === "video-generation";
}

export function parseHistoryDeferredResult(message) {
  if (message?.customType === DEFERRED_RESULT_RECORD_TYPE) {
    return parseDeferredResultRecord(message.data);
  }
  if (message?.customType === DEFERRED_RESULT_MESSAGE_TYPE) {
    return parseDeferredResultNotification(message.content);
  }
  return null;
}

export function isTerminalDeferredTask(task) {
  return task?.status === "resolved" || task?.status === "failed" || task?.status === "aborted";
}

export function sessionFileLifecycleFields(file, engine) {
  const serialized = typeof engine?.serializeSessionFile === "function"
    ? engine.serializeSessionFile(file)
    : file;
  const source = serialized || file;
  const fileId = source.fileId || source.id || file.fileId || file.id || null;
  return {
    ...(fileId ? { fileId } : {}),
    ...(source.filePath ? { filePath: source.filePath } : {}),
    ...(source.label || source.displayName ? { label: source.label || source.displayName } : {}),
    ...(source.ext !== undefined ? { ext: source.ext } : {}),
    ...(source.mime ? { mime: source.mime } : {}),
    ...(source.kind ? { kind: source.kind } : {}),
    ...(source.storageKind ? { storageKind: source.storageKind } : {}),
    ...(source.presentation ? { presentation: source.presentation } : {}),
    ...(source.listed !== undefined ? { listed: source.listed !== false } : {}),
    ...(source.status ? { status: source.status } : {}),
    ...(source.missingAt !== undefined ? { missingAt: source.missingAt } : {}),
    ...(source.mtimeMs !== undefined ? { mtimeMs: source.mtimeMs } : {}),
    ...(source.size !== undefined ? { size: source.size } : {}),
    ...(source.version ? { version: source.version } : {}),
    ...(source.resource ? { resource: source.resource } : {}),
  };
}

export function createSessionRouteContext(engine, hub = null) {


  // session-meta.json sidecar 按 session 目录共享；同一个 request 里遍历几十个 block
  // 时不必每个 block 都重复 readFileSync + JSON.parse。调用端构造一次 Map 当 cache。
  function createSubagentMetaCache() {
    const map = new Map();
    return (sessionPath) => {
      if (!sessionPath) return null;
      if (map.has(sessionPath)) return map.get(sessionPath);
      const meta = readSubagentSessionMetaSync(sessionPath);
      map.set(sessionPath, meta);
      return meta;
    };
  }

  function applySubagentIdentity(block, task, readSessionMeta) {
    const sessionPath = block.streamKey || task?.meta?.sessionPath || null;
    const sessionMeta = readSessionMeta(sessionPath);
    const resolved =
      materializeExecutorIdentity(sessionMeta, engine.getAgent?.bind(engine))
      || materializeExecutorIdentity(task?.meta, engine.getAgent?.bind(engine))
      || materializeExecutorIdentity(block, engine.getAgent?.bind(engine));

    if (resolved) {
      block.agentId = resolved.agentId;
      block.agentName = resolved.agentName;
      return;
    }

    const inferredAgentId = sessionPath
      ? engine.agentIdFromSessionPath?.(sessionPath) || null
      : null;
    if (!inferredAgentId) return;

    const inferredAgent = engine.getAgent?.(inferredAgentId) || null;
    block.agentId = inferredAgentId;
    block.agentName = inferredAgent?.agentName || "Unknown agent";
  }

  function patchBlockExecutorMetadata(block, task, readSessionMeta) {
    const sessionPath = block.streamKey || task?.meta?.sessionPath || null;
    const sessionMeta = readSessionMeta(sessionPath);
    const sources = [sessionMeta, task?.meta, block];

    for (const source of sources) {
      if (!source) continue;
      if (source.executorAgentId && !block.executorAgentId) {
        block.executorAgentId = source.executorAgentId;
      }
      if (source.executorAgentNameSnapshot && !block.executorAgentNameSnapshot) {
        block.executorAgentNameSnapshot = source.executorAgentNameSnapshot;
      }
      if (source.executorMetaVersion && !block.executorMetaVersion) {
        block.executorMetaVersion = source.executorMetaVersion;
      }
    }
  }

  function patchBlockRequestedMetadata(block, task = null) {
    const sources = [task?.meta, block];

    for (const source of sources) {
      if (!source) continue;
      if (source.requestedAgentId && !block.requestedAgentId) {
        block.requestedAgentId = source.requestedAgentId;
      }
      if (source.requestedAgentNameSnapshot && !block.requestedAgentName) {
        block.requestedAgentName = source.requestedAgentNameSnapshot;
      }
    }
  }

  function taskFromSubagentRun(run) {
    if (!run) return null;
    return {
      status: run.status,
      result: run.summary || null,
      reason: run.reason || run.summary || null,
      meta: {
        sessionPath: run.childSessionPath || null,
        requestedAgentId: run.requestedAgentId || null,
        requestedAgentNameSnapshot: run.requestedAgentNameSnapshot || null,
        executorAgentId: run.executorAgentId || null,
        executorAgentNameSnapshot: run.executorAgentNameSnapshot || null,
        executorMetaVersion: run.executorMetaVersion || null,
      },
    };
  }

  function mergeSubagentTaskMetadata(primary, fallback) {
    if (!primary) return fallback || null;
    if (!fallback) return primary;
    const primaryMeta = {};
    for (const [key, value] of Object.entries(primary.meta || {})) {
      if (value != null) primaryMeta[key] = value;
    }
    return {
      status: primary.status || fallback.status,
      result: primary.result ?? fallback.result,
      reason: primary.reason ?? fallback.reason,
      meta: {
        ...(fallback.meta || {}),
        ...primaryMeta,
      },
    };
  }

  function createSubagentSummaryCache() {
    const map = new Map();
    return async (sessionPath) => {
      if (!sessionPath) return null;
      if (!map.has(sessionPath)) {
        map.set(sessionPath, loadLatestAssistantSummaryFromSessionFile(sessionPath));
      }
      return await map.get(sessionPath);
    };
  }

  function getSessionSummaryRecord(sessionPath, agentIdHint = null) {
    if (!sessionPath) return null;
    const agentId = agentIdHint || engine.agentIdFromSessionPath?.(sessionPath) || null;
    if (!agentId) return null;
    const agent = engine.getAgent?.(agentId) || null;
    const summaryManager = agent?.summaryManager || null;
    if (!summaryManager || typeof summaryManager.getSummary !== "function") return null;

    const sessionId = sessionIdFromFilename(path.basename(sessionPath));
    const record = summaryManager.getSummary(sessionId);
    return record?.summary?.trim() ? record : null;
  }

  function serializeSessionSummaryRecord(record) {
    return {
      hasSummary: !!record,
      summary: record?.summary || null,
      createdAt: record?.created_at || null,
      updatedAt: record?.updated_at || null,
    };
  }

  function invalidateRcTarget(sessionPath) {
    const rcState = engine.rcState;
    if (!rcState?.invalidateDesktopSession) return;

    const { detachedAttachments } = rcState.invalidateDesktopSession(sessionPath);
    for (const attachment of detachedAttachments) {
      try {
        engine.emitEvent?.({
          type: "bridge_rc_detached",
          sessionKey: attachment.sessionKey,
          sessionPath: attachment.desktopSessionPath,
        }, attachment.desktopSessionPath);
      } catch {}
    }
  }

  function archivedPathForActiveSession(sessionPath) {
    return path.join(path.dirname(sessionPath), "archived", path.basename(sessionPath));
  }

  function activePathForArchivedSession(sessionPath) {
    return path.join(path.dirname(path.dirname(sessionPath)), path.basename(sessionPath));
  }

  function uniqueLifecyclePaths(paths) {
    return [...new Set((paths || []).filter((p) => typeof p === "string" && p.trim()))];
  }

  async function cleanupSessionLifecycle(sessionPaths, reason) {
    const bm = BrowserManager.instance();
    for (const sessionPath of uniqueLifecyclePaths(sessionPaths)) {
      try {
        engine.taskRegistry?.abortByParentSession?.(sessionPath, reason);
      } catch (err) {
        lifecycleLog.warn(`task cleanup failed for ${sessionPath}: ${err.message}`);
      }
      try {
        engine.subagentRuns?.abortByParentSession?.(sessionPath, reason);
      } catch (err) {
        lifecycleLog.warn(`subagent run cleanup failed for ${sessionPath}: ${err.message}`);
      }
      try {
        engine.subagentThreads?.removeBySession?.(sessionPath);
      } catch (err) {
        lifecycleLog.warn(`subagent thread cleanup failed for ${sessionPath}: ${err.message}`);
      }
      try {
        // 右侧 workflow 卡活动随对话退场（内存 + 持久化背书一并清，按 sessionPath 归属）。
        engine.activityHub?.clearBySession?.(sessionPath);
      } catch (err) {
        lifecycleLog.warn(`activity hub cleanup failed for ${sessionPath}: ${err.message}`);
      }
      try {
        engine.deferredResults?.suppressBySession?.(sessionPath, reason);
      } catch (err) {
        lifecycleLog.warn(`deferred cleanup failed for ${sessionPath}: ${err.message}`);
      }
      try {
        engine.confirmStore?.abortBySession?.(sessionPath);
      } catch (err) {
        lifecycleLog.warn(`confirm cleanup failed for ${sessionPath}: ${err.message}`);
      }
      try {
        if (typeof engine.discardSessionRuntime === "function") {
          await engine.discardSessionRuntime(sessionPath, reason);
        } else {
          await engine.abortSessionByPath?.(sessionPath);
        }
      } catch (err) {
        lifecycleLog.warn(`session runtime cleanup failed for ${sessionPath}: ${err.message}`);
      }
      try {
        await bm.closeBrowserForSession(sessionPath);
      } catch (err) {
        lifecycleLog.warn(`browser cleanup failed for ${sessionPath}: ${err.message}`);
      }
      try {
        engine.terminalSessions?.closeForSession?.(sessionPath);
      } catch (err) {
        lifecycleLog.warn(`terminal cleanup failed for ${sessionPath}: ${err.message}`);
      }
      invalidateRcTarget(sessionPath);
    }
  }

  function isDeletedAgentSessionPath(sessionPath) {
    if (!sessionPath) return false;
    const agentId = engine.agentIdFromSessionPath?.(sessionPath) || null;
    return !!agentId && engine.isAgentDeleted?.(agentId) === true;
  }

  function rejectDeletedAgentSession(c) {
    return c.json({ error: "agent_deleted", reason: "agent_deleted" }, 409);
  }

  function sessionFolderScopeResponse(scope) {
    return {
      ok: true,
      sessionPath: scope?.sessionPath || null,
      cwd: scope?.cwd || null,
      workspaceFolders: Array.isArray(scope?.workspaceFolders) ? scope.workspaceFolders : [],
      authorizedFolders: Array.isArray(scope?.authorizedFolders) ? scope.authorizedFolders : [],
      sandboxFolders: Array.isArray(scope?.sandboxFolders) ? scope.sandboxFolders : [],
    };
  }

  async function validateAuthorizedFolder(rawFolder) {
    if (typeof rawFolder !== "string" || !rawFolder.trim()) {
      throw new Error("folder is required");
    }
    const folder = path.resolve(rawFolder.trim());
    let stat;
    try {
      stat = await fs.stat(folder);
    } catch {
      throw new Error("folder does not exist");
    }
    if (!stat.isDirectory()) {
      throw new Error("folder must be a directory");
    }
    return folder;
  }

  function normalizeAuthorizedFolderPath(rawFolder) {
    if (typeof rawFolder !== "string" || !rawFolder.trim()) {
      throw new Error("folder is required");
    }
    return path.resolve(rawFolder.trim());
  }

  return { engine, hub, createSubagentMetaCache, applySubagentIdentity, patchBlockExecutorMetadata, patchBlockRequestedMetadata, taskFromSubagentRun, mergeSubagentTaskMetadata, createSubagentSummaryCache, getSessionSummaryRecord, serializeSessionSummaryRecord, invalidateRcTarget, archivedPathForActiveSession, activePathForArchivedSession, uniqueLifecyclePaths, cleanupSessionLifecycle, isDeletedAgentSessionPath, rejectDeletedAgentSession, sessionFolderScopeResponse, validateAuthorizedFolder, normalizeAuthorizedFolderPath };
}

export type SessionRouteContext = ReturnType<typeof createSessionRouteContext>;
