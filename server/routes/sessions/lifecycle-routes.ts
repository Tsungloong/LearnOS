/** Route registrations extracted from ../sessions.ts. */
/** Route registrations extracted from ../sessions.ts. */
import { appendFileSync } from "fs";
import fs from "fs/promises";
import path from "path";
import { Hono } from "hono";
import { safeJson } from "../../hono-helpers.ts";
import { t } from "../../../lib/i18n.ts";
import { BrowserManager } from "../../../lib/browser/browser-manager.ts";
import { isValidSessionPath, isActiveDesktopSessionPath } from "../../../core/message-utils.ts";
import { deleteSessionFileSidecarSync } from "../../../lib/session-files/session-file-registry.ts";
import { normalizeSessionThinkingLevel, modelSupportsXhigh } from "../../../core/session-thinking-level.ts";
import { modelSupportsDirectAudioInput, modelSupportsDirectVideoInput, modelSupportsAudioInput, modelSupportsVideoInput, resolveModelAudioInputTransport, resolveModelVideoInputTransport } from "../../../shared/model-capabilities.ts";
import { lifecycleLog, switchLog, sessionWorkspaceMountFields, type SessionRouteContext } from "./context.ts";

export function registerSessionLifecycleRoutes(route: Hono, ctx: SessionRouteContext) {
  const { engine, hub, cleanupSessionLifecycle, isDeletedAgentSessionPath, rejectDeletedAgentSession } = ctx;


  // 切换 session（支持跨 agent）
  route.post("/sessions/switch", async (c) => {
    try {
      const body = await safeJson(c);
      const { path: sessionPath, currentSessionPath: oldSessionPath } = body;
      if (!sessionPath) {
        return c.json({ error: t("error.missingParam", { param: "path" }) }, 400);
      }
      // 运行路径只允许 active desktop session。归档会话必须先 restore。
      if (!isActiveDesktopSessionPath(sessionPath, engine.agentsDir)) {
        return c.json({ error: "Invalid session path" }, 403);
      }
      if (isDeletedAgentSessionPath(sessionPath)) {
        return rejectDeletedAgentSession(c);
      }
      // 切换前挂起浏览器（保存当前 session 的浏览器状态）
      const bm = BrowserManager.instance();
      const suspendPath = oldSessionPath;
      if (suspendPath && bm.isRunning(suspendPath)) {
        await bm.suspendForSession(suspendPath);
      }

      await engine.switchSession(sessionPath);

      // 恢复目标 session 的浏览器（若有）
      await bm.resumeForSession(sessionPath);

      const session = engine.getSessionByPath(sessionPath);

      // 从 sessionPath 解析 agentId，避免依赖 engine 焦点指针的时序
      const switchedAgentId = engine.agentIdFromSessionPath(sessionPath) || engine.currentAgentId;
      const switchedAgent = engine.getAgent(switchedAgentId);

      // switchSession 已同步设置焦点到目标 session。
      // cwd/planMode/model 是 session 级状态，此时读焦点是安全的。
      // memoryEnabled 需要返回 session 自身冻结下来的值，而不是当前
      // master && session 的临时组合态；否则现有 session 的缓存前缀身份
      // 会被全局 gate 混淆。
      // agentId/agentName 已从 sessionPath 解析，不依赖焦点。
      const activeModel = engine.activeSessionModel ?? engine.currentModel;
      const frozenSessionMemoryEnabled = typeof engine.getSessionMemoryEnabled === "function"
        ? engine.getSessionMemoryEnabled(sessionPath)
        : (switchedAgent?.isSessionMemoryEnabledFor?.(sessionPath) ?? engine.memoryEnabled);
      return c.json({
        ok: true,
        messageCount: session?.messages?.length || 0,
        memoryEnabled: frozenSessionMemoryEnabled,
        planMode: engine.planMode,
        permissionMode: engine.permissionMode,
        accessMode: engine.accessMode,
        thinkingLevel: normalizeSessionThinkingLevel(engine.getSessionThinkingLevel?.(sessionPath) || engine.getThinkingLevel?.()),
        memoryModelUnavailableReason: engine.memoryModelUnavailableReason || null,
        cwd: engine.cwd,
        workspaceFolders: engine.getSessionWorkspaceFolders?.(sessionPath) || [],
        authorizedFolders: engine.getSessionAuthorizedFolders?.(sessionPath) || [],
        ...sessionWorkspaceMountFields(engine, sessionPath),
        agentId: switchedAgentId,
        agentName: switchedAgent?.agentName || switchedAgentId,
        browserRunning: bm.isRunning(sessionPath),
        browserUrl: bm.currentUrl(sessionPath) || null,
        isStreaming: engine.isSessionStreaming(sessionPath),
        currentModelId: activeModel?.id || null,
        currentModelProvider: activeModel?.provider || null,
        currentModelName: activeModel?.name || null,
        currentModelInput: Array.isArray(activeModel?.input) ? activeModel.input : null,
        currentModelVideo: modelSupportsVideoInput(activeModel),
        currentModelVideoTransport: resolveModelVideoInputTransport(activeModel),
        currentModelVideoTransportSupported: modelSupportsDirectVideoInput(activeModel),
        currentModelAudio: modelSupportsAudioInput(activeModel),
        currentModelAudioTransport: resolveModelAudioInputTransport(activeModel),
        currentModelAudioTransportSupported: modelSupportsDirectAudioInput(activeModel),
        currentModelReasoning: activeModel?.reasoning ?? null,
        currentModelXhigh: modelSupportsXhigh(activeModel),
        currentModelContextWindow: activeModel?.contextWindow ?? null,
        // #1624：restore 时算好的工具/prompt 漂移提示（无漂移或已 dismiss → null）
        capabilityDrift: engine.getSessionCapabilityDriftNotice?.(sessionPath) || null,
      });
    } catch (err) {
      const errDetail = `${err.message}\n${err.stack || ""}`;
      switchLog.error(`error: ${errDetail}`);
      try { appendFileSync(path.join(engine.hanakoHome, "switch-error.log"), `${new Date().toISOString()}\n${errDetail}\n---\n`); } catch {}
      return c.json({ error: err.message }, 500);
    }
  });

  // #1624：关闭当前 fingerprint 的"工具能力有更新"提示（跟 session 走，指纹再变才重新提示）
  route.post("/sessions/capability-drift/dismiss", async (c) => {
    try {
      const body = await safeJson(c);
      const { path: sessionPath, fingerprint } = body || {};
      if (!sessionPath) {
        return c.json({ error: t("error.missingParam", { param: "path" }) }, 400);
      }
      if (typeof fingerprint !== "string" || !fingerprint) {
        return c.json({ error: t("error.missingParam", { param: "fingerprint" }) }, 400);
      }
      if (!isActiveDesktopSessionPath(sessionPath, engine.agentsDir)) {
        return c.json({ error: "Invalid session path" }, 403);
      }
      await engine.dismissSessionCapabilityDrift(sessionPath, fingerprint);
      return c.json({ ok: true });
    } catch (err) {
      return c.json({ error: err.message }, 500);
    }
  });

  // #1624：显式刷新 Agent 工具——fresh compact：压缩旧对话 + 用当前配置重建 prompt/工具快照
  route.post("/sessions/fresh-compact", async (c) => {
    try {
      const body = await safeJson(c);
      const { path: sessionPath } = body || {};
      if (!sessionPath) {
        return c.json({ error: t("error.missingParam", { param: "path" }) }, 400);
      }
      if (!isActiveDesktopSessionPath(sessionPath, engine.agentsDir)) {
        return c.json({ error: "Invalid session path" }, 403);
      }
      if (isDeletedAgentSessionPath(sessionPath)) {
        return rejectDeletedAgentSession(c);
      }
      const result = await engine.freshCompactDesktopSession(sessionPath);
      return c.json({
        ok: true,
        ...result,
        capabilityDrift: engine.getSessionCapabilityDriftNotice?.(sessionPath) || null,
      });
    } catch (err) {
      lifecycleLog.error(`fresh-compact failed: ${err.message}`);
      return c.json({ error: err.message }, 500);
    }
  });

  // 获取所有有浏览器的 session
  route.get("/browser/sessions", async (c) => {
    const bm = BrowserManager.instance();
    return c.json(bm.getBrowserSessions());
  });

  // 获取所有有浏览器痕迹的 session 状态（活跃 / 可恢复 / 不可用）
  route.get("/browser/session-states", async (c) => {
    const bm = BrowserManager.instance();
    return c.json(bm.getBrowserSessionStates());
  });

  // 关闭指定 session 的浏览器
  route.post("/browser/close-session", async (c) => {
    const body = await safeJson(c);
    const { sessionPath } = body;
    if (!sessionPath) return c.json({ error: "missing sessionPath" });
    const bm = BrowserManager.instance();
    await bm.closeBrowserForSession(sessionPath);
    hub?.eventBus?.emit?.({ type: "browser_status", running: false, url: null }, sessionPath);
    return c.json({ ok: true, sessions: bm.getBrowserSessionStates() });
  });

  // 重命名 session
  route.post("/sessions/rename", async (c) => {
    try {
      const body = await safeJson(c);
      const { path: sessionPath, title } = body;
      if (!sessionPath) {
        return c.json({ error: t("error.missingParam", { param: "path" }) }, 400);
      }
      if (typeof title !== "string" || !title.trim()) {
        return c.json({ error: t("error.missingParam", { param: "title" }) }, 400);
      }
      if (!isValidSessionPath(sessionPath, engine.agentsDir)) {
        return c.json({ error: "Invalid session path" }, 403);
      }
      if (isDeletedAgentSessionPath(sessionPath)) {
        return rejectDeletedAgentSession(c);
      }
      await engine.saveSessionTitle(sessionPath, title.trim());
      return c.json({ ok: true });
    } catch (err) {
      return c.json({ error: err.message }, 500);
    }
  });

  // 清理过期归档 session
  route.post("/sessions/cleanup", async (c) => {
    try {
      const body = await safeJson(c);
      const { maxAgeDays = 90 } = body;
      const cutoff = Date.now() - maxAgeDays * 86400000;
      let deleted = 0;

      // 遍历所有 agent 的 sessions/archived/ 目录
      const agentsDir = engine.agentsDir;
      const agents = await fs.readdir(agentsDir).catch(() => []);
      for (const agentId of agents) {
        const archiveDir = path.join(agentsDir, agentId, "sessions", "archived");
        let files;
        try { files = await fs.readdir(archiveDir); } catch { continue; }
        for (const f of files) {
          if (!f.endsWith(".jsonl")) continue;
          const fp = path.join(archiveDir, f);
          try {
            const stat = await fs.stat(fp);
            if (stat.mtime.getTime() < cutoff) {
              const activeKey = path.join(agentsDir, agentId, "sessions", f);
              await cleanupSessionLifecycle([activeKey, fp], "parent session deleted");
              await fs.unlink(fp);
              deleteSessionFileSidecarSync(fp);
              deleted++;
              // 清理 titles.json 孤儿（key = 对应的活跃路径）
              try { await engine.clearSessionTitle(activeKey); } catch {}
            }
          } catch {}
        }
      }

      return c.json({ ok: true, deleted, maxAgeDays });
    } catch (err) {
      return c.json({ error: err.message }, 500);
    }
  });
}
