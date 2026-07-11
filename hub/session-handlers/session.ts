import {
  extractTextContent,
  filterUnreferencedInlineImages,
  loadSessionHistoryMessages,
  isValidSessionPath,
} from '../../core/message-utils.ts';
import { normalizeSessionTurnContext } from '../../core/session-turn-context.ts';
import { findModel } from '../../shared/model-ref.ts';
import { createModuleLogger } from '../../lib/debug-log.ts';
import { textOrNull } from './shared.ts';

/* eslint-disable @typescript-eslint/no-explicit-any -- EventBus payload contracts are runtime validated */

const log = createModuleLogger('hub');
const EDUCATION_BRIDGE_SYNC_REQUEST = 'education:bridge-sync';

export function registerSessionDomainHandlers({ bus, engine, getBridgeManager }: any): Array<() => void> {
  const cleanups: Array<() => void> = [];
    // ── session:create ──
    cleanups.push(bus.handle("session:create", async (payload: any = {}) => {
      const agentId = textOrNull(payload.agentId);
      const cwd = textOrNull(payload.cwd) || undefined;
      const memFlag = payload.memoryEnabled !== false;
      const model = resolveRequestedModel(engine, payload.model);
      const createOptions = {
        workspaceFolders: Array.isArray(payload.workspaceFolders)
          ? payload.workspaceFolders.filter((item) => typeof item === "string" && item.trim())
          : [],
        authorizedFolders: Array.isArray(payload.authorizedFolders)
          ? payload.authorizedFolders.filter((item) => typeof item === "string" && item.trim())
          : [],
        visibleInSessionList: payload.visibility !== "plugin_private" && payload.visibility !== "private",
        ...(payload.thinkingLevel != null ? { thinkingLevel: payload.thinkingLevel } : {}),
        ...(payload.permissionMode != null ? { permissionMode: payload.permissionMode } : {}),
        ownerPluginId: textOrNull(payload.ownerPluginId),
        sessionKind: textOrNull(payload.kind || payload.sessionKind),
        sessionVisibility: textOrNull(payload.visibility || payload.sessionVisibility) || "public",
      };
      if (typeof engine.createDetachedSession !== "function") {
        throw new Error("session detached creation unavailable");
      }
      const result = await engine.createDetachedSession({
        cwd,
        memoryEnabled: memFlag,
        model,
        ...(agentId ? { agentId } : {}),
        ...createOptions,
      });
      engine.persistSessionMeta?.();
      const sessionPath = result.sessionPath;
      if (payload.permissionMode !== undefined && sessionPath) {
        engine.setSessionPermissionModeForSession?.(sessionPath, payload.permissionMode);
      }
      const response = {
        ok: true,
        sessionPath,
        path: sessionPath,
        agentId: result.agentId,
        agentName: engine.getAgent?.(result.agentId)?.agentName || result.agentId || null,
        cwd: engine.getSessionByPath?.(sessionPath)?.sessionManager?.getCwd?.() || cwd || null,
        workspaceFolders: engine.getSessionWorkspaceFolders?.(sessionPath) || [],
        authorizedFolders: engine.getSessionAuthorizedFolders?.(sessionPath) || [],
        thinkingLevel: engine.getSessionThinkingLevel?.(sessionPath) || null,
        permissionMode: engine.getSessionPermissionMode?.(sessionPath) || null,
        ownerPluginId: createOptions.ownerPluginId || null,
        kind: createOptions.sessionKind || null,
        visibility: createOptions.sessionVisibility || "public",
      };
      bus.emit({ type: "session_created", session: response }, sessionPath);
      return response;
    }));

    cleanups.push(bus.handle(EDUCATION_BRIDGE_SYNC_REQUEST, async (payload: any = {}) => {
      const manager = getBridgeManager();
      if (!manager || typeof manager.sendMediaItem !== "function") {
        return {
          ok: false,
          skipped: true,
          reason: "bridge_manager_unavailable",
          deliveries: [],
        };
      }

      const targets = normalizeEducationBridgeTargets(payload.targets);
      const files = normalizeEducationStageFiles(payload.stageFiles, payload.sessionPath);
      if (!targets.length) {
        return { ok: true, skipped: true, reason: "no_bridge_targets", deliveries: [] };
      }
      if (!files.length) {
        return { ok: true, skipped: true, reason: "no_stage_files", deliveries: [] };
      }

      const deliveries = [];
      for (const target of targets) {
        for (const file of files) {
          try {
            await manager.sendMediaItem(target.platform, target.chatId, file, target.agentId || payload.agentId || null);
            deliveries.push({
              status: "sent",
              platform: target.platform,
              chatId: target.chatId,
              sessionKey: target.sessionKey || null,
              fileId: file.fileId,
            });
          } catch (err) {
            deliveries.push({
              status: "failed",
              platform: target.platform,
              chatId: target.chatId,
              sessionKey: target.sessionKey || null,
              fileId: file.fileId,
              error: err?.message || String(err),
            });
          }
        }
      }

      return {
        ok: deliveries.some((delivery) => delivery.status === "sent"),
        deliveries,
      };
    }));

    // ── session:get ──
    cleanups.push(bus.handle("session:get", async ({ sessionPath, ownerPluginId }: any = {}) => {
      if (!sessionPath) throw new Error("sessionPath is required");
      if (!isValidSessionPath(sessionPath, engine.agentsDir)) {
        throw new Error("Invalid session path");
      }
      const sessions = await engine.listSessions({
        includePluginPrivate: true,
        ...(ownerPluginId ? { ownerPluginId } : {}),
      });
      const session = sessions.find((item) => item.path === sessionPath) || null;
      if (!session) return { session: null };
      return { session };
    }));

    // ── session:update ──
    cleanups.push(bus.handle("session:update", async ({
      sessionPath,
      title,
      pinned,
      projectId,
      thinkingLevel,
      permissionMode,
      ownerPluginId,
      kind,
      sessionKind,
      visibility,
      sessionVisibility,
    }: any = {}) => {
      if (!sessionPath) throw new Error("sessionPath is required");
      if (!isValidSessionPath(sessionPath, engine.agentsDir)) {
        throw new Error("Invalid session path");
      }
      if (typeof title === "string") await engine.saveSessionTitle?.(sessionPath, title);
      if (pinned !== undefined) await engine.setSessionPinned?.(sessionPath, !!pinned);
      if (projectId !== undefined) {
        await engine.setSessionProjectAssignment?.({ sessionPath, projectId });
      }
      if (thinkingLevel !== undefined) {
        await engine.setSessionThinkingLevel?.(sessionPath, thinkingLevel);
      }
      if (permissionMode !== undefined) {
        engine.setSessionPermissionModeForSession?.(sessionPath, permissionMode);
      }
      if (
        ownerPluginId !== undefined
        || kind !== undefined
        || sessionKind !== undefined
        || visibility !== undefined
        || sessionVisibility !== undefined
      ) {
        await engine.setSessionPluginMeta?.(sessionPath, {
          ownerPluginId,
          kind: kind ?? sessionKind,
          visibility: visibility ?? sessionVisibility,
        });
      }
      const sessions = await engine.listSessions({ includePluginPrivate: true });
      return { ok: true, session: sessions.find((item) => item.path === sessionPath) || null };
    }));

    // ── session:send ──
    cleanups.push(bus.handle("session:send", async ({ text, sessionPath, ...opts }) => {
      if (!text || typeof text !== "string" || !text.trim()) {
        throw new Error("text is required");
      }
      const sp = sessionPath;
      if (!sp) throw new Error("sessionPath is required for session:send");
      if (engine.isSessionStreaming(sp)) throw new Error("session_busy");
      if (opts.context !== undefined) {
        opts.context = normalizeSessionTurnContext(opts.context);
      }
      engine.promptSession(sp, text, opts).catch(err => {
        log.error(`session:send promptSession error: ${err.message}`);
        bus.emit({ type: "error", error: err.message, source: "session:send" }, sp);
      });
      return { sessionPath: sp, accepted: true };
    }));

    cleanups.push(bus.handle("session:set-next-turn-context", async ({
      sessionPath,
      context,
      ownerPluginId,
      kind,
      ttlMs,
    }: any = {}) => {
      if (!sessionPath) throw new Error("sessionPath is required");
      if (!isValidSessionPath(sessionPath, engine.agentsDir)) {
        throw new Error("Invalid session path");
      }
      const normalized = normalizeSessionTurnContext(context);
      if (!normalized) throw new Error("context is required");
      if (typeof engine.setNextTurnContext !== "function") {
        throw new Error("next turn context unavailable");
      }
      return engine.setNextTurnContext(sessionPath, normalized, {
        ownerPluginId,
        kind,
        ttlMs,
      });
    }));

    // ── session:abort ──
    cleanups.push(bus.handle("session:abort", async ({ sessionPath }: any = {}) => {
      const sp = sessionPath;
      if (!sp) return { aborted: false };
      const result = await engine.abortSession(sp);
      return { aborted: !!result };
    }));

    // ── session:history ──
    cleanups.push(bus.handle("session:history", async ({ sessionPath, limit: rawLimit }: any = {}) => {
      if (!sessionPath) throw new Error("sessionPath is required");
      if (!isValidSessionPath(sessionPath, engine.agentsDir)) {
        throw new Error("Invalid session path");
      }
      const limit = Math.min(Number(rawLimit) || 50, 200);
      const sourceMessages = await loadSessionHistoryMessages(engine, sessionPath);
      const messages = [];
      for (const m of sourceMessages) {
        if (m.role === "user") {
          const { text, images } = extractTextContent(m.content);
          const visibleImages = filterUnreferencedInlineImages(text, images);
          if (text || visibleImages.length) {
            messages.push({ role: "user", content: text, images: visibleImages.length ? visibleImages : undefined });
          }
        } else if (m.role === "assistant") {
          const { text, thinking, toolUses } = extractTextContent(m.content, { stripThink: true });
          if (text || toolUses.length) {
            messages.push({
              role: "assistant",
              content: text,
              thinking: thinking || undefined,
              toolCalls: toolUses.length ? toolUses : undefined,
            });
          }
        }
        if (messages.length >= limit) break;
      }
      return { messages };
    }));

    // ── session:list ──
    cleanups.push(bus.handle("session:list", async ({ agentId, ownerPluginId, includePluginPrivate }: any = {}) => {
      const all = await engine.listSessions({
        includePluginPrivate: includePluginPrivate === true || !!ownerPluginId,
        ...(ownerPluginId ? { ownerPluginId } : {}),
      });
      const filtered = agentId ? all.filter(s => s.agentId === agentId) : all;
      const sessions = filtered.map(s => ({
        path: s.path,
        title: s.title,
        firstMessage: s.firstMessage,
        agentId: s.agentId,
        agentName: s.agentName,
        modelId: s.modelId,
        messageCount: s.messageCount,
        cwd: s.cwd,
        modified: s.modified,
        ownerPluginId: s.ownerPluginId || null,
        kind: s.sessionKind || null,
        visibility: s.visibility || "public",
      }));
      return { sessions };
    }));
  return cleanups;
}

function normalizeEducationBridgeTargets(values) {
  if (!Array.isArray(values)) return [];
  return values
    .map((target) => {
      if (!target || typeof target !== "object") return null;
      const platform = textOrNull(target.platform);
      const chatId = textOrNull(target.chatId);
      if (!platform || !chatId) return null;
      return {
        platform,
        chatId,
        sessionKey: textOrNull(target.sessionKey),
        agentId: textOrNull(target.agentId),
      };
    })
    .filter(Boolean);
}

function normalizeEducationStageFiles(values, fallbackSessionPath = null) {
  if (!Array.isArray(values)) return [];
  return values
    .map((file) => {
      if (!file || typeof file !== "object") return null;
      const fileId = textOrNull(file.fileId || file.id);
      if (!fileId) return null;
      return {
        type: "session_file",
        fileId,
        sessionPath: textOrNull(file.sessionPath) || textOrNull(fallbackSessionPath) || null,
        ...(textOrNull(file.filePath) ? { filePath: textOrNull(file.filePath) } : {}),
        ...(textOrNull(file.label) ? { label: textOrNull(file.label) } : {}),
        ...(textOrNull(file.mime) ? { mime: textOrNull(file.mime) } : {}),
        ...(textOrNull(file.kind) ? { kind: textOrNull(file.kind) } : {}),
      };
    })
    .filter(Boolean);
}

function resolveRequestedModel(engine, raw) {
  if (!raw) return undefined;
  const models = engine?.availableModels || engine?._models?.availableModels || engine?.models?.availableModels || [];
  if (typeof raw === "string") {
    const model = models.find((item) => item?.id === raw || item?.modelId === raw);
    if (!model) throw new Error(`model not found: ${raw}`);
    return model;
  }
  if (raw && typeof raw === "object") {
    const id = raw.id || raw.modelId || raw.model;
    const provider = raw.provider || raw.providerId;
    if (!id) throw new Error("model.id is required");
    const model = provider
      ? findModel(models, id, provider)
      : models.find((item) => item?.id === id || item?.modelId === id);
    if (!model) throw new Error(`model not found: ${provider ? `${provider}/` : ""}${id}`);
    return model;
  }
  throw new Error("model must be a string or { id, provider } object");
}
