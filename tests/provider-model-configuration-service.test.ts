import { describe, expect, it, vi } from 'vitest';
import {
  ProviderModelConfigurationService,
  type ProviderModelConfigurationPorts,
} from '../core/provider-registry/crud.ts';

/* eslint-disable @typescript-eslint/no-explicit-any -- test harness mirrors provider config data */

function createHarness(initialConfig: Record<string, any> = {}) {
  let storedConfig = structuredClone(initialConfig);
  const events: string[] = [];
  const saveUserConfig = vi.fn((config: Record<string, any>) => {
    events.push('save');
    storedConfig = structuredClone(config);
  });
  const invalidateEntries = vi.fn(() => events.push('invalidate'));
  const removeProvider = vi.fn();
  const ports: ProviderModelConfigurationPorts = {
    loadUserConfig: () => structuredClone(storedConfig),
    saveUserConfig,
    getEntry: providerId => ({ id: providerId }),
    getDefaultModels: () => [],
    getDeletedProviderIds: () => [],
    invalidateEntries,
    removeProvider,
  };
  const service = new ProviderModelConfigurationService(ports);
  return {
    service,
    events,
    invalidateEntries,
    removeProvider,
    saveUserConfig,
    getStoredConfig: () => storedConfig,
    replaceStoredConfig: (config: Record<string, any>) => { storedConfig = structuredClone(config); },
  };
}

describe('ProviderModelConfigurationService', () => {
  it('persists before invalidating and observes the latest Registry-owned snapshot', () => {
    const harness = createHarness({ demo: { models: ['model-a'] } });

    harness.service.addModel('demo', 'model-b');

    expect(harness.events).toEqual(['save', 'invalidate']);
    expect(harness.getStoredConfig().demo.models).toEqual(['model-a', 'model-b']);

    harness.replaceStoredConfig({ demo: { models: [{ id: 'image-a', type: 'image' }] } });
    expect(harness.service.getModelsByType('demo', 'image')).toEqual([
      { id: 'image-a', name: 'image-a', type: 'image' },
    ]);
  });

  it('does not persist or invalidate for a duplicate model', () => {
    const harness = createHarness({ demo: { models: ['model-a'] } });

    harness.service.addModel('demo', 'model-a');

    expect(harness.saveUserConfig).not.toHaveBeenCalled();
    expect(harness.invalidateEntries).not.toHaveBeenCalled();
  });

  it('does not invalidate entries when persistence fails', () => {
    const harness = createHarness({ demo: { models: [] } });
    harness.saveUserConfig.mockImplementationOnce(() => {
      harness.events.push('save-failed');
      throw new Error('disk full');
    });

    expect(() => harness.service.addModel('demo', 'model-a')).toThrow('disk full');
    expect(harness.events).toEqual(['save-failed']);
    expect(harness.invalidateEntries).not.toHaveBeenCalled();
  });

  it('uses explicit ports for default seeding, tombstones, and provider removal', () => {
    const harness = createHarness({});
    const service = new ProviderModelConfigurationService({
      loadUserConfig: () => structuredClone(harness.getStoredConfig()),
      saveUserConfig: harness.saveUserConfig,
      getEntry: providerId => ({ id: providerId }),
      getDefaultModels: () => ['default-a'],
      getDeletedProviderIds: () => ['demo', 'keep'],
      invalidateEntries: harness.invalidateEntries,
      removeProvider: harness.removeProvider,
    });

    service.saveProvider('demo', { seed_default_models: true, headers: { Authorization: 'x' } });
    service.removeProvider('demo');

    expect(harness.saveUserConfig).toHaveBeenCalledWith(
      expect.objectContaining({ demo: expect.objectContaining({ models: ['default-a'] }) }),
      { deletedProviders: ['keep'] },
    );
    expect(harness.removeProvider).toHaveBeenCalledWith('demo');
  });
});
