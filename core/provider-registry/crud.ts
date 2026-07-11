import { lookupKnown } from '../../shared/known-models.ts';
import { normalizeProviderHeaders } from '../../shared/provider-auth.ts';
import { validateProviderModels } from '../../shared/provider-model-validation.ts';
import {
  normalizeModelProtocolCompat,
  normalizeVisionCapabilities,
} from '../../shared/model-capabilities.ts';
import { capabilityKey, inferMediaProtocolId } from '../media-protocols.ts';
import {
  THINKING_LEVEL_VALUES,
  getModelId,
  isPlainObject,
  mediaUserConfigKey,
  mergeModelMetadata,
  normalizeMediaModel,
  normalizeModelDefaults,
  omitUndefined,
  providerProtocolContext,
} from './normalization.ts';

/* eslint-disable @typescript-eslint/no-explicit-any -- provider contracts are runtime plugin data */

export type ProviderModelConfigurationPorts = {
  loadUserConfig: () => Record<string, any>;
  saveUserConfig: (config: Record<string, any>, meta?: any) => void;
  getEntry: (providerId: string) => any;
  getDefaultModels: (providerId: string) => any[];
  getDeletedProviderIds: () => string[];
  invalidateEntries: () => void;
  removeProvider: (providerId: string) => void;
};

/**
 * Controls model and media configuration changes without owning Registry state.
 * A mutation becomes visible only after persistence succeeds, then entries are invalidated.
 */
export class ProviderModelConfigurationService {
  readonly #ports: ProviderModelConfigurationPorts;

  constructor(ports: ProviderModelConfigurationPorts) {
    this.#ports = ports;
  }

  providerConfigIdForModelDefaults(providerId: string) {
    return this.#ports.getEntry(providerId)?.id || providerId;
  }

  getModelDefaultThinkingLevel(providerId: string, modelId: string) {
    if (!providerId || !modelId) return null;
    const userConfig = this.#ports.loadUserConfig();
    const entry = this.#ports.getEntry(providerId);
    const providerIds = [providerId, entry?.id, entry?.authJsonKey].filter(Boolean);
    for (const id of [...new Set(providerIds)]) {
      const level = userConfig[id]?.model_defaults?.[modelId]?.thinking_level;
      if (typeof level === 'string' && THINKING_LEVEL_VALUES.has(level)) return level;
    }
    return null;
  }

  setModelDefaultThinkingLevel(providerId: string, modelId: string, level: string) {
    if (!providerId || !modelId) {
      throw new Error('setModelDefaultThinkingLevel: providerId and modelId required');
    }
    if (typeof level !== 'string' || !THINKING_LEVEL_VALUES.has(level)) {
      throw new Error(`invalid thinking level: ${level}`);
    }
    const userConfig = this.#ports.loadUserConfig();
    const ownerProviderId = this.providerConfigIdForModelDefaults(providerId);
    if (!userConfig[ownerProviderId]) userConfig[ownerProviderId] = {};
    const defaults = isPlainObject(userConfig[ownerProviderId].model_defaults)
      ? userConfig[ownerProviderId].model_defaults
      : {};
    const existing = isPlainObject(defaults[modelId]) ? defaults[modelId] : {};
    defaults[modelId] = { ...existing, thinking_level: level };
    userConfig[ownerProviderId].model_defaults = normalizeModelDefaults(defaults);
    this.#commit(userConfig);
    return { provider: ownerProviderId, modelId, thinkingLevel: level };
  }

  addModel(providerId: string, model: any) {
    const userConfig = this.#ports.loadUserConfig();
    if (!userConfig[providerId]) userConfig[providerId] = {};
    if (!Array.isArray(userConfig[providerId].models)) userConfig[providerId].models = [];

    const newId = typeof model === 'object' ? model.id : model;
    const exists = userConfig[providerId].models.some(
      item => (typeof item === 'object' ? item.id : item) === newId,
    );
    if (exists) return;

    const nextModels = [...userConfig[providerId].models, model];
    validateProviderModels(providerId, nextModels, { baseUrl: userConfig[providerId].base_url });
    userConfig[providerId].models = nextModels;
    this.#commit(userConfig);
  }

  removeModel(providerId: string, modelId: string) {
    const userConfig = this.#ports.loadUserConfig();
    const provider = userConfig[providerId];
    if (!Array.isArray(provider?.models)) return;
    provider.models = provider.models.filter(
      item => (typeof item === 'object' ? item.id : item) !== modelId,
    );
    this.#commit(userConfig);
  }

  updateModelEntry(providerId: string, modelId: string, meta: any) {
    const userConfig = this.#ports.loadUserConfig();
    if (!userConfig[providerId]) userConfig[providerId] = {};
    if (!Array.isArray(userConfig[providerId].models)) userConfig[providerId].models = [];
    const provider = userConfig[providerId];
    const normalizedMeta = meta && typeof meta === 'object'
      && meta.vision !== undefined && meta.image === undefined
      ? { ...meta, image: meta.vision }
      : meta;
    const allowed = [
      'name', 'context', 'maxOutput', 'image', 'video', 'reasoning', 'type',
      'defaultThinkingLevel',
    ];
    const safe: any = {};
    for (const key of allowed) {
      if (normalizedMeta[key] !== undefined) safe[key] = normalizedMeta[key];
    }
    const compat = normalizeModelProtocolCompat(normalizedMeta?.compat);
    if (compat) safe.compat = compat;
    const visionCapabilities = normalizeVisionCapabilities(normalizedMeta?.visionCapabilities);
    if (visionCapabilities) safe.visionCapabilities = visionCapabilities;

    let found = false;
    const nextModels = provider.models.map((item) => {
      const id = typeof item === 'object' ? item.id : item;
      if (id !== modelId) return item;
      found = true;
      const base = typeof item === 'object' ? item : { id };
      if (base.vision !== undefined) {
        const cleaned = { ...base };
        delete cleaned.vision;
        return mergeModelMetadata(cleaned, safe);
      }
      return mergeModelMetadata(base, safe);
    });
    if (!found) nextModels.push({ id: modelId, ...safe });

    validateProviderModels(providerId, nextModels, { baseUrl: provider.base_url });
    provider.models = nextModels;
    this.#commit(userConfig);
  }

  ensureMediaConfig(userConfig: Record<string, any>, providerId: string, capability: string) {
    if (!userConfig[providerId]) userConfig[providerId] = {};
    const provider = userConfig[providerId];
    if (!isPlainObject(provider.media)) provider.media = {};
    const mediaKey = mediaUserConfigKey(capability);
    if (!isPlainObject(provider.media[mediaKey])) provider.media[mediaKey] = {};
    if (!Array.isArray(provider.media[mediaKey].models)) provider.media[mediaKey].models = [];
    return provider.media[mediaKey];
  }

  mediaModelFallback(providerId: string, capability: string, modelId: string) {
    const entry = this.#ports.getEntry(providerId);
    const key = capabilityKey(capability);
    const declared = entry?.capabilities?.media?.[key]?.models || [];
    return declared.find(model => model.id === modelId) || {
      protocolId: inferMediaProtocolId(
        providerId,
        capability,
        modelId,
        providerProtocolContext(entry),
      ) || entry?.runtime?.protocolId,
    };
  }

  addMediaModel(providerId: string, capability: string, model: any) {
    const userConfig = this.#ports.loadUserConfig();
    const modelId = getModelId(model);
    if (!modelId) throw new Error('media model id is required');
    const mediaConfig = this.ensureMediaConfig(userConfig, providerId, capability);
    if (mediaConfig.models.some(item => getModelId(item) === modelId)) return;

    const normalized = normalizeMediaModel(
      model,
      this.mediaModelFallback(providerId, capability, modelId),
    );
    if (!normalized?.protocolId) {
      throw new Error(`Media model "${providerId}/${modelId}" missing protocolId`);
    }
    mediaConfig.models = [...mediaConfig.models, normalized];
    this.#commit(userConfig);
  }

  updateMediaModelEntry(
    providerId: string,
    capability: string,
    modelId: string,
    patch: any,
  ) {
    if (!modelId) throw new Error('media model id is required');
    const userConfig = this.#ports.loadUserConfig();
    const mediaConfig = this.ensureMediaConfig(userConfig, providerId, capability);
    const fallback = this.mediaModelFallback(providerId, capability, modelId);
    const safePatch = omitUndefined(patch);
    let found = false;
    mediaConfig.models = mediaConfig.models.map((item) => {
      if (getModelId(item) !== modelId) return item;
      found = true;
      const base = typeof item === 'object' && item !== null ? item : { id: modelId };
      const normalized = normalizeMediaModel({ ...base, ...safePatch, id: modelId }, fallback);
      if (!normalized?.protocolId) {
        throw new Error(`Media model "${providerId}/${modelId}" missing protocolId`);
      }
      return normalized;
    });
    if (!found) {
      const normalized = normalizeMediaModel({ id: modelId, ...safePatch }, fallback);
      if (!normalized?.protocolId) {
        throw new Error(`Media model "${providerId}/${modelId}" missing protocolId`);
      }
      mediaConfig.models.push(normalized);
    }
    this.#commit(userConfig);
  }

  removeMediaModel(providerId: string, capability: string, modelId: string) {
    const userConfig = this.#ports.loadUserConfig();
    const mediaKey = mediaUserConfigKey(capability);
    const mediaConfig = userConfig[providerId]?.media?.[mediaKey];
    if (!Array.isArray(mediaConfig?.models)) return;
    mediaConfig.models = mediaConfig.models.filter(item => getModelId(item) !== modelId);
    this.#commit(userConfig);
  }

  saveProvider(providerId: string, data: any) {
    const userConfig = this.#ports.loadUserConfig();
    const { seed_default_models: seedDefaultModels, ...providerData } = data || {};
    if (Object.prototype.hasOwnProperty.call(providerData, 'headers')) {
      providerData.headers = normalizeProviderHeaders(providerData.headers);
    }
    const nextProvider = { ...(userConfig[providerId] || {}), ...providerData };
    if (seedDefaultModels && (!Array.isArray(nextProvider.models) || nextProvider.models.length === 0)) {
      const defaults = this.#ports.getDefaultModels(providerId);
      if (defaults.length > 0) nextProvider.models = [...defaults];
    }

    validateProviderModels(providerId, nextProvider.models, { baseUrl: nextProvider.base_url });
    userConfig[providerId] = nextProvider;
    const deletedProviders = this.#ports.getDeletedProviderIds().filter(id => id !== providerId);
    this.#commit(userConfig, { deletedProviders });
  }

  removeProvider(providerId: string) {
    return this.#ports.removeProvider(providerId);
  }

  getModelsByType(providerId: string, type: string) {
    const models = this.#ports.loadUserConfig()[providerId]?.models || [];
    const results: any[] = [];
    for (const model of models) {
      const isObject = typeof model === 'object' && model !== null;
      const id = isObject ? model.id : model;
      if (!id) continue;
      const known = lookupKnown(providerId, id);
      const resolvedType = (isObject && model.type) || known?.type || 'chat';
      if (resolvedType !== type) continue;
      results.push({
        id,
        name: (isObject && model.name) || known?.name || id,
        type: resolvedType,
      });
    }
    return results;
  }

  getAllModelsByType(type: string) {
    const userConfig = this.#ports.loadUserConfig();
    const results: any[] = [];
    for (const providerId of Object.keys(userConfig)) {
      for (const entry of this.#modelsByType(userConfig, providerId, type)) {
        results.push({ ...entry, provider: providerId });
      }
    }
    return results;
  }

  #modelsByType(userConfig: Record<string, any>, providerId: string, type: string) {
    const models = userConfig[providerId]?.models || [];
    return models.flatMap((model) => {
      const isObject = typeof model === 'object' && model !== null;
      const id = isObject ? model.id : model;
      if (!id) return [];
      const known = lookupKnown(providerId, id);
      const resolvedType = (isObject && model.type) || known?.type || 'chat';
      if (resolvedType !== type) return [];
      return [{ id, name: (isObject && model.name) || known?.name || id, type: resolvedType }];
    });
  }

  #commit(userConfig: Record<string, any>, meta?: any) {
    this.#ports.saveUserConfig(userConfig, meta);
    this.#ports.invalidateEntries();
  }
}
