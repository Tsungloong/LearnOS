/** Route registrations extracted from ../sessions.ts. */
import { Hono } from "hono";
import { safeJson } from "../../hono-helpers.ts";
import { t } from "../../../lib/i18n.ts";
import { BrowserManager } from "../../../lib/browser/browser-manager.ts";
import { isActiveDesktopSessionPath } from "../../../core/message-utils.ts";
import { mergeWorkspaceHistory } from "../../../shared/workspace-history.ts";
import { normalizeSessionThinkingLevel } from "../../../core/session-thinking-level.ts";
import { createRequestContext } from "../../http/boundary.ts";
import { log, pathExists, authorizeSessionRoute, resolveSessionWorkspaceSelection, sessionWorkspaceMountFields, classifySessionCreationError, type SessionRouteContext } from "./context.ts";

export function registerSessionCreationRoutes(route: Hono, ctx: SessionRouteContext) {
  const { engine, hub, isDeletedAgentSessionPath } = ctx;


  // 新建 session（可选指定工作目录和 agentId）
  route.post("/sessions/new", async (c) => {
    try {
      const requestContext = createRequestContext(c, engine);
      const auth = authorizeSessionRoute(requestContext, "sessions.write", {
        kind: "studio",
        studioId: requestContext.studioId,
      });
      if (!auth.allowed) return c.json({ error: "insufficient_scope", reason: auth.reason }, 403);
      const body = await safeJson(c);
      const { memoryEnabled, agentId, currentSessionPath: oldSessionPath, thinkingLevel } = body;
      const workspaceSelection = resolveSessionWorkspaceSelection(engine, requestContext, body);
      const cwd = workspaceSelection.cwd;
      const workspaceFolders = Array.isArray(body.workspaceFolders)
        ? body.workspaceFolders.filter(p => typeof p === "string" && p.trim())
        : [];
      const projectId = Object.prototype.hasOwnProperty.call(body, "projectId")
        ? (
            typeof engine.normalizeSessionProjectAssignmentId === "function"
              ? engine.normalizeSessionProjectAssignmentId(body.projectId)
              : (typeof body.projectId === "string" && body.projectId.trim() ? body.projectId.trim() : null)
          )
        : null;
      const memFlag = memoryEnabled !== false; // 默认 true
      log.log(`新建 session ${JSON.stringify({
        hasCwd: !!cwd,
        memoryEnabled: memFlag,
        customAgent: !!agentId,
      })}`);

      // 新建前挂起浏览器（保存当前 session 的浏览器状态）
      const bm = BrowserManager.instance();
      if (oldSessionPath && bm.isRunning(oldSessionPath)) {
        await bm.suspendForSession(oldSessionPath);
      }

      const createOptions: {
        workspaceFolders: any;
        visibleInSessionList: boolean;
        thinkingLevel?: any;
        workspaceMountId?: string;
        workspaceLabel?: string | null;
      } = { workspaceFolders, visibleInSessionList: true };
      if (thinkingLevel !== undefined && thinkingLevel !== null) {
        createOptions.thinkingLevel = thinkingLevel;
      }
      if (workspaceSelection.mount?.mountId) {
        createOptions.workspaceMountId = workspaceSelection.mount.mountId;
        createOptions.workspaceLabel = workspaceSelection.mount.label || null;
      }
      let newSessionPath, newAgentId;
      if (agentId && agentId !== (body.currentAgentId || engine.currentAgentId)) {
        ({ sessionPath: newSessionPath, agentId: newAgentId } = await engine.createSessionForAgent(
          agentId,
          cwd || undefined,
          memFlag,
          undefined,
          createOptions,
        ));
      } else {
        ({ sessionPath: newSessionPath, agentId: newAgentId } = await engine.createSession(
          null,
          cwd || undefined,
          memFlag,
          undefined,
          createOptions,
        ));
      }
      engine.persistSessionMeta();
      if (projectId && typeof engine.setSessionProjectAssignment === "function") {
        await engine.setSessionProjectAssignment({ sessionPath: newSessionPath, projectId });
      }

      // 记住工作目录 + 更新历史
      if (cwd) {
        const history = mergeWorkspaceHistory(engine.config.cwd_history, [cwd]);
        await engine.updateConfig({ last_cwd: cwd, cwd_history: history });
      }

      log.log("session 创建完成");
      const response = {
        ok: true,
        path: newSessionPath,
        cwd: engine.cwd,
        workspaceFolders: engine.getSessionWorkspaceFolders?.(newSessionPath) || [],
        authorizedFolders: engine.getSessionAuthorizedFolders?.(newSessionPath) || [],
        agentId: newAgentId,
        agentName: engine.getAgent(newAgentId)?.agentName || engine.agentName,
        projectId,
        planMode: engine.planMode,
        permissionMode: engine.permissionMode,
        accessMode: engine.accessMode,
        thinkingLevel: normalizeSessionThinkingLevel(engine.getSessionThinkingLevel?.(newSessionPath) || engine.getThinkingLevel?.()),
        memoryModelUnavailableReason: engine.memoryModelUnavailableReason || null,
        ...sessionWorkspaceMountFields(engine, newSessionPath, workspaceSelection.mount),
      };
      hub?.eventBus?.emit?.({
        type: "session_created",
        session: response,
      }, newSessionPath);
      return c.json(response);
    } catch (err) {
      const classified = classifySessionCreationError(err);
      return c.json(classified.body, classified.status);
    }
  });

  route.post("/sessions/new-detached", async (c) => {
    try {
      const requestContext = createRequestContext(c, engine);
      const auth = authorizeSessionRoute(requestContext, "sessions.write", {
        kind: "studio",
        studioId: requestContext.studioId,
      });
      if (!auth.allowed) return c.json({ error: "insufficient_scope", reason: auth.reason }, 403);
      if (typeof engine.createDetachedSession !== "function") {
        return c.json({ error: "detached session creation unavailable" }, 500);
      }

      const body = await safeJson(c);
      const { memoryEnabled, agentId, permissionMode, thinkingLevel } = body;
      const workspaceSelection = resolveSessionWorkspaceSelection(engine, requestContext, body);
      const cwd = workspaceSelection.cwd;
      const workspaceFolders = Array.isArray(body.workspaceFolders)
        ? body.workspaceFolders.filter(p => typeof p === "string" && p.trim())
        : [];
      const memFlag = memoryEnabled !== false;

      const detachedOptions: {
        cwd: any;
        memoryEnabled: boolean;
        agentId: string | null;
        workspaceFolders: any;
        visibleInSessionList: boolean;
        permissionMode: any;
        thinkingLevel?: any;
        workspaceMountId?: string;
        workspaceLabel?: string | null;
      } = {
        cwd: cwd || undefined,
        memoryEnabled: memFlag,
        agentId: typeof agentId === "string" && agentId.trim() ? agentId.trim() : null,
        workspaceFolders,
        visibleInSessionList: true,
        permissionMode: permissionMode || null,
      };
      if (thinkingLevel !== undefined && thinkingLevel !== null) {
        detachedOptions.thinkingLevel = thinkingLevel;
      }
      if (workspaceSelection.mount?.mountId) {
        detachedOptions.workspaceMountId = workspaceSelection.mount.mountId;
        detachedOptions.workspaceLabel = workspaceSelection.mount.label || null;
      }

      const result = await engine.createDetachedSession(detachedOptions);
      const newSessionPath = result.sessionPath;
      const newAgentId = result.agentId;
      engine.persistSessionMeta?.();

      const resolvedPermissionMode = engine.getSessionPermissionMode?.(newSessionPath)
        || permissionMode
        || engine.permissionMode
        || "ask";
      const response = {
        ok: true,
        path: newSessionPath,
        cwd: result.session?.sessionManager?.getCwd?.() || cwd || engine.cwd || null,
        workspaceFolders: engine.getSessionWorkspaceFolders?.(newSessionPath) || workspaceFolders,
        authorizedFolders: engine.getSessionAuthorizedFolders?.(newSessionPath) || [],
        agentId: newAgentId,
        agentName: engine.getAgent?.(newAgentId)?.agentName || newAgentId || engine.agentName,
        currentSessionPath: engine.currentSessionPath || null,
        planMode: resolvedPermissionMode === "read_only",
        permissionMode: resolvedPermissionMode,
        accessMode: resolvedPermissionMode === "read_only" ? "read_only" : "operate",
        thinkingLevel: normalizeSessionThinkingLevel(engine.getSessionThinkingLevel?.(newSessionPath) || engine.getThinkingLevel?.()),
        memoryModelUnavailableReason: engine.memoryModelUnavailableReason || null,
        ...sessionWorkspaceMountFields(engine, newSessionPath, workspaceSelection.mount),
      };
      hub?.eventBus?.emit?.({
        type: "session_created",
        session: response,
      }, newSessionPath);
      return c.json(response);
    } catch (err) {
      return c.json({ error: err.message }, 500);
    }
  });

  route.post("/sessions/continue-deleted-agent", async (c) => {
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
      if (!isDeletedAgentSessionPath(sessionPath)) {
        return c.json({ error: "agent_not_deleted" }, 400);
      }
      if (!(await pathExists(sessionPath))) {
        return c.json({ error: t("error.sessionNotFound") }, 404);
      }

      const result = await engine.continueDeletedAgentSession(sessionPath);
      const newSessionPath = result.sessionPath;
      const newAgentId = result.agentId;
      const response = {
        ok: true,
        path: newSessionPath,
        cwd: result.cwd || engine.cwd || null,
        workspaceFolders: result.workspaceFolders || engine.getSessionWorkspaceFolders?.(newSessionPath) || [],
        authorizedFolders: result.authorizedFolders || engine.getSessionAuthorizedFolders?.(newSessionPath) || [],
        agentId: newAgentId,
        agentName: result.agentName || engine.getAgent?.(newAgentId)?.agentName || newAgentId,
        projectId: null,
        planMode: engine.planMode,
        permissionMode: engine.permissionMode,
        accessMode: engine.accessMode,
        thinkingLevel: normalizeSessionThinkingLevel(engine.getSessionThinkingLevel?.(newSessionPath) || engine.getThinkingLevel?.()),
        memoryModelUnavailableReason: engine.memoryModelUnavailableReason || null,
        compacted: result.compacted === true,
      };
      hub?.eventBus?.emit?.({
        type: "session_created",
        session: response,
      }, newSessionPath);
      return c.json(response);
    } catch (err) {
      return c.json({ error: err.message }, 500);
    }
  });
}
