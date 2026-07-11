/** Route registrations extracted from ../sessions.ts. */
import fs from "fs/promises";
import path from "path";
import { Hono } from "hono";
import { safeJson } from "../../hono-helpers.ts";
import { t } from "../../../lib/i18n.ts";
import { isActiveDesktopSessionPath, isArchivedDesktopSessionPath } from "../../../core/message-utils.ts";
import { deleteSessionFileSidecarSync, moveSessionFileSidecarSync, sessionFileSidecarPath } from "../../../lib/session-files/session-file-registry.ts";
import { pathExists, type SessionRouteContext } from "./context.ts";

export function registerSessionArchiveRoutes(route: Hono, ctx: SessionRouteContext) {
  const { engine, archivedPathForActiveSession, activePathForArchivedSession, cleanupSessionLifecycle, isDeletedAgentSessionPath, rejectDeletedAgentSession } = ctx;


  // 列出所有已归档 session（聚合各 agent 的 archived/ 目录）
  route.get("/sessions/archived", async (c) => {
    try {
      const list = await engine.listArchivedSessions();
      return c.json(list);
    } catch (err) {
      return c.json({ error: err.message }, 500);
    }
  });

  // 归档 session（支持跨 agent）
  route.post("/sessions/archive", async (c) => {
    try {
      const body = await safeJson(c);
      const { path: sessionPath } = body;
      if (!sessionPath) {
        return c.json({ error: t("error.missingParam", { param: "path" }) }, 400);
      }
      // archive 是 lifecycle transition，只允许 active desktop session。
      if (!isActiveDesktopSessionPath(sessionPath, engine.agentsDir)) {
        return c.json({ error: "Invalid session path" }, 403);
      }
      if (isDeletedAgentSessionPath(sessionPath)) {
        return rejectDeletedAgentSession(c);
      }

      // 确认文件存在
      try {
        await fs.access(sessionPath);
      } catch {
        return c.json({ error: t("error.sessionNotFound") }, 404);
      }

      // 从 session 路径推导归档目录（同 agent 的 sessions/archived/）
      const destPath = archivedPathForActiveSession(sessionPath);
      const archiveDir = path.dirname(destPath);
      if (await pathExists(destPath)) {
        return c.json({ error: "Archived path already exists" }, 409);
      }
      if (await pathExists(sessionFileSidecarPath(destPath))) {
        return c.json({ error: "Stage file sidecar destination already exists" }, 409);
      }
      await cleanupSessionLifecycle([sessionPath, destPath], "parent session archived");

      // 再从 engine 的 session map 中移除。
      await engine.setSessionPinned(sessionPath, false);
      await engine.closeSession(sessionPath);

      await fs.mkdir(archiveDir, { recursive: true });
      await fs.rename(sessionPath, destPath);
      moveSessionFileSidecarSync(sessionPath, destPath);

      // 将 mtime 置为归档瞬间，使 cleanup 按"归档时间"而非"最后活动时间"判断
      const nowSec = Date.now() / 1000;
      await fs.utimes(destPath, nowSec, nowSec);

      return c.json({ ok: true });
    } catch (err) {
      return c.json({ error: err.message }, 500);
    }
  });

  // 恢复归档 session → 移回 sessions/
  route.post("/sessions/restore", async (c) => {
    try {
      const body = await safeJson(c);
      const { path: sessionPath } = body;
      if (!sessionPath) {
        return c.json({ error: t("error.missingParam", { param: "path" }) }, 400);
      }
      if (!isArchivedDesktopSessionPath(sessionPath, engine.agentsDir)) {
        return c.json({ error: "Invalid session path" }, 403);
      }
      // 必须位于 /archived/ 目录下，防止把活跃 session 当归档路径调用
      const archDir = path.dirname(sessionPath);
      if (path.basename(archDir) !== "archived") {
        return c.json({ error: "Not an archived session path" }, 403);
      }
      try {
        await fs.access(sessionPath);
      } catch {
        return c.json({ error: t("error.sessionNotFound") }, 404);
      }

      const activeDir = path.dirname(archDir);
      const destPath = path.join(activeDir, path.basename(sessionPath));

      // 冲突检测：目标位置已存在，不自动改名（违背"禁止非用户预期的 fallback"）
      try {
        await fs.access(destPath);
        return c.json({ error: "Active path already exists" }, 409);
      } catch { /* 目标不存在，可以恢复 */ }
      if (await pathExists(sessionFileSidecarPath(destPath))) {
        return c.json({ error: "Stage file sidecar destination already exists" }, 409);
      }

      await fs.rename(sessionPath, destPath);
      moveSessionFileSidecarSync(sessionPath, destPath);
      return c.json({ ok: true, restoredPath: destPath });
    } catch (err) {
      return c.json({ error: err.message }, 500);
    }
  });

  // 永久删除一条归档 session
  route.post("/sessions/archived/delete", async (c) => {
    try {
      const body = await safeJson(c);
      const { path: sessionPath } = body;
      if (!sessionPath) {
        return c.json({ error: t("error.missingParam", { param: "path" }) }, 400);
      }
      if (!isArchivedDesktopSessionPath(sessionPath, engine.agentsDir)) {
        return c.json({ error: "Invalid session path" }, 403);
      }
      const archDir = path.dirname(sessionPath);
      if (path.basename(archDir) !== "archived") {
        return c.json({ error: "Not an archived session path" }, 403);
      }
      const activeKey = activePathForArchivedSession(sessionPath);
      await cleanupSessionLifecycle([activeKey, sessionPath], "parent session deleted");
      try {
        await fs.unlink(sessionPath);
        deleteSessionFileSidecarSync(sessionPath);
      } catch (err) {
        if (err.code === "ENOENT") {
          return c.json({ error: t("error.sessionNotFound") }, 404);
        }
        throw err;
      }
      // 清理 titles.json 孤儿（key = 对应的活跃路径）
      try { await engine.clearSessionTitle(activeKey); } catch {}
      return c.json({ ok: true });
    } catch (err) {
      return c.json({ error: err.message }, 500);
    }
  });
}
