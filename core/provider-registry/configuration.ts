import path from 'path';
import YAML from 'js-yaml';
import { safeReadYAMLSync } from '../../shared/safe-fs.ts';
import { DELETED_PROVIDERS_KEY, normalizeDeletedProviders } from './normalization.ts';

/* eslint-disable @typescript-eslint/no-explicit-any -- provider contracts are runtime plugin data */

export type ProviderConfigurationPorts = {
  homePath: string;
  loadUserConfig: () => Record<string, any>;
  saveUserConfig: (config: Record<string, any>, meta?: any) => void;
  getPlugin: (providerId: string) => any;
  deleteEntry: (providerId: string) => void;
  setEntry: (providerId: string, entry: any) => void;
  mergePlugin: (plugin: any, config: any, isBuiltin: boolean) => any;
  reload: () => void;
};

/** Applies user provider configuration changes without owning Registry state. */
export class ProviderConfigurationService {
  readonly #ports: ProviderConfigurationPorts;

  constructor(ports: ProviderConfigurationPorts) {
    this.#ports = ports;
  }

  setUserConfig(providerId: string, overrides: Record<string, unknown>) {
    const userConfig = this.#ports.loadUserConfig();
    userConfig[providerId] = { ...(userConfig[providerId] || {}), ...overrides };
    this.#ports.saveUserConfig(userConfig);
    this.#ports.deleteEntry(providerId);
    const plugin = this.#ports.getPlugin(providerId);
    if (plugin) {
      this.#ports.setEntry(providerId, this.#ports.mergePlugin(plugin, userConfig[providerId], true));
    } else {
      this.#ports.reload();
    }
  }

  remove(providerId: string) {
    const userConfig = this.#ports.loadUserConfig();
    if (!Object.prototype.hasOwnProperty.call(userConfig, providerId)) return;
    delete userConfig[providerId];
    const existing = safeReadYAMLSync(
      path.join(this.#ports.homePath, 'added-models.yaml'),
      {},
      YAML,
    ) || {};
    const deletedProviders = normalizeDeletedProviders(existing[DELETED_PROVIDERS_KEY]);
    if (!deletedProviders.includes(providerId)) deletedProviders.push(providerId);
    this.#ports.saveUserConfig(userConfig, { deletedProviders });
    this.#ports.deleteEntry(providerId);
    const plugin = this.#ports.getPlugin(providerId);
    if (plugin) this.#ports.setEntry(providerId, this.#ports.mergePlugin(plugin, {}, true));
  }
}
