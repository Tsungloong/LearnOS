import { normalizeProviderAuthType } from '../../shared/provider-auth.ts';
import { capabilityKey } from '../media-protocols.ts';
import {
  defaultChatCapability,
  getModelId,
  getModelType,
  normalizeCredentialLane,
  normalizeUserMediaModels,
} from './normalization.ts';

/* eslint-disable @typescript-eslint/no-explicit-any -- provider contracts are runtime plugin data */

export type ProviderCatalogPorts = {
  getEntries: () => Map<string, any>;
  loadUserConfig: () => Record<string, any>;
  getAuthType: (providerId: string) => string;
  getCredentials: (providerId: string) => any;
};

/** Read-only provider projection with no cache or mutable state of its own. */
export class ProviderCatalog {
  readonly #ports: ProviderCatalogPorts;

  constructor(ports: ProviderCatalogPorts) {
    this.#ports = ports;
  }

  getAll() {
    return this.#ports.getEntries();
  }

  get(providerId) {
    const entries = this.#ports.getEntries();
    const direct = entries.get(providerId);
    if (direct?.isBuiltin) return direct;
    for (const entry of entries.values()) {
      if (entry.authJsonKey === providerId && entry.id !== providerId) return entry;
    }
    return direct || null;
  }

  getProviderCapabilities(providerId) {
    return this.get(providerId)?.capabilities || null;
  }

  resolveChatProvider(providerId) {
    const entry = this.get(providerId);
    if (!entry) return null;
    const chat = entry.capabilities?.chat || defaultChatCapability(entry.id);
    return {
      originalProviderId: providerId,
      providerId: chat.runtimeProviderId || entry.id,
      displayProviderId: chat.displayProviderId || chat.runtimeProviderId || entry.id,
      projection: chat.projection || 'models-json',
      allowListSource: chat.allowListSource || 'provider.models',
      entry,
    };
  }

  getChatProjection(providerId) {
    return this.resolveChatProvider(providerId)?.projection || 'models-json';
  }

  getChatModelIds(providerId) {
    const models = this.#ports.loadUserConfig()[providerId]?.models || [];
    return models
      .filter((model) => getModelType(providerId, model) === 'chat')
      .map(getModelId)
      .filter(Boolean);
  }

  getMediaModels(providerId, capability) {
    const entry = this.#ports.getEntries().get(providerId) || this.get(providerId);
    if (!entry) return [];
    const key = capabilityKey(capability);
    const declared = entry.capabilities?.media?.[key]?.models || [];
    const userConfig = this.#ports.loadUserConfig()[providerId] || {};
    const userModels = normalizeUserMediaModels(providerId, userConfig, capability, declared, entry);
    const byId = new Map();
    for (const model of declared) byId.set(model.id, model);
    for (const model of userModels) byId.set(model.id, { ...(byId.get(model.id) || {}), ...model });
    return [...byId.values()];
  }

  getMediaCredentialLanes(providerId, capability = 'image_generation') {
    const entry = this.#ports.getEntries().get(providerId) || this.get(providerId);
    if (!entry) return [];
    const key = capabilityKey(capability);
    const mediaCapability = entry.capabilities?.media?.[key] || {};
    const lanes = Array.isArray(mediaCapability.credentialLanes)
      ? mediaCapability.credentialLanes
        .map((lane) => normalizeCredentialLane(lane, providerId))
        .filter(Boolean)
      : [];
    if (lanes.length > 0) return lanes;
    return [{ id: providerId, providerId, label: entry.displayName || providerId }];
  }

  getMediaProviderCredentialStatus(providerId, capability = 'image_generation') {
    const entry = this.#ports.getEntries().get(providerId) || this.get(providerId);
    if (!entry) return { hasCredentials: false, unavailableReason: 'provider_not_found', lanes: [] };
    const lanes = this.getMediaCredentialLanes(providerId, capability);
    for (const lane of lanes) {
      const laneProviderId = lane.providerId || providerId;
      const authType = normalizeProviderAuthType(
        lane.authType || this.#ports.getAuthType(laneProviderId) || entry.authType,
      );
      if (authType === 'none') {
        return {
          hasCredentials: true,
          unavailableReason: null,
          activeLaneId: lane.id,
          activeProviderId: laneProviderId,
          lanes,
        };
      }
      const creds = this.#ports.getCredentials(laneProviderId);
      const hasHeaders = !!creds?.headers && Object.keys(creds.headers).length > 0;
      if (creds?.apiKey || hasHeaders) {
        return {
          hasCredentials: true,
          unavailableReason: null,
          activeLaneId: lane.id,
          activeProviderId: laneProviderId,
          lanes,
        };
      }
    }
    return { hasCredentials: false, unavailableReason: 'no_credentials', lanes };
  }

  getMediaProviders(capability) {
    const providers = [];
    for (const entry of this.#ports.getEntries().values()) {
      const models = this.getMediaModels(entry.id, capability);
      if (models.length === 0) continue;
      providers.push({
        providerId: entry.id,
        displayName: entry.displayName,
        authType: entry.authType,
        source: entry.source,
        runtime: entry.runtime || null,
        credentialLanes: this.getMediaCredentialLanes(entry.id, capability),
        models,
      });
    }
    return providers;
  }

  resolveMediaModel(ref) {
    const providerId = ref?.providerId || ref?.provider;
    const modelId = ref?.modelId || ref?.id || ref?.model;
    const capability = ref?.capability || 'image_generation';
    if (!providerId) throw new Error('Media provider required');
    if (!modelId) throw new Error('Media model required');
    const entry = this.#ports.getEntries().get(providerId) || this.get(providerId);
    if (!entry) throw new Error(`Media provider "${providerId}" not found`);
    const models = this.getMediaModels(providerId, capability);
    const model = models.find((item) => item.id === modelId || item.aliases?.includes?.(modelId));
    if (!model) throw new Error(`Media model "${providerId}/${modelId}" not found`);
    const key = capabilityKey(capability);
    const mediaCapability = entry.capabilities?.media?.[key] || {};
    const credentialLaneId = ref?.credentialLaneId || model.credentialLaneId;
    const credentialLane = credentialLaneId
      ? (mediaCapability.credentialLanes || []).find((lane) => lane.id === credentialLaneId)
      : null;
    if (credentialLaneId && !credentialLane) {
      throw new Error(`Credential lane "${credentialLaneId}" not found for provider "${providerId}"`);
    }
    return {
      capability,
      providerId,
      provider: entry,
      model,
      credentialLane: credentialLane || null,
      runtime: entry.runtime || null,
    };
  }

  getBatch(providerIds) {
    const result = new Map();
    for (const id of providerIds) {
      const entry = this.get(id);
      if (entry) result.set(id, entry);
    }
    return result;
  }

  getAllProvidersRaw() {
    return this.#ports.loadUserConfig();
  }
}
