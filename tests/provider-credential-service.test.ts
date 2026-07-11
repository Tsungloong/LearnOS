import fs from 'fs';
import os from 'os';
import path from 'path';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { ProviderCredentialService } from '../core/provider-registry/credentials.ts';
import { ProviderConfigurationService } from '../core/provider-registry/configuration.ts';

const tempHomes: string[] = [];

function makeHome() {
  const home = fs.mkdtempSync(path.join(os.tmpdir(), 'provider-credential-boundary-'));
  tempHomes.push(home);
  return home;
}

afterEach(() => {
  for (const home of tempHomes.splice(0)) fs.rmSync(home, { recursive: true, force: true });
});

describe('ProviderCredentialService boundary', () => {
  it('owns auth.json cache invalidation instead of leaking cache fields to Registry', () => {
    const homePath = makeHome();
    const authPath = path.join(homePath, 'auth.json');
    fs.writeFileSync(authPath, JSON.stringify({ oauth: { access: 'token-1' } }));
    const readSpy = vi.spyOn(fs, 'readFileSync');
    const service = new ProviderCredentialService({
      homePath,
      getAll: () => new Map(),
      getEntry: () => null,
      getPlugin: () => null,
      loadUserConfig: () => ({}),
    });

    expect(service.readOAuthEntry('oauth').token).toBe('token-1');
    expect(service.readOAuthEntry('oauth').token).toBe('token-1');
    expect(readSpy.mock.calls.filter(([file]) => String(file) === authPath)).toHaveLength(1);

    service.clearAuthCache();
    expect(service.readOAuthEntry('oauth').token).toBe('token-1');
    expect(readSpy.mock.calls.filter(([file]) => String(file) === authPath)).toHaveLength(2);
    readSpy.mockRestore();
  });

  it('resolves OAuth aliases through declared entry, plugin, config and auth-file ports', () => {
    const homePath = makeHome();
    fs.writeFileSync(path.join(homePath, 'auth.json'), JSON.stringify({
      'openai-codex': {
        access: 'oauth-token',
        resourceUrl: 'https://chatgpt.com/backend-api',
        accountId: 'account-1',
      },
    }));
    const entry = {
      id: 'openai-codex-oauth',
      authJsonKey: 'openai-codex',
      authType: 'oauth',
      api: 'openai-codex-responses',
    };
    const service = new ProviderCredentialService({
      homePath,
      getAll: () => new Map([['openai-codex-oauth', entry]]),
      getEntry: () => entry,
      getPlugin: () => ({ authType: 'oauth' }),
      loadUserConfig: () => ({}),
    });

    expect(service.getCredentials('openai-codex')).toEqual({
      apiKey: 'oauth-token',
      baseUrl: 'https://chatgpt.com/backend-api',
      api: 'openai-codex-responses',
      accountId: 'account-1',
    });
  });
});

describe('ProviderConfigurationService boundary', () => {
  it('writes config through ports and rebuilds only the affected builtin entry', () => {
    const userConfig = { builtin: { base_url: 'https://old.example.com' } };
    const saveUserConfig = vi.fn();
    const deleteEntry = vi.fn();
    const setEntry = vi.fn();
    const reload = vi.fn();
    const plugin = { id: 'builtin', displayName: 'Builtin' };
    const mergePlugin = vi.fn((_plugin, config) => ({ id: 'builtin', baseUrl: config.base_url }));
    const service = new ProviderConfigurationService({
      homePath: makeHome(),
      loadUserConfig: () => userConfig,
      saveUserConfig,
      getPlugin: () => plugin,
      deleteEntry,
      setEntry,
      mergePlugin,
      reload,
    });

    service.setUserConfig('builtin', { base_url: 'https://new.example.com' });

    expect(saveUserConfig).toHaveBeenCalledWith(userConfig);
    expect(deleteEntry).toHaveBeenCalledWith('builtin');
    expect(setEntry).toHaveBeenCalledWith('builtin', {
      id: 'builtin',
      baseUrl: 'https://new.example.com',
    });
    expect(reload).not.toHaveBeenCalled();
  });
});
