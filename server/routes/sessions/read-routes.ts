/** Route registrations extracted from ../sessions.ts. */
import { Hono } from "hono";
import { safeJson } from "../../hono-helpers.ts";
import { t } from "../../../lib/i18n.ts";
import { isValidSessionPath, isActiveDesktopSessionPath } from "../../../core/message-utils.ts";
import { createRequestContext } from "../../http/boundary.ts";
import { searchSessions } from "../../../lib/search/session-search.ts";
import { SessionSearchTokenizerUnavailableError } from "../../../lib/search/session-search-tokenizer.ts";
import { log, SESSION_SEARCH_QUERY_MAX_LENGTH, rcPlatformFromSessionKey, pathExists, authorizeSessionRoute, type SessionRouteContext } from "./context.ts";

export function registerSessionReadRoutes(route: Hono, ctx: SessionRouteContext) {
  const { engine, getSessionSummaryRecord, serializeSessionSummaryRecord, isDeletedAgentSessionPath, rejectDeletedAgentSession, sessionFolderScopeResponse, validateAuthorizedFolder, normalizeAuthorizedFolderPath } = ctx;


  // 列出所有 agent 的历史 session
  route.get("/sessions", async (c) => {
    try {
      const requestContext = createRequestContext(c, engine);
      const auth = authorizeSessionRoute(requestContext, "sessions.read", {
        kind: "studio",
        studioId: requestContext.studioId,
      });
      if (!auth.allowed) return c.json({ error: "insufficient_scope", reason: auth.reason }, 403);
      const runtimeStudioId = requestContext.runtimeContext?.studioId || null;
      const principalStudioId = requestContext.authPrincipal?.studioId || null;
      // Same-Studio projection v0: paired clients may see the legacy session store
      // only when their authenticated Studio is the server's current Studio.
      if (runtimeStudioId && principalStudioId && runtimeStudioId !== principalStudioId) {
        return c.json({
          error: "studio_scope_mismatch",
          detail: "authenticated Studio does not match this server Studio",
        }, 403);
      }
      const sessions = await engine.listSessions();
      const attachments = engine.rcState?.listAttachments?.() || [];
      const rcAttachmentByPath = new Map(attachments.map((attachment) => [
        attachment.desktopSessionPath,
        {
          sessionKey: attachment.sessionKey,
          platform: rcPlatformFromSessionKey(attachment.sessionKey),
        },
      ]));
      return c.json(sessions.map(s => {
        const summaryRecord = getSessionSummaryRecord(s.path, s.agentId || null);
        return ({
          path: s.path,
          title: s.title || null,
          firstMessage: (s.firstMessage || "").slice(0, 100),
          modified: s.modified?.toISOString() || null,
          // 磁盘修订点（stat 签名）。web/mobile 端用它对比已缓存会话内容，
          // 决定是否补拉 /rc 接管等离线窗口写入的消息（issue #1610）。
          revision: typeof s.revision === "string" ? s.revision : null,
          messageCount: s.messageCount || 0,
          cwd: s.cwd || null,
          agentId: s.agentId || null,
          agentName: s.agentName || null,
          projectId: s.projectId || null,
          modelId: s.modelId || null,
          modelProvider: s.modelProvider || null,
          workspaceMountId: s.workspaceMountId || null,
          workspaceLabel: s.workspaceLabel || null,
          permissionMode: s.permissionMode || (typeof engine.getSessionPermissionMode === "function"
            ? engine.getSessionPermissionMode(s.path)
            : engine.permissionMode || null),
          pinnedAt: s.pinnedAt || null,
          agentDeleted: s.agentDeleted === true,
          readOnlyReason: s.readOnlyReason || (s.agentDeleted === true ? "agent_deleted" : null),
          continuationAvailable: s.continuationAvailable === true,
          deletedAt: s.deletedAt || null,
          hasSummary: !!summaryRecord,
          rcAttachment: rcAttachmentByPath.get(s.path)
            ? {
              ...(rcAttachmentByPath.get(s.path) as any),
              title: s.title || null,
            }
            : null,
        });
      }));
    } catch (err) {
      return c.json({ error: err.message }, err.status || 500);
    }
  });

  route.get("/sessions/search", async (c) => {
    try {
      const requestContext = createRequestContext(c, engine);
      const auth = authorizeSessionRoute(requestContext, "sessions.read", {
        kind: "studio",
        studioId: requestContext.studioId,
      });
      if (!auth.allowed) return c.json({ error: "insufficient_scope", reason: auth.reason }, 403);
      const runtimeStudioId = requestContext.runtimeContext?.studioId || null;
      const principalStudioId = requestContext.authPrincipal?.studioId || null;
      if (runtimeStudioId && principalStudioId && runtimeStudioId !== principalStudioId) {
        return c.json({
          error: "studio_scope_mismatch",
          detail: "authenticated Studio does not match this server Studio",
        }, 403);
      }

      const query = c.req.query("q") || "";
      const phase = c.req.query("phase") === "content" ? "content" : "title";
      const limit = c.req.query("limit") ? Number(c.req.query("limit")) : undefined;
      const trimmedQuery = query.trim();
      if (!trimmedQuery) return c.json({ query, phase, results: [] });
      if ([...trimmedQuery].length > SESSION_SEARCH_QUERY_MAX_LENGTH) {
        return c.json({
          error: "query_too_long",
          maxLength: SESSION_SEARCH_QUERY_MAX_LENGTH,
        }, 400);
      }

      const sessions = await engine.listSessions();
      const results = searchSessions(sessions, trimmedQuery, { phase, limit }).map((s) => ({
        path: s.path,
        title: s.title || null,
        firstMessage: (s.firstMessage || "").slice(0, 100),
        modified: s.modified?.toISOString?.() || s.modified || null,
        messageCount: s.messageCount || 0,
        cwd: s.cwd || null,
        agentId: s.agentId || null,
        agentName: s.agentName || null,
        projectId: s.projectId || null,
        modelId: s.modelId || null,
        modelProvider: s.modelProvider || null,
        workspaceMountId: s.workspaceMountId || null,
        workspaceLabel: s.workspaceLabel || null,
        pinnedAt: s.pinnedAt || null,
        agentDeleted: s.agentDeleted === true,
        readOnlyReason: s.readOnlyReason || (s.agentDeleted === true ? "agent_deleted" : null),
        continuationAvailable: s.continuationAvailable === true,
        deletedAt: s.deletedAt || null,
        matchKind: s.matchKind,
        snippet: s.snippet || "",
        score: s.score,
      }));
      return c.json({ query, phase, results });
    } catch (err) {
      if (err instanceof SessionSearchTokenizerUnavailableError) {
        log.error(`session search tokenizer unavailable: ${err.cause || err}`);
        return c.json({ error: err.message }, 503);
      }
      return c.json({ error: err.message }, 500);
    }
  });

  // 获取单个 session 的滚动摘要。列表只暴露 hasSummary，正文按需读取。
  route.get("/sessions/summary", async (c) => {
    try {
      const requestContext = createRequestContext(c, engine);
      const sessionPath = c.req.query("path") || null;
      if (!sessionPath) {
        return c.json({ error: t("error.missingParam", { param: "path" }) }, 400);
      }
      if (!isValidSessionPath(sessionPath, engine.agentsDir)) {
        return c.json({ error: "Invalid session path" }, 403);
      }
      const auth = authorizeSessionRoute(requestContext, "sessions.read", {
        kind: "session",
        studioId: requestContext.studioId,
        sessionPath,
      });
      if (!auth.allowed) return c.json({ error: "insufficient_scope", reason: auth.reason }, 403);

      const record = getSessionSummaryRecord(sessionPath);
      return c.json(serializeSessionSummaryRecord(record));
    } catch (err) {
      return c.json({ error: err.message }, err.status || 500);
    }
  });

  // 置顶 / 取消置顶 session
  route.post("/sessions/pin", async (c) => {
    try {
      const requestContext = createRequestContext(c, engine);
      const body = await safeJson(c);
      const { path: sessionPath, pinned } = body;
      if (!sessionPath) {
        return c.json({ error: t("error.missingParam", { param: "path" }) }, 400);
      }
      if (typeof pinned !== "boolean") {
        return c.json({ error: t("error.missingParam", { param: "pinned" }) }, 400);
      }
      if (!isValidSessionPath(sessionPath, engine.agentsDir)) {
        return c.json({ error: "Invalid session path" }, 403);
      }
      if (isDeletedAgentSessionPath(sessionPath)) {
        return rejectDeletedAgentSession(c);
      }
      const auth = authorizeSessionRoute(requestContext, "sessions.write", {
        kind: "session",
        studioId: requestContext.studioId,
        sessionPath,
      });
      if (!auth.allowed) return c.json({ error: "insufficient_scope", reason: auth.reason }, 403);
      const pinnedAt = await engine.setSessionPinned(sessionPath, pinned);
      return c.json({ ok: true, pinnedAt });
    } catch (err) {
      return c.json({ error: err.message, code: err.code || undefined }, err.status || 500);
    }
  });

  route.get("/sessions/authorized-folders", async (c) => {
    try {
      const requestContext = createRequestContext(c, engine);
      const sessionPath = c.req.query("path") || engine.currentSessionPath || null;
      if (!sessionPath) {
        return c.json({ error: t("error.missingParam", { param: "path" }) }, 400);
      }
      const auth = authorizeSessionRoute(requestContext, "sessions.read", {
        kind: "session",
        studioId: requestContext.studioId,
        sessionPath,
      });
      if (!auth.allowed) return c.json({ error: "insufficient_scope", reason: auth.reason }, 403);
      if (!isActiveDesktopSessionPath(sessionPath, engine.agentsDir)) {
        return c.json({ error: "Invalid session path" }, 403);
      }
      if (isDeletedAgentSessionPath(sessionPath)) {
        return rejectDeletedAgentSession(c);
      }
      if (!(await pathExists(sessionPath))) {
        return c.json({ error: "session not found" }, 404);
      }
      return c.json(sessionFolderScopeResponse(engine.getSessionFolderScope?.(sessionPath)));
    } catch (err) {
      return c.json({ error: err.message, code: err.code || undefined }, err.status || 500);
    }
  });

  route.patch("/sessions/authorized-folders", async (c) => {
    try {
      const requestContext = createRequestContext(c, engine);
      const body = await safeJson(c);
      const sessionPath = body?.path || body?.sessionPath || null;
      if (!sessionPath) {
        return c.json({ error: t("error.missingParam", { param: "path" }) }, 400);
      }
      const auth = authorizeSessionRoute(requestContext, "sessions.write", {
        kind: "session",
        studioId: requestContext.studioId,
        sessionPath,
      });
      if (!auth.allowed) return c.json({ error: "insufficient_scope", reason: auth.reason }, 403);
      if (!isActiveDesktopSessionPath(sessionPath, engine.agentsDir)) {
        return c.json({ error: "Invalid session path" }, 403);
      }
      if (isDeletedAgentSessionPath(sessionPath)) {
        return rejectDeletedAgentSession(c);
      }
      if (!(await pathExists(sessionPath))) {
        return c.json({ error: "session not found" }, 404);
      }

      const action = typeof body?.action === "string" ? body.action.trim() : "set";
      let scope;
      if (action === "add") {
        const folder = await validateAuthorizedFolder(body?.folder);
        scope = await engine.addSessionAuthorizedFolder?.(sessionPath, folder);
      } else if (action === "remove") {
        const folder = normalizeAuthorizedFolderPath(body?.folder);
        scope = await engine.removeSessionAuthorizedFolder?.(sessionPath, folder);
      } else if (action === "set") {
        const folders = Array.isArray(body?.folders) ? body.folders : [];
        const normalizedFolders = [];
        for (const folder of folders) {
          normalizedFolders.push(await validateAuthorizedFolder(folder));
        }
        scope = await engine.setSessionAuthorizedFolders?.(sessionPath, normalizedFolders);
      } else {
        return c.json({ error: "Invalid action" }, 400);
      }
      return c.json(sessionFolderScopeResponse(scope || engine.getSessionFolderScope?.(sessionPath)));
    } catch (err) {
      const message = err.message || String(err);
      if (/folder (is required|does not exist|must be a directory)/.test(message)) {
        return c.json({ error: message }, 400);
      }
      return c.json({ error: message }, 500);
    }
  });
}
