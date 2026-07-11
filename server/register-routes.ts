import fs from 'fs';
import path from 'path';
import { safeJson } from './hono-helpers.ts';
import { redactLogLabel, redactLogText } from '../lib/log-redactor.ts';
import { createChatRoute } from './routes/chat.ts';
import { createSessionsRoute } from './routes/sessions.ts';
import { createSessionProjectsRoute } from './routes/session-projects.ts';
import { createModelsRoute } from './routes/models.ts';
import { createConfigRoute } from './routes/config.ts';
import { createUploadRoute } from './routes/upload.ts';
import { createProvidersRoute } from './routes/providers.ts';
import { createAvatarRoute } from './routes/avatar.ts';
import { createAgentsRoute } from './routes/agents.ts';
import { createDevicesRoute } from './routes/devices.ts';
import { createDeskRoute } from './routes/desk.ts';
import { createSkillsRoute } from './routes/skills.ts';
import { createFsRoute } from './routes/fs.ts';
import { createPreferencesRoute } from './routes/preferences.ts';
import { createSettingsSnapshotRoute } from './routes/settings-snapshot.ts';
import { createExperimentsRoute } from './routes/experiments.ts';
import { createAuthRoute } from './routes/auth.ts';
import { createConfirmRoute } from './routes/confirm.ts';
import { createPluginsRoute } from './routes/plugins.ts';
import { createCheckpointsRoute } from './routes/checkpoints.ts';
import { createCommandsRoute } from './routes/commands.ts';
import { createServerIdentityRoute } from './routes/server-identity.ts';
import { createResourcesRoute } from './routes/resources.ts';
import { createUsageRoute } from './routes/usage.ts';
import { createWebAuthRoute } from './routes/web-auth.ts';
import { createMobileWorkbenchRoute } from './routes/mobile-workbench.ts';
import { createStudioWorkspacesRoute } from './routes/studio-workspaces.ts';
import { createMobileStaticRoute } from './routes/mobile-static.ts';
import { createHtmlPreviewRoute } from './routes/html-preview.ts';
import { createAccessRoute } from './routes/access.ts';
import { createMediaRoute } from './routes/media.ts';
import { createSpeechRecognitionRoute } from './routes/speech-recognition.ts';
import { registerLegacyApiRoutes } from './legacy-api-routes.ts';
import { fromRoot } from '../shared/hana-root.ts';

/* eslint-disable @typescript-eslint/no-explicit-any -- server adapters expose runtime-shaped contexts */

export function registerServerRoutes(app: any, {
  engine,
  hub,
  upgradeWebSocket,
  hanakoHome,
  serverAuthService,
  serverRuntimeState,
  bridgeManagerRef,
  confirmStore,
  appVersion,
  dlog,
  log,
  onShutdown,
}: any): void {
  const { restRoute: chatRestRoute, wsRoute: chatWsRoute } = createChatRoute(engine, hub, { upgradeWebSocket });
  app.route("", createMobileStaticRoute({ distDir: fromRoot("desktop", "dist-renderer") }));
  app.route("", createHtmlPreviewRoute());
  app.route("/api", chatRestRoute);
  app.route("", chatWsRoute);
  app.route("/api", createWebAuthRoute({
    hanakoHome: engine.hanakoHome,
    authService: serverAuthService,
    getConnectionKind: (c: any) => c.get("transportConnectionKind"),
    getRuntimeContext: () => engine.getRuntimeContext(),
  } as any));
  app.route("/api", createAccessRoute({
    engine,
    runtimeState: serverRuntimeState,
  } as any));
  app.route("/api", createSessionsRoute(engine, hub));
  app.route("/api", createSessionProjectsRoute(engine));
  app.route("/api", createModelsRoute(engine));
  app.route("/api", createConfigRoute(engine));
  app.route("/api", createUploadRoute(engine));
  app.route("/api", createProvidersRoute(engine));
  app.route("/api", createAvatarRoute(engine));
  app.route("/api", createAgentsRoute(engine));
  app.route("/api", createDevicesRoute(engine));
  app.route("/api", createDeskRoute(engine, hub));
  app.route("/api", createMobileWorkbenchRoute(engine));
  app.route("/api", createStudioWorkspacesRoute(engine));
  app.route("/api", createSkillsRoute(engine));
  app.route("/api", createFsRoute(engine));
  app.route("/api", createPreferencesRoute(engine));
  app.route("/api", createSettingsSnapshotRoute(engine, {
    bridgeManagerRef,
    runtimeState: serverRuntimeState,
  }));
  app.route("/api", createExperimentsRoute(engine));
  app.route("/api", createAuthRoute(engine));
  registerLegacyApiRoutes(app, { engine, hub, bridgeManagerRef });
  app.route("/api", createConfirmRoute(confirmStore, engine));
  app.route("/api", createMediaRoute(engine));
  app.route("/api", createPluginsRoute(engine));
  app.route("/api", createCheckpointsRoute(engine));
  app.route("/api", createCommandsRoute(engine));
  app.route("/api", createResourcesRoute(engine));
  app.route("/api", createUsageRoute(engine));
  app.route("/api", createSpeechRecognitionRoute(engine));
  app.route("/api", createServerIdentityRoute({
    hanakoHome: engine.hanakoHome,
    appVersion,
    getRuntimeContext: () => engine.getRuntimeContext(),
  } as any));
  // internal-browser WS — see unified upgrade handler in server startup below
  
  // 健康检查 + 身份信息
  app.get("/api/health", async (c) => {
    // 检查自定义头像是否存在（避免前端 HEAD 请求 404）
    const avatars = {};
    for (const role of ['agent', 'user']) {
      const dir = path.join(role === 'user' ? engine.userDir : engine.agentDir, 'avatars');
      avatars[role] = false;
      try {
        const files = fs.readdirSync(dir);
        avatars[role] = files.some(f => /\.(png|jpe?g|webp)$/i.test(f));
      } catch {}
    }
    return c.json({
      status: "ok",
      version: appVersion,
      agentId: engine.currentAgentId || null,
      agent: engine.agentName,
      agentYuan: engine.agent?.config?.agent?.yuan || "hanako",
      user: engine.userName,
      model: engine.currentModel?.name,
      avatars,
    });
  });

  // 前端日志上报（desktop 端把错误 POST 到 server 写进持久化日志）
  app.post("/api/log", async (c) => {
    const { level, module, message } = await safeJson(c);
    if (!message) return c.json({ ok: false });
    const safeModule = redactLogLabel(module || "desktop");
    const safeMessage = redactLogText(message);
    if (level === "error") dlog.error(safeModule, safeMessage);
    else if (level === "warn") dlog.warn(safeModule, safeMessage);
    else dlog.log(safeModule, safeMessage);
    return c.json({ ok: true });
  });
  
  // Plan Mode（只读探索模式）
  app.get("/api/plan-mode", async (c) => {
    return c.json({
      enabled: engine.planMode,
      mode: engine.permissionMode,
      accessMode: engine.accessMode,
      locked: false,
    });
  });
  app.post("/api/plan-mode", async (c) => {
    const { enabled, mode } = await safeJson(c);
    const result = mode ? engine.setSessionPermissionMode(mode) : engine.setPlanMode(!!enabled);
    return c.json({
      ok: result?.ok !== false,
      locked: false,
      enabled: engine.planMode,
      mode: engine.permissionMode,
      accessMode: engine.accessMode,
    });
  });
  
  app.get("/api/session-permission-mode", async (c) => {
    return c.json({
      mode: engine.permissionMode,
      accessMode: engine.accessMode,
      defaultMode: engine.getSessionPermissionModeDefault(),
    });
  });
  
  app.get("/api/session-thinking-level", async (c) => {
    return c.json({
      thinkingLevel: engine.getSessionThinkingLevel?.() || engine.getDefaultThinkingLevel?.() || engine.getThinkingLevel?.() || "medium",
    });
  });
  
  app.post("/api/session-thinking-level", async (c) => {
    const { sessionPath, level } = await safeJson(c);
    const result = sessionPath
      ? await engine.setSessionThinkingLevel(sessionPath, level)
      : await engine.setDefaultThinkingLevel(level);
    if (result?.ok === false) {
      return c.json({
        ok: false,
        error: result.error || "failed to set thinking level",
        thinkingLevel: result.thinkingLevel || (
          sessionPath
            ? engine.getSessionThinkingLevel(sessionPath)
            : engine.getDefaultThinkingLevel?.()
        ),
      }, 409);
    }
    return c.json({
      ok: true,
      thinkingLevel: result.thinkingLevel,
    });
  });
  
  app.post("/api/session-permission-mode", async (c) => {
    const { mode, pendingNewSession, currentSessionOnly, sessionPath } = await safeJson(c);
    const targetSessionPath = typeof sessionPath === "string" && sessionPath ? sessionPath : null;
    const result = currentSessionOnly === true
      ? engine.setCurrentSessionPermissionMode(mode)
      : pendingNewSession === true
      ? engine.setPendingSessionPermissionMode(mode)
      : targetSessionPath
      ? engine.setSessionPermissionModeForSession(targetSessionPath, mode)
      : engine.setSessionPermissionMode(mode);
    const explicitSession = currentSessionOnly === true || !!targetSessionPath;
    if (explicitSession && result?.ok === false) {
      return c.json({
        ok: false,
        error: result.error || "session permission mode requires an active session",
        mode: result.mode,
        accessMode: result.mode === "read_only" ? "read_only" : "operate",
        defaultMode: engine.getSessionPermissionModeDefault(),
      }, 409);
    }
    const scopedMode = pendingNewSession === true || explicitSession;
    return c.json({
      ok: result?.ok !== false,
      mode: scopedMode ? result?.mode : engine.permissionMode,
      accessMode: scopedMode
        ? (result?.mode === "read_only" ? "read_only" : "operate")
        : engine.accessMode,
      defaultMode: engine.getSessionPermissionModeDefault(),
    });
  });

  app.post('/api/shutdown', async (c: any) => {
    log.log('收到 HTTP shutdown 请求，正在清理...');
    setTimeout(() => onShutdown(), 100);
    return c.json({ ok: true });
  });
}
