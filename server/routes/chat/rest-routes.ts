/** Chat registration extracted from ../chat.ts. */
/** Chat registration extracted from ../chat.ts. */
import { Hono } from "hono";
import type { ChatRouteContext } from "./context.ts";

export function registerChatRestRoutes(restRoute: Hono, ctx: ChatRouteContext) {
  const { engine } = ctx;



  // ── 后台任务终止 ──

  restRoute.post("/task/:taskId/abort", async (c) => {
    const taskId = c.req.param("taskId");
    const registry = engine.taskRegistry;
    if (!registry) return c.json({ error: "registry unavailable" }, 500);
    const result = registry.abort(taskId);
    if (result === "not_found") return c.json({ error: "task not found" }, 404);
    if (result === "no_handler") return c.json({ error: "task type does not support abort" }, 400);
    return c.json({ ok: true, status: result });
  });
}
