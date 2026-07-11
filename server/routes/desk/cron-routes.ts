/** cron-routes extracted from ../desk.ts. */
import { Hono } from "hono";
import { safeJson } from "../../hono-helpers.ts";
import { deskRouteError, getStudioCronStore, normalizeRouteExecutionContext, normalizeRouteCreatedBy, normalizeRouteExecutor, validateRouteExecutor } from "./shared.ts";
import type { DeskRouteContext } from "./context.ts";

export function registerDeskCronRoutes(route: Hono, ctx: DeskRouteContext) {
  const { engine } = ctx;


  // ════════════════════════════
  //  Cron 任务
  // ════════════════════════════

  /** 列出 cron 任务 */
  route.get("/desk/cron", async (c) => {
    const store = getStudioCronStore(engine);
    if (!store) return c.json({ jobs: [] });
    return c.json({ jobs: store.listJobs() });
  });

  /** 操作 cron 任务 */
  route.post("/desk/cron", async (c) => {
    const store = getStudioCronStore(engine);
    if (!store) return deskRouteError(c, "cron_store_unavailable", "Desk not initialized", 503);

    const body = await safeJson(c);
    const { action, ...params } = body;

    switch (action) {
      case "add": {
        const type = params.scheduleType || params.type;
        const executor = normalizeRouteExecutor(params.executor);
        const executorError = validateRouteExecutor(executor);
        if (executorError) return c.json({ error: executorError }, 400);
        const enabled = params.enabled !== false;
        const requiresPrompt = enabled && (!executor || executor.kind === "agent_session");
        if (!type || !params.schedule || (requiresPrompt && !params.prompt)) {
          return c.json({ error: "scheduleType, schedule, prompt required" }, 400);
        }
        const VALID_TYPES = new Set(["at", "every", "cron"]);
        if (!VALID_TYPES.has(type)) {
          return c.json({ error: `Invalid scheduleType: ${type}. Must be at/every/cron.` }, 400);
        }
        if (type === "every") {
          const minutes = parseInt(params.schedule, 10);
          if (isNaN(minutes) || minutes <= 0) {
            return c.json({ error: "every schedule must be a positive number (minutes)" }, 400);
          }
          params.schedule = minutes * 60_000;
        }
        const actorAgentId = typeof params.actorAgentId === "string" && params.actorAgentId.trim()
          ? params.actorAgentId.trim()
          : null;
        const executionContext = normalizeRouteExecutionContext(params.executionContext, actorAgentId);
        if (!actorAgentId || !executionContext) {
          return c.json({ error: "actorAgentId and executionContext required" }, 400);
        }
        if (typeof engine.getAgent === "function" && !engine.getAgent(actorAgentId)) {
          return c.json({ error: `agent not found: ${actorAgentId}` }, 404);
        }
        const job = store.addJob({
          type,
          schedule: params.schedule,
          prompt: typeof params.prompt === "string" ? params.prompt : "",
          label: params.label,
          model: params.model,
          actorAgentId,
          executionContext,
          executor,
          createdBy: normalizeRouteCreatedBy(params.createdBy),
          enabled,
        });
        return c.json({ ok: true, job, jobs: store.listJobs() });
      }

      case "remove": {
        if (!params.id) return c.json({ error: "id required" });
        const ok = store.removeJob(params.id);
        if (!ok) return c.json({ error: "not found" });
        return c.json({ ok: true, jobs: store.listJobs() });
      }

      case "toggle": {
        if (!params.id) return c.json({ error: "id required" });
        let job;
        try {
          job = store.toggleJob(params.id);
        } catch (err) {
          const message = err instanceof Error ? err.message : String(err);
          return c.json({ error: message }, 400);
        }
        if (!job) return c.json({ error: "not found" });
        return c.json({ ok: true, job, jobs: store.listJobs() });
      }

      case "update": {
        if (!params.id) return c.json({ error: "id required" });
        const { id, ...fields } = params;
        const existingJob = store.getJob(id);
        if (!existingJob) return c.json({ error: "not found" });
        if (Object.prototype.hasOwnProperty.call(fields, "executor")) {
          fields.executor = normalizeRouteExecutor(fields.executor);
          const executorError = validateRouteExecutor(fields.executor);
          if (executorError) return c.json({ error: executorError }, 400);
        }
        if (Object.prototype.hasOwnProperty.call(fields, "actorAgentId")) {
          fields.actorAgentId = typeof fields.actorAgentId === "string" && fields.actorAgentId.trim()
            ? fields.actorAgentId.trim()
            : null;
          if (!fields.actorAgentId) return c.json({ error: "actorAgentId required" }, 400);
          if (typeof engine.getAgent === "function" && !engine.getAgent(fields.actorAgentId)) {
            return c.json({ error: `agent not found: ${fields.actorAgentId}` }, 404);
          }
        }
        if (Object.prototype.hasOwnProperty.call(fields, "executionContext")) {
          const actorAgentId = typeof fields.actorAgentId === "string" && fields.actorAgentId.trim()
            ? fields.actorAgentId.trim()
            : existingJob.actorAgentId;
          fields.executionContext = normalizeRouteExecutionContext(fields.executionContext, actorAgentId);
          if (!fields.executionContext) return c.json({ error: "executionContext required" }, 400);
        }
        const VALID_TYPES = new Set(["at", "every", "cron"]);
        if (fields.type !== undefined && !VALID_TYPES.has(fields.type)) {
          return c.json({ error: `Invalid scheduleType: ${fields.type}. Must be at/every/cron.` }, 400);
        }
        if (fields.type !== undefined && fields.type !== existingJob.type && fields.schedule === undefined) {
          return c.json({ error: "schedule required when changing scheduleType" }, 400);
        }
        const nextType = fields.type || existingJob.type;
        if (fields.schedule !== undefined && nextType === "every") {
          if (typeof fields.schedule === "number") {
            if (!Number.isFinite(fields.schedule) || fields.schedule <= 0) {
              return c.json({ error: "every schedule must be a positive number" }, 400);
            }
            fields.schedule = fields.schedule < 60_000 ? fields.schedule * 60_000 : fields.schedule;
          } else {
            const minutes = parseInt(fields.schedule, 10);
            if (isNaN(minutes) || minutes <= 0) {
              return c.json({ error: "every schedule must be a positive number (minutes)" }, 400);
            }
            fields.schedule = minutes * 60_000;
          }
        }
        let job;
        try {
          job = store.updateJob(id, fields);
        } catch (err) {
          const message = err instanceof Error ? err.message : String(err);
          return c.json({ error: message }, 400);
        }
        return c.json({ ok: true, job, jobs: store.listJobs() });
      }

      default:
        return deskRouteError(c, "unknown_cron_action", `unknown action: ${action}`, 400);
    }
  });
}
