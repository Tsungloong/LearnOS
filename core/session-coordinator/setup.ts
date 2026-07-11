/** setup operations for SessionCoordinator. */
import path from "path";
import { normalizeSessionTurnContext } from ".././session-turn-context.ts";
import { normalizeSessionThinkingLevel, resolveModelDefaultThinkingLevel } from ".././session-thinking-level.ts";
import { buildSessionCacheSnapshot as buildSessionCacheSnapshotValue } from ".././session-cache-snapshot.ts";
import { SESSION_NEXT_TURN_CONTEXT_CONSUMED } from "../../shared/session-turn-context-events.ts";
import { log } from "./helpers.ts";
export function setPendingModel(this: any, model: any) { this._pendingModel = model; }

  export function _getDefaultThinkingLevelForModel(this: any, model = null) {
    const models = this._d.getModels();
    const fallback = normalizeSessionThinkingLevel(this._d.getPrefs().getThinkingLevel());
    const targetModel = model || this._pendingModel || models?.currentModel || null;
    if (typeof models?.getModelDefaultThinkingLevel === "function") {
      return models.getModelDefaultThinkingLevel(targetModel, fallback);
    }
    return resolveModelDefaultThinkingLevel(targetModel, fallback);
  }

  export function getDefaultThinkingLevel(this: any) {
    return this._getDefaultThinkingLevelForModel();
  }

  export function setNextTurnContext(this: any, sessionPath: string, rawContext: any, meta: any = {}) {
    this._assertActiveDesktopSessionPath(sessionPath, "setNextTurnContext");
    const context = normalizeSessionTurnContext(rawContext);
    if (!context) {
      this._nextTurnContextBySession.delete(sessionPath);
      return { ok: true, sessionPath, registered: false };
    }
    const expiresAt = Number.isFinite(Number(meta?.ttlMs))
      ? Date.now() + Math.max(0, Number(meta.ttlMs))
      : Date.now() + 30 * 60 * 1000;
    this._nextTurnContextBySession.set(sessionPath, {
      context,
      expiresAt,
      ownerPluginId: typeof meta?.ownerPluginId === "string" ? meta.ownerPluginId : null,
      kind: typeof meta?.kind === "string" ? meta.kind : "next_turn_context",
    });
    return { ok: true, sessionPath, registered: true, expiresAt };
  }

  export function consumeNextTurnContext(this: any, sessionPath: string) {
    const pending = this._nextTurnContextBySession.get(sessionPath);
    if (!pending) return null;
    this._nextTurnContextBySession.delete(sessionPath);
    if (pending.expiresAt && pending.expiresAt < Date.now()) return null;
    const context = pending.context || null;
    if (context) {
      this._d.emitEvent?.({
        type: SESSION_NEXT_TURN_CONTEXT_CONSUMED,
        ownerPluginId: pending.ownerPluginId || null,
        kind: pending.kind || "next_turn_context",
        metadata: context.metadata || {},
      }, sessionPath);
    }
    return context;
  }

  export function _mergeTurnContexts(this: any, primary: any, secondary: any) {
    if (!primary) return secondary || null;
    if (!secondary) return primary || null;
    const join = (a, b) => [a, b].filter(Boolean).join("\n\n");
    return {
      ...(primary.system || secondary.system ? { system: join(primary.system, secondary.system) } : {}),
      ...(primary.beforeUser || secondary.beforeUser ? { beforeUser: join(primary.beforeUser, secondary.beforeUser) } : {}),
      ...(primary.afterUser || secondary.afterUser ? { afterUser: join(primary.afterUser, secondary.afterUser) } : {}),
      metadata: {
        ...(secondary.metadata || {}),
        ...(primary.metadata || {}),
      },
    };
  }

  export async function setDefaultThinkingLevel(this: any, level: any) {
    const models = this._d.getModels();
    const fallback = normalizeSessionThinkingLevel(this._d.getPrefs().getThinkingLevel());
    const targetModel = this._pendingModel || models?.currentModel || null;
    if (!targetModel?.id || !targetModel.provider) {
      return { ok: false, error: "model not found", thinkingLevel: fallback };
    }
    if (typeof models.setModelDefaultThinkingLevel !== "function") {
      return { ok: false, error: "model thinking defaults unavailable", thinkingLevel: fallback };
    }
    const result = await models.setModelDefaultThinkingLevel(targetModel, level);
    if (
      this._pendingModel
      && result?.model?.id === this._pendingModel.id
      && result.model.provider === this._pendingModel.provider
    ) {
      this._pendingModel = result.model;
    }
    return {
      ok: true,
      thinkingLevel: normalizeSessionThinkingLevel(result?.thinkingLevel),
    };
  }

  export function buildSessionCacheSnapshot(this: any, sessionPath: any, { reason = "unknown", messages = null }: any = {}) {
    const entry = this._sessions.get(sessionPath);
    if (!entry?.session) {
      throw new Error(`Session cache snapshot unavailable: unknown session ${sessionPath || "(empty)"}`);
    }
    const session = entry.session;
    const state = session.agent?.state || {};
    return buildSessionCacheSnapshotValue({
      sessionPath,
      reason,
      model: session.model || state.model || null,
      cacheKeyParams: {
        thinkingLevel: entry.thinkingLevel || state.thinkingLevel || session.thinkingLevel || "off",
      },
      systemPrompt: this._getFinalSystemPrompt(session) ?? state.systemPrompt ?? "",
      tools: entry.activeToolDefinitions || [],
      messages: Array.isArray(messages) ? messages : (Array.isArray(state.messages) ? state.messages : []),
    });
  }

  export function getSessionStreamFn(this: any, sessionPath: any) {
    const entry = this._sessions.get(sessionPath);
    return entry?.session?.agent?.streamFn || null;
  }

  export async function reloadExtensionRunners(this: any, reason = "extension_factories_changed") {
    const summary = { reloaded: 0, skipped: 0, failed: 0 };
    for (const [sessionPath, entry] of this._sessions) {
      const session = entry?.session;
      if (!session || typeof session.reload !== "function") {
        summary.skipped += 1;
        continue;
      }
      if (session.isStreaming || session.isCompacting || entry._switching) {
        summary.skipped += 1;
        continue;
      }
      try {
        await session.reload();
        entry.lastTouchedAt = Date.now();
        summary.reloaded += 1;
      } catch (err) {
        summary.failed += 1;
        log.warn(`reload extensions failed for ${path.basename(sessionPath)} (${reason}): ${err?.message || err}`);
      }
    }
    return summary;
  }
