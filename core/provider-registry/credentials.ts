import fs from 'fs';
import path from 'path';
import { fromRoot } from '../../shared/hana-root.ts';
import {
  normalizeProviderAuthType,
  normalizeProviderHeaders,
  providerCredentialAllowsMissingApiKey,
} from '../../shared/provider-auth.ts';

/* eslint-disable @typescript-eslint/no-explicit-any -- provider contracts are runtime plugin data */

const DEFAULT_MODELS = JSON.parse(
  fs.readFileSync(fromRoot('lib', 'default-models.json'), 'utf-8'),
);

export type ProviderCredentialPorts = {
  homePath: string;
  getAll: () => Map<string, any>;
  getEntry: (providerId: string) => any;
  getPlugin: (providerId: string) => any;
  loadUserConfig: () => Record<string, any>;
};

/** Owns auth.json caching and all credential projections. */
export class ProviderCredentialService {
  readonly #ports: ProviderCredentialPorts;
  #authJsonCache: Record<string, any> | null = null;
  #authJsonMtime = 0;

  constructor(ports: ProviderCredentialPorts) {
    this.#ports = ports;
  }

  getOAuthProviderIds() {
    return [...this.#ports.getAll().values()]
      .filter(entry => entry.authType === 'oauth')
      .map(entry => entry.id);
  }

  getAuthJsonKey(providerId: string) {
    return this.#ports.getEntry(providerId)?.authJsonKey || providerId;
  }

  getDefaultModels(providerId: string) {
    return DEFAULT_MODELS[providerId] || [];
  }

  isOAuth(providerId: string) {
    return this.#ports.getEntry(providerId)?.authType === 'oauth';
  }

  getAuthType(providerId: string) {
    return normalizeProviderAuthType(this.#ports.getEntry(providerId)?.authType);
  }

  allowsMissingApiKey(providerId: string, baseUrl = '') {
    return providerCredentialAllowsMissingApiKey({
      authType: this.getAuthType(providerId),
      baseUrl,
    });
  }

  getCredentials(providerId: string) {
    const userConfig = this.#ports.loadUserConfig();
    const entry = this.#ports.getEntry(providerId);
    const candidateIds = [];
    const addCandidate = (id) => {
      if (id && !candidateIds.includes(id)) candidateIds.push(id);
    };
    addCandidate(providerId);
    addCandidate(entry?.id);
    addCandidate(entry?.authJsonKey);

    const configId = candidateIds.find(id => Object.prototype.hasOwnProperty.call(userConfig, id));
    const userEntry = configId ? userConfig[configId] : null;
    const plugin = this.#ports.getPlugin(entry?.id || providerId);
    const authType = normalizeProviderAuthType(userEntry?.auth_type || entry?.authType || plugin?.authType);
    if (!userEntry && authType !== 'oauth') return null;

    let apiKey = userEntry?.api_key || '';
    let oauthBaseUrl = '';
    let oauthAccountId = '';
    if (!apiKey && authType === 'oauth') {
      const authJsonKey = entry?.authJsonKey || plugin?.authJsonKey || providerId;
      const oauth = this.readOAuthEntry(authJsonKey);
      apiKey = oauth.token;
      oauthBaseUrl = oauth.resourceUrl;
      oauthAccountId = oauth.accountId;
    }

    const headers = normalizeProviderHeaders(userEntry?.headers || entry?.headers || plugin?.headers);
    return {
      apiKey,
      baseUrl: userEntry?.base_url || oauthBaseUrl || entry?.baseUrl || plugin?.defaultBaseUrl || '',
      api: userEntry?.api || entry?.api || plugin?.defaultApi || '',
      ...(Object.keys(headers).length > 0 ? { headers } : {}),
      ...(oauthAccountId ? { accountId: oauthAccountId } : {}),
    };
  }

  readOAuthEntry(authJsonKey: string) {
    try {
      const authPath = path.join(this.#ports.homePath, 'auth.json');
      const mtime = fs.statSync(authPath).mtimeMs;
      if (!this.#authJsonCache || mtime !== this.#authJsonMtime) {
        this.#authJsonCache = JSON.parse(fs.readFileSync(authPath, 'utf-8'));
        this.#authJsonMtime = mtime;
      }
      const entry = this.#authJsonCache?.[authJsonKey];
      if (!entry) return { token: '', resourceUrl: '', accountId: '' };
      if (typeof entry === 'string') return { token: entry, resourceUrl: '', accountId: '' };
      const token = typeof entry.access === 'string'
        ? entry.access
        : typeof entry.apiKey === 'string'
          ? entry.apiKey
          : typeof entry.token === 'string' ? entry.token : '';
      return {
        token,
        resourceUrl: entry.resourceUrl || '',
        accountId: entry.accountId || '',
      };
    } catch {
      return { token: '', resourceUrl: '', accountId: '' };
    }
  }

  clearAuthCache() {
    this.#authJsonCache = null;
    this.#authJsonMtime = 0;
  }

  getProviderModels(providerId: string) {
    const models = this.#ports.loadUserConfig()[providerId]?.models;
    if (!Array.isArray(models)) return [];
    return models.map(model => (typeof model === 'object' ? model.id : model));
  }
}
