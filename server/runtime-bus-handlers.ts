import { normalizeDeferredResolveResult } from '../lib/deferred-result-payload.ts';
import { callText } from '../core/llm-client.ts';
import { registerTaskRegistryBusHandlers } from './task-bus-handlers.ts';

/* eslint-disable @typescript-eslint/no-explicit-any -- server adapters expose runtime-shaped contexts */

export function registerRuntimeBusHandlers({ hub, engine, deferredResultStore }: any): void {
  hub.eventBus.handle("deferred:register", ({ taskId, sessionPath, meta }) => {
    if (!sessionPath) return { ok: false, error: "sessionPath is required" };
    deferredResultStore.defer(taskId, sessionPath, meta);
    return { ok: true, sessionPath };
  });
  hub.eventBus.handle("deferred:retry", ({ taskId, sessionPath, meta }) => {
    if (!sessionPath) return { ok: false, error: "sessionPath is required" };
    deferredResultStore.retry(taskId, sessionPath, meta);
    return { ok: true, sessionPath };
  });
  hub.eventBus.handle("deferred:resolve", ({ taskId, result, files, sessionFiles }) => {
    deferredResultStore.resolve(taskId, normalizeDeferredResolveResult({ result, files, sessionFiles }));
    return { ok: true };
  });
  hub.eventBus.handle("deferred:fail", ({ taskId, reason, error }) => {
    deferredResultStore.fail(taskId, reason ?? error?.message ?? String(error));
    return { ok: true };
  });
  hub.eventBus.handle("deferred:query", ({ taskId }) => {
    return deferredResultStore.query(taskId);
  });
  hub.eventBus.handle("deferred:list-pending", ({ sessionPath }) => {
    return deferredResultStore.listPending(sessionPath);
  });
  hub.eventBus.handle("deferred:abort", ({ taskId, reason }) => {
    deferredResultStore.abort(taskId, reason);
    return { ok: true };
  });
  
  // Task registry bus handlers (plugin access)
  registerTaskRegistryBusHandlers(hub.eventBus, engine.taskRegistry);
  hub.eventBus.handle("session:get-titles", async ({ paths }) => {
    if (!Array.isArray(paths) || !paths.length) return { titles: {} };
    const coord = engine._sessionCoord;
    if (!coord?.getTitlesForPaths) return { titles: {} };
    const titles = await coord.getTitlesForPaths(paths);
    return { titles };
  });
  hub.eventBus.handle("utility:call-text", async (payload: any = {}) => {
    const sessionPath = typeof payload.sessionPath === "string" && payload.sessionPath.trim()
      ? payload.sessionPath.trim()
      : null;
    const agentId = typeof payload.agentId === "string" && payload.agentId.trim()
      ? payload.agentId.trim()
      : (sessionPath ? engine.agentIdFromSessionPath?.(sessionPath) || null : null);
    const utility = engine.resolveUtilityConfig({ agentId, sessionPath });
    const text = await callText({
      api: utility.api,
      apiKey: utility.api_key,
      baseUrl: utility.base_url,
      model: utility.utility,
      systemPrompt: payload.systemPrompt || "",
      messages: Array.isArray(payload.messages) ? payload.messages : [],
      temperature: payload.temperature,
      maxTokens: payload.maxTokens,
      usageLedger: utility.usageLedger,
      usageContext: {
        source: {
          subsystem: "utility",
          operation: payload.operation || "call-text",
          surface: sessionPath ? "desktop" : "system",
          trigger: "tool",
        },
        attribution: sessionPath
          ? { kind: "session", agentId: utility.usageAgentId || agentId || null, sessionPath }
          : { kind: "utility", agentId: utility.usageAgentId || agentId || null },
      },
    } as any);
    return { text };
  });
  hub.eventBus.handle("model:sample-text", async (payload: any = {}) => {
    if (!Array.isArray(payload.messages)) {
      throw new Error("messages is required");
    }
    const sessionPath = typeof payload.sessionPath === "string" && payload.sessionPath.trim()
      ? payload.sessionPath.trim()
      : null;
    const agentId = typeof payload.agentId === "string" && payload.agentId.trim()
      ? payload.agentId.trim()
      : (sessionPath ? engine.agentIdFromSessionPath?.(sessionPath) || null : null);
    const pluginId = typeof payload.pluginId === "string" && payload.pluginId.trim()
      ? payload.pluginId.trim()
      : null;
    const utility = engine.resolveUtilityConfig({ agentId, sessionPath });
    const text = await callText({
      api: utility.api,
      apiKey: utility.api_key,
      baseUrl: utility.base_url,
      model: utility.utility,
      systemPrompt: payload.systemPrompt || "",
      messages: payload.messages,
      temperature: payload.temperature,
      maxTokens: payload.maxTokens,
      usageLedger: utility.usageLedger,
      usageContext: {
        source: {
          subsystem: pluginId ? "plugin" : "utility",
          operation: payload.operation || "sample-text",
          surface: "plugin",
          trigger: "tool",
          actor: pluginId ? { kind: "plugin", pluginId, agentId: agentId || null, sessionPath } : undefined,
        },
        attribution: pluginId
          ? { kind: "plugin", pluginId, agentId: utility.usageAgentId || agentId || null, sessionPath }
          : sessionPath
            ? { kind: "session", agentId: utility.usageAgentId || agentId || null, sessionPath }
            : { kind: "utility", agentId: utility.usageAgentId || agentId || null },
      },
    } as any);
    return { text };
  });
  hub.eventBus.handle("usage:list", (filter = {}) => {
    return engine.usageLedger.list(filter);
  });
}
