import { isValidSessionPath } from '../../core/message-utils.ts';
import { addPinnedMemoryItem } from '../../lib/memory/pinned-memory-store.ts';
import { scrubPII } from '../../lib/pii-guard.ts';
import { textOrNull } from './shared.ts';

/* eslint-disable @typescript-eslint/no-explicit-any -- EventBus payload contracts are runtime validated */

export function registerAgentProviderHandlers({ bus, engine }: any): Array<() => void> {
  const cleanups: Array<() => void> = [];
    // ── agent:list ──
    cleanups.push(bus.handle("agent:list", async ({ ownerPluginId, includePluginPrivate }: any = {}) => {
      const all = engine.listAgents({
        includePluginPrivate: includePluginPrivate === true || !!ownerPluginId,
        ...(ownerPluginId ? { ownerPluginId } : {}),
      });
      const agents = all.map(a => ({
        id: a.id,
        name: a.name,
        yuan: a.yuan || null,
        identity: a.identity || "",
        ownerPluginId: a.plugin?.ownerPluginId || null,
        visibility: a.plugin?.visibility || "public",
        isCurrent: a.isCurrent,
        isPrimary: a.isPrimary,
      }));
      return { agents };
    }));

    cleanups.push(bus.handle("agent:profile", async ({ agentId }: any = {}) => {
      const { agent, error } = resolveAgentForBus(engine, agentId);
      if (error) throw new Error(error);
      return { profile: publicAgentProfile(agent) };
    }));

    cleanups.push(bus.handle("agent:create", async (payload: any = {}) => {
      const name = textOrNull(payload.name);
      if (!name) throw new Error("name is required");
      const ownerPluginId = textOrNull(payload.ownerPluginId);
      const visibility = textOrNull(payload.visibility) || "public";
      const result = await engine.createAgent({
        name,
        ...(textOrNull(payload.id) ? { id: textOrNull(payload.id) } : {}),
        ...(textOrNull(payload.yuan) ? { yuan: textOrNull(payload.yuan) } : {}),
        ...(payload.initialFiles && typeof payload.initialFiles === "object" ? { initialFiles: payload.initialFiles } : {}),
        ...(payload.initialMemory && typeof payload.initialMemory === "object" ? { initialMemory: payload.initialMemory } : {}),
      });
      if (ownerPluginId || visibility !== "public" || payload.kind) {
        await engine.updateConfig?.({
          plugin: {
            ownerPluginId: ownerPluginId || null,
            visibility,
            ...(textOrNull(payload.kind) ? { kind: textOrNull(payload.kind) } : {}),
          },
        }, { agentId: result.id });
        engine.invalidateAgentListCache?.();
      }
      if (payload.memoryPolicy && typeof payload.memoryPolicy === "object") {
        await engine.updateConfig?.({
          memory: { enabled: payload.memoryPolicy.enabled !== false },
        }, { agentId: result.id });
      }
      const createdAgent = engine.getAgent?.(result.id);
      return {
        agent: {
          id: result.id,
          name: result.name,
          ownerPluginId: ownerPluginId || null,
          visibility,
          profile: createdAgent ? publicAgentProfile(createdAgent) : null,
        },
      };
    }));

    cleanups.push(bus.handle("agent:update", async ({
      agentId,
      name,
      yuan,
      visibility,
      ownerPluginId,
      kind,
      memoryPolicy,
      toolPolicy,
      config,
    }: any = {}) => {
      if (!agentId) throw new Error("agentId is required");
      const partial: any = {};
      if (name !== undefined || yuan !== undefined) {
        partial.agent = {
          ...(name !== undefined ? { name } : {}),
          ...(yuan !== undefined ? { yuan } : {}),
        };
      }
      if (visibility !== undefined || ownerPluginId !== undefined || kind !== undefined) {
        partial.plugin = {
          ...(ownerPluginId !== undefined ? { ownerPluginId: textOrNull(ownerPluginId) } : {}),
          ...(visibility !== undefined ? { visibility: textOrNull(visibility) || "public" } : {}),
          ...(kind !== undefined ? { kind: textOrNull(kind) } : {}),
        };
      }
      if (memoryPolicy && typeof memoryPolicy === "object") {
        partial.memory = { enabled: memoryPolicy.enabled !== false };
      }
      if (toolPolicy && typeof toolPolicy === "object") {
        partial.tools = {
          ...(Array.isArray(toolPolicy.disabled) ? { disabled: toolPolicy.disabled } : {}),
        };
      }
      if (config && typeof config === "object") {
        Object.assign(partial, config);
      }
      await engine.updateConfig?.(partial, { agentId });
      engine.invalidateAgentListCache?.();
      const agent = engine.getAgent?.(agentId);
      return { ok: true, agent: agent ? publicAgentProfile(agent) : { id: agentId } };
    }));

    // ── provider & agent handlers ──

    cleanups.push(bus.handle("provider:credentials", async ({ providerId }) => {
      const fresh = typeof engine.resolveProviderCredentialsFresh === "function"
        ? await engine.resolveProviderCredentialsFresh(providerId)
        : null;
      const creds = fresh
        ? { apiKey: fresh.api_key, baseUrl: fresh.base_url, api: fresh.api, accountId: fresh.accountId }
        : engine.providerRegistry.getCredentials(providerId);
      if (!creds?.apiKey) return { error: "no_credentials" };
      return {
        apiKey: creds.apiKey,
        baseUrl: creds.baseUrl,
        api: creds.api,
        ...(creds.accountId ? { accountId: creds.accountId } : {}),
      };
    }));

    cleanups.push(bus.handle("provider:models-by-type", async ({ type, providerId }) => {
      if (providerId) {
        return { models: engine.providerRegistry.getModelsByType(providerId, type) };
      }
      return { models: engine.providerRegistry.getAllModelsByType(type) };
    }));

    cleanups.push(bus.handle("provider:media-providers", async ({ capability = "image_generation" }: any = {}) => {
      const providers: any = {};
      for (const provider of engine.providerRegistry.getMediaProviders(capability)) {
        const credentialStatus = engine.providerRegistry.getMediaProviderCredentialStatus(provider.providerId, capability);
        providers[provider.providerId] = {
          ...provider,
          hasCredentials: credentialStatus.hasCredentials,
          unavailableReason: credentialStatus.unavailableReason,
          credentialLanes: credentialStatus.lanes,
          activeCredentialLaneId: credentialStatus.activeLaneId || null,
          activeCredentialProviderId: credentialStatus.activeProviderId || null,
          models: provider.models.map((model) => ({
            id: model.id,
            name: model.displayName || model.name || model.id,
            displayName: model.displayName || model.name || model.id,
            protocolId: model.protocolId,
            credentialLaneId: model.credentialLaneId,
          })),
          availableModels: [],
        };
      }
      return { providers };
    }));

    cleanups.push(bus.handle("provider:resolve-media-model", async ({
      providerId,
      provider,
      modelId,
      model,
      capability = "image_generation",
      credentialLaneId,
    }: any = {}) => {
      try {
        const resolved = engine.providerRegistry.resolveMediaModel({
          providerId: providerId || provider,
          modelId: modelId || model,
          capability,
          credentialLaneId,
        });
        const status = engine.providerRegistry.getMediaProviderCredentialStatus(resolved.providerId, capability);
        const lane = resolved.credentialLane || null;
        const credentialProviderId = lane?.providerId || status.activeProviderId || resolved.providerId;
        if (!status.hasCredentials && resolved.provider.authType !== "none") {
          return { error: status.unavailableReason || "no_credentials" };
        }
        return {
          providerId: resolved.providerId,
          modelId: resolved.model.id,
          protocolId: resolved.model.protocolId,
          capability: resolved.capability,
          credentialLaneId: lane?.id || status.activeLaneId || null,
          credentialProviderId,
        };
      } catch (err) {
        return { error: err.message || String(err) };
      }
    }));

    cleanups.push(bus.handle("media:generate-image", async (payload: any = {}) => {
      const sessionPath = textOrNull(payload.sessionPath);
      if (!sessionPath) throw new Error("sessionPath is required");
      const input = payload.input && typeof payload.input === "object"
        ? payload.input
        : {
          prompt: payload.prompt,
          count: payload.count,
          image: payload.image,
          ratio: payload.ratio,
          resolution: payload.resolution,
          quality: payload.quality,
          model: payload.model,
          provider: payload.provider,
        };
      if (!textOrNull(input.prompt)) throw new Error("prompt is required");
      return bus.request("media-gen:submit-image", {
        input,
        sessionPath,
        metadata: {
          ...(payload.metadata && typeof payload.metadata === "object" ? payload.metadata : {}),
          ...(textOrNull(payload.pluginId) ? { pluginId: textOrNull(payload.pluginId) } : {}),
        },
        ...(payload.deliveryTarget !== undefined ? { deliveryTarget: payload.deliveryTarget } : {}),
      });
    }));

    cleanups.push(bus.handle("provider:add-media-model", async ({
      providerId,
      capability = "image_generation",
      model,
    }: any = {}) => {
      try {
        engine.providerRegistry.addMediaModel(providerId, capability, model);
        await engine.onProviderChanged?.();
        return { ok: true };
      } catch (err) {
        return { error: err.message || String(err) };
      }
    }));

    cleanups.push(bus.handle("provider:remove-media-model", async ({
      providerId,
      capability = "image_generation",
      modelId,
    }: any = {}) => {
      try {
        engine.providerRegistry.removeMediaModel(providerId, capability, modelId);
        await engine.onProviderChanged?.();
        return { ok: true };
      } catch (err) {
        return { error: err.message || String(err) };
      }
    }));

    cleanups.push(bus.handle("agent:config", async ({ agentId }) => {
      const { agent, error } = resolveAgentForBus(engine, agentId);
      if (error) return { error };
      return { config: agent.config };
    }));

    cleanups.push(bus.handle("agent:update-config", async ({ agentId, partial }) => {
      const { agent, error } = resolveAgentForBus(engine, agentId);
      if (error) return { error };
      if (typeof engine.updateConfig !== "function") return { error: "agent_update_unavailable" };
      await engine.updateConfig(partial || {}, { agentId });
      const { agent: fresh } = resolveAgentForBus(engine, agentId);
      return { config: fresh?.config || agent.config };
    }));

    cleanups.push(bus.handle("agent:memory-read", async ({
      agentId,
      sessionPath = null,
      studentId = null,
      tags = null,
      limit: rawLimit,
    }: any = {}) => {
      if (!sessionPath || !isValidSessionPath(sessionPath, engine.agentsDir)) {
        throw new Error("Invalid session path");
      }
      const sessionAgentId = engine.agentIdFromSessionPath?.(sessionPath);
      if (!sessionAgentId) {
        throw new Error("session agent unavailable");
      }
      if (agentId && sessionAgentId !== agentId) {
        throw new Error("session agent mismatch");
      }
      const { agent, error } = resolveAgentForBus(engine, sessionAgentId);
      if (error) return { error };
      const factStore = agent?.factStore || null;
      const available = !!factStore && (
        typeof factStore.exportAll === "function"
        || typeof factStore.searchByTags === "function"
      );
      const limit = normalizeMemoryReadLimit(rawLimit);
      const queryTags = normalizeEducationMemoryTags(tags, studentId);
      const facts = available
        ? readEducationMemoryFacts(factStore, queryTags, limit)
        : [];
      return {
        ok: true,
        agentId: sessionAgentId,
        sessionPath,
        memory: {
          enabled: agent?.memoryMasterEnabled !== false,
          available,
          readOnly: true,
        },
        query: {
          tags: queryTags,
          studentId: textOrNull(studentId),
          limit,
        },
        recentFacts: facts,
      };
    }));

    cleanups.push(bus.handle("agent:memory-write", async ({ agentId, facts = [], pins = [], sessionPath = null }: any = {}) => {
      if (!sessionPath || !isValidSessionPath(sessionPath, engine.agentsDir)) {
        throw new Error("Invalid session path");
      }
      const sessionAgentId = engine.agentIdFromSessionPath?.(sessionPath);
      if (!sessionAgentId) {
        throw new Error("session agent unavailable");
      }
      if (agentId && sessionAgentId !== agentId) {
        throw new Error("session agent mismatch");
      }
      const { agent, error } = resolveAgentForBus(engine, sessionAgentId);
      if (error) return { error };
      const factEntries = Array.isArray(facts)
        ? facts
            .filter((entry) => typeof entry?.fact === "string" && entry.fact.trim())
            .map((entry) => ({
              fact: entry.fact.trim(),
              tags: Array.isArray(entry.tags) ? entry.tags.filter((tag) => typeof tag === "string" && tag.trim()) : [],
              time: typeof entry.time === "string" ? entry.time : undefined,
              session_id: sessionPath,
            }))
        : [];
      const pinsToWrite = Array.isArray(pins)
        ? pins.filter((pin) => typeof pin === "string" && pin.trim()).map((pin) => pin.trim())
        : [];
      const factsAdded = factEntries.length && agent.factStore?.addBatch
        ? agent.factStore.addBatch(factEntries)
        : 0;
      let pinsAdded = 0;
      const warnings = [];
      for (const pin of pinsToWrite) {
        const { cleaned, detected } = scrubPII(pin);
        if (detected.length > 0 && !warnings.includes("pin_pii_redacted")) warnings.push("pin_pii_redacted");
        const result = addPinnedMemoryItem(agent.agentDir, cleaned);
        if (!result.alreadyExists) pinsAdded += 1;
      }
      await engine.updateConfig?.({}, { agentId: sessionAgentId });
      return { ok: true, factsAdded, pinsAdded, warnings };
    }));
  return cleanups;
}

function normalizeMemoryReadLimit(value) {
  const numeric = Number(value);
  if (!Number.isFinite(numeric) || numeric <= 0) return 20;
  return Math.max(1, Math.min(Math.floor(numeric), 100));
}

function normalizeEducationMemoryTags(tags, studentId = null) {
  const values = Array.isArray(tags) ? tags : [];
  const merged = new Set(["education", "education.profile"]);
  for (const tag of values) {
    const text = textOrNull(tag);
    if (text) merged.add(text);
  }
  const sid = textOrNull(studentId);
  if (sid) merged.add(`student:${sid}`);
  return [...merged];
}

function hasEducationTag(fact) {
  const tags = Array.isArray(fact?.tags) ? fact.tags : [];
  return tags.some((tag) => typeof tag === "string" && (
    tag === "education"
    || tag.startsWith("education.")
    || tag.startsWith("student:")
    || tag.startsWith("dimension:")
    || tag.startsWith("schema:education-")
  ));
}

function factSortTime(fact) {
  const parsed = Date.parse(fact?.time || fact?.created_at || "");
  return Number.isFinite(parsed) ? parsed : 0;
}

function normalizeMemoryFact(fact) {
  if (!fact || typeof fact !== "object" || !textOrNull(fact.fact)) return null;
  return {
    id: fact.id ?? null,
    fact: textOrNull(fact.fact),
    tags: Array.isArray(fact.tags)
      ? fact.tags.filter((tag) => typeof tag === "string" && tag.trim())
      : [],
    time: textOrNull(fact.time),
    session_id: textOrNull(fact.session_id),
    created_at: textOrNull(fact.created_at),
    ...(fact.matchCount !== undefined ? { matchCount: fact.matchCount } : {}),
  };
}

function mergeMemoryFacts(target, source) {
  if (!Array.isArray(source)) return;
  for (const raw of source) {
    const fact = normalizeMemoryFact(raw);
    if (!fact || !hasEducationTag(fact)) continue;
    const key = fact.id != null ? `id:${fact.id}` : `fact:${fact.fact}`;
    if (!target.has(key)) target.set(key, fact);
  }
}

function readEducationMemoryFacts(factStore, tags, limit) {
  const merged = new Map();
  if (typeof factStore.searchByTags === "function") {
    mergeMemoryFacts(merged, factStore.searchByTags(tags, undefined, Math.max(limit * 2, limit)));
  }
  if (typeof factStore.exportAll === "function") {
    mergeMemoryFacts(merged, factStore.exportAll());
  }
  return [...merged.values()]
    .sort((left, right) => factSortTime(right) - factSortTime(left))
    .slice(0, limit);
}

function publicAgentProfile(agent) {
  const config = agent?.config || {};
  const plugin = config.plugin && typeof config.plugin === "object" ? config.plugin : {};
  return {
    id: agent?.id || null,
    name: agent?.agentName || config.agent?.name || agent?.name || agent?.id || null,
    yuan: config.agent?.yuan || "hanako",
    ownerPluginId: plugin.ownerPluginId || null,
    visibility: plugin.visibility || "public",
    identity: agent?.personality || agent?.identity || "",
    description: agent?.descriptionSource || "",
    memoryPolicy: {
      enabled: agent?.memoryMasterEnabled !== false,
    },
    experiencePolicy: {
      enabled: agent?.experienceEnabled === true,
    },
    toolPolicy: {
      disabled: Array.isArray(config.tools?.disabled) ? [...config.tools.disabled] : [],
    },
    models: config.models || {},
  };
}

function resolveAgentForBus(engine, agentId) {
  if (!agentId) return { error: "agent_id_required" };
  if (typeof engine?.getAgent !== "function") return { error: "agent_lookup_unavailable" };
  const agent = engine.getAgent(agentId);
  if (!agent) return { error: "not_found" };
  return { agent };
}
