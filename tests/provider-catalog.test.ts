import { describe, expect, it, vi } from 'vitest';
import { ProviderCatalog } from '../core/provider-registry/listing.ts';

function createCatalog({ entries, userConfig = {}, authType = 'api-key', credentials = null }) {
  let currentEntries = entries;
  const ports = {
    getEntries: vi.fn(() => currentEntries),
    loadUserConfig: vi.fn(() => userConfig),
    getAuthType: vi.fn(() => authType),
    getCredentials: vi.fn(() => credentials),
  };
  return {
    catalog: new ProviderCatalog(ports),
    ports,
    replaceEntries(next) {
      currentEntries = next;
    },
  };
}

describe('ProviderCatalog boundary', () => {
  it('always observes the registry-owned entry map instead of retaining a snapshot', () => {
    const first = new Map([['alpha', { id: 'alpha', displayName: 'Alpha', isBuiltin: true }]]);
    const { catalog, replaceEntries } = createCatalog({ entries: first });

    expect(catalog.get('alpha')?.displayName).toBe('Alpha');

    const replacement = new Map([['alpha', { id: 'alpha', displayName: 'Alpha 2', isBuiltin: true }]]);
    replaceEntries(replacement);

    expect(catalog.get('alpha')?.displayName).toBe('Alpha 2');
    expect(catalog.getAll()).toBe(replacement);
  });

  it('resolves an OAuth auth-store alias without mutating the source map', () => {
    const oauthEntry = {
      id: 'openai-codex-oauth',
      authJsonKey: 'openai-codex',
      displayName: 'OpenAI Codex',
      authType: 'oauth',
      isBuiltin: true,
    };
    const entries = new Map([['openai-codex-oauth', oauthEntry]]);
    const { catalog } = createCatalog({ entries });

    expect(catalog.get('openai-codex')).toBe(oauthEntry);
    expect(entries.has('openai-codex')).toBe(false);
  });

  it('derives media credential status only through credential ports', () => {
    const entry = {
      id: 'images',
      displayName: 'Images',
      authType: 'api-key',
      capabilities: {
        media: {
          imageGeneration: {
            models: [{ id: 'image-1', protocolId: 'openai-images' }],
            credentialLanes: [{ id: 'primary', providerId: 'image-auth' }],
          },
        },
      },
    };
    const { catalog, ports } = createCatalog({
      entries: new Map([['images', entry]]),
      credentials: { apiKey: 'configured' },
    });

    expect(catalog.getMediaProviderCredentialStatus('images')).toMatchObject({
      hasCredentials: true,
      activeLaneId: 'primary',
      activeProviderId: 'image-auth',
    });
    expect(ports.getAuthType).toHaveBeenCalledWith('image-auth');
    expect(ports.getCredentials).toHaveBeenCalledWith('image-auth');
  });
});
