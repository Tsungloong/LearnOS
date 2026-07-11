/** beautify-routes extracted from ../desk.ts. */
import path from "path";
import { Hono } from "hono";
import { safeJson } from "../../hono-helpers.ts";
import { applyMarkdownCoverFromGeneratedFile } from "../../../plugins/beautify/lib/markdown-cover-service.ts";
import { resolveCoverGalleryPresetImagePath } from "../../../plugins/beautify/lib/cover-gallery-assets.ts";
import { DEFAULT_ACTIVITY_EXECUTION_TIMEOUT_MS, activityTimeoutPatch } from "../../../lib/desk/activity-store.ts";
import type { DeskRouteContext } from "./context.ts";

export function registerDeskBeautifyRoutes(route: Hono, ctx: DeskRouteContext) {
  const { engine, emitActivityUpdate, buildBeautifyCoverPrompt, isBeautifyPluginAvailable, getBeautifyGenerationStatus, validateMarkdownCoverSystemAccess, resolveBeautifyMarkdownTarget, coverImageFromRequest, emitMarkdownCoverUpdated, validateBeautifyGenerationAccess } = ctx;


  route.get("/desk/beautify/status", async (c) => {
    const systemCover = { available: isBeautifyPluginAvailable() };
    const agentGenerate = await getBeautifyGenerationStatus(c.req.query("executorAgentId") || c.req.query("agentId"));
    return c.json({
      systemCover,
      agentGenerate,
      // Compatibility for older renderer code while the desktop bundle updates.
      available: systemCover.available,
      enabled: agentGenerate.enabled,
      agentId: agentGenerate.executorAgentId,
    });
  });

  route.post("/desk/beautify/cover/apply", async (c) => {
    const body = await safeJson(c);
    const targetInfo = resolveBeautifyMarkdownTarget(c, body);
    if (targetInfo.error) return c.json({ error: targetInfo.error }, targetInfo.status as any);

    const access = validateMarkdownCoverSystemAccess();
    if (access.error) return c.json({ error: access.error }, access.status as any);

    const image = coverImageFromRequest(c, body);
    if (image.error) return c.json({ error: image.error }, image.status as any);

    try {
      const result = await (applyMarkdownCoverFromGeneratedFile as any)({
        markdownFilePath: targetInfo.filePath,
        generatedFilePath: image.filePath,
      });
      emitMarkdownCoverUpdated(targetInfo);
      return c.json({
        ok: true,
        ...(targetInfo.target ? { target: targetInfo.target } : {}),
        cover: result.cover,
        beautifyCover: result,
      });
    } catch (err) {
      return c.json({ error: err?.message || String(err) }, 400);
    } finally {
      image.cleanup?.();
    }
  });

  route.post("/desk/beautify/cover/preset/apply", async (c) => {
    const body = await safeJson(c);
    const targetInfo = resolveBeautifyMarkdownTarget(c, body);
    if (targetInfo.error) return c.json({ error: targetInfo.error }, targetInfo.status as any);

    const access = validateMarkdownCoverSystemAccess();
    if (access.error) return c.json({ error: access.error }, access.status as any);

    const presetId = typeof body?.presetId === "string" ? body.presetId : "";
    let imageFilePath;
    try {
      imageFilePath = resolveCoverGalleryPresetImagePath(presetId);
    } catch (err) {
      return c.json({ error: err?.message || String(err) }, 400);
    }

    try {
      const result = await (applyMarkdownCoverFromGeneratedFile as any)({
        markdownFilePath: targetInfo.filePath,
        generatedFilePath: imageFilePath,
      });
      emitMarkdownCoverUpdated(targetInfo);
      return c.json({
        ok: true,
        ...(targetInfo.target ? { target: targetInfo.target } : {}),
        cover: result.cover,
        beautifyCover: result,
      });
    } catch (err) {
      return c.json({ error: err?.message || String(err) }, 400);
    }
  });

  route.post("/desk/beautify/cover", async (c) => {
    const body = await safeJson(c);
    const targetInfo = resolveBeautifyMarkdownTarget(c, body);
    if (targetInfo.error) return c.json({ error: targetInfo.error }, targetInfo.status as any);
    const filePath = targetInfo.filePath;

    const access = await validateBeautifyGenerationAccess(body);
    if (access.error) {
      return c.json({
        error: access.error,
        reason: access.reason,
        settingsTarget: access.settingsTarget,
      }, access.status as any);
    }
    const { agent, agentId } = access;

    const activityId = `beautify-${Date.now()}-${Math.random().toString(36).slice(2, 8)}`;
    const activityDir = path.join(engine.agentsDir, agentId, "activity");
    const store = engine.getActivityStore(agentId);
    const activity = store.add({
      id: activityId,
      type: "beautify",
      label: "Markdown cover",
      status: "running",
      agentId,
      agentName: agent?.agentName || agent?.name || agentId,
      summary: `正在为 ${path.basename(filePath)} 生成 cover`,
      startedAt: Date.now(),
      finishedAt: null,
      sessionFile: null,
      targetFilePath: filePath,
    });
    emitActivityUpdate(activity);

    const themeTone = body?.themeTone === "dark" ? "dark" : "light";
    const userGuidance = typeof body?.userGuidance === "string" ? body.userGuidance.trim() : "";
    const abortController = new AbortController();
    let finalized = false;
    let timeoutTimer;
    const finishActivity = (patch, sessionPath = null) => {
      if (finalized) return null;
      finalized = true;
      clearTimeout(timeoutTimer);
      const updated = store.update(activityId, patch);
      if (updated) emitActivityUpdate(updated, sessionPath);
      return updated;
    };
    timeoutTimer = setTimeout(() => {
      abortController.abort();
      finishActivity(activityTimeoutPatch(activity, Date.now(), DEFAULT_ACTIVITY_EXECUTION_TIMEOUT_MS));
    }, DEFAULT_ACTIVITY_EXECUTION_TIMEOUT_MS);
    timeoutTimer.unref?.();

    void engine.executeIsolated(buildBeautifyCoverPrompt({ filePath, themeTone, userGuidance }), {
      agentId,
      cwd: path.dirname(filePath),
      persist: activityDir,
      activityType: "beautify",
      toolFilter: "*",
      signal: abortController.signal,
      onSessionReady: (sessionPath) => {
        if (!sessionPath || finalized) return;
        const updated = store.update(activityId, { sessionFile: path.basename(sessionPath) });
        if (updated) emitActivityUpdate(updated, sessionPath);
      },
    }).then((result) => {
      const error = result?.error || (Array.isArray(result?.toolErrors) && result.toolErrors.length ? result.toolErrors.join("; ") : null);
      finishActivity({
        status: error ? "error" : "done",
        finishedAt: Date.now(),
        summary: error
          ? `Cover 生成失败：${error}`
          : `已应用 ${path.basename(filePath)} 的 cover`,
        ...(error ? { error } : {}),
        ...(result?.sessionPath ? { sessionFile: path.basename(result.sessionPath) } : {}),
      }, result?.sessionPath || null);
    }).catch((err) => {
      finishActivity({
        status: "error",
        finishedAt: Date.now(),
        error: err?.message || String(err),
        summary: `Cover 生成失败：${err?.message || err}`,
      });
    });

    return c.json({ ok: true, activity });
  });
}
