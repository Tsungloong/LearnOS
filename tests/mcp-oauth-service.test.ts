import { beforeEach, describe, expect, it, vi } from 'vitest';

const oauthHelpers = vi.hoisted(() => ({
  createMcpOAuthAuthorization: vi.fn(),
  exchangeMcpOAuthCode: vi.fn(),
  refreshMcpOAuthToken: vi.fn(),
}));

vi.mock('../plugins/mcp/lib/mcp-oauth.ts', () => oauthHelpers);

import { McpOAuthService } from '../plugins/mcp/lib/mcp-runtime/oauth.ts';

const REDIRECT_URI = 'http://127.0.0.1:3210/api/plugins/mcp/oauth/callback';

function makeHarness(connector: Record<string, unknown> = {}) {
  let config = {
    enabled: true,
    connectors: [{
      id: 'notion',
      name: 'Notion',
      url: 'https://mcp.example.com/mcp',
      authType: 'oauth',
      oauthClientId: 'client-id',
      ...connector,
    }],
  };
  const stopConnector = vi.fn(async () => undefined);
  const saveConfig = vi.fn((next) => {
    config = next;
    return config;
  });
  const fetchImpl = vi.fn();
  const service = new McpOAuthService({
    getConfig: () => config,
    saveConfig,
    stopConnector,
    getFetchImpl: () => fetchImpl as unknown as typeof globalThis.fetch,
  });
  return {
    service,
    saveConfig,
    stopConnector,
    fetchImpl,
    getConfig: () => config,
  };
}

function pendingSession() {
  return {
    state: 'state-1',
    connectorId: 'notion',
    connectorUrl: 'https://mcp.example.com/mcp',
    clientId: 'dcr-client',
    clientSecret: 'dcr-secret',
    clientIdSource: 'dcr',
    redirectUri: REDIRECT_URI,
    codeVerifier: 'verifier-1',
    tokenEndpoint: 'https://auth.example.com/token',
    scope: 'files:read offline_access',
    resource: 'https://mcp.example.com/mcp',
  };
}

describe('McpOAuthService boundary', () => {
  beforeEach(() => {
    vi.clearAllMocks();
  });

  it('owns pending authorization state and clears it on dispose', async () => {
    oauthHelpers.createMcpOAuthAuthorization.mockResolvedValue({
      url: 'https://auth.example.com/authorize',
      session: pendingSession(),
    });
    const { service, fetchImpl } = makeHarness();

    const started = await service.startOAuth('notion', REDIRECT_URI);

    expect(started).toEqual({
      sessionId: 'state-1',
      url: 'https://auth.example.com/authorize',
    });
    expect(service.getOAuthStatus('state-1')).toEqual({ status: 'pending' });
    expect(oauthHelpers.createMcpOAuthAuthorization).toHaveBeenCalledWith(expect.objectContaining({
      connector: expect.objectContaining({ id: 'notion' }),
      redirectUri: REDIRECT_URI,
      fetchImpl,
    }));

    service.dispose();

    expect(service.getOAuthStatus('state-1')).toEqual({ status: 'missing' });
  });

  it('persists authorization products through config and lifecycle ports', async () => {
    oauthHelpers.createMcpOAuthAuthorization.mockResolvedValue({
      url: 'https://auth.example.com/authorize',
      session: pendingSession(),
    });
    oauthHelpers.exchangeMcpOAuthCode.mockResolvedValue({
      accessToken: 'access-1',
      refreshToken: 'refresh-1',
      expiresIn: 3600,
      obtainedAt: 1_000,
      tokenEndpoint: 'https://auth.example.com/token',
    });
    const { service, saveConfig, stopConnector, getConfig } = makeHarness({ oauthClientId: '' });
    await service.startOAuth('notion', REDIRECT_URI);

    await service.completeOAuth({ state: 'state-1', code: 'code-1', error: '' });

    const saved = getConfig().connectors[0];
    expect(saved).toMatchObject({
      oauthClientId: 'dcr-client',
      oauthClientSecret: 'dcr-secret',
      clientIdSource: 'dcr',
      oauth: {
        accessToken: 'access-1',
        refreshToken: 'refresh-1',
        expiresAt: 3_601_000,
      },
    });
    expect(saveConfig).toHaveBeenCalledTimes(1);
    expect(stopConnector).toHaveBeenCalledWith('notion');
    expect(service.getOAuthStatus('state-1')).toEqual({
      status: 'done',
      result: { connectorId: 'notion' },
    });
  });

  it('owns refresh de-duplication and releases it after settlement', async () => {
    let resolveFirstRefresh;
    oauthHelpers.refreshMcpOAuthToken.mockImplementationOnce(() => new Promise((resolve) => {
      resolveFirstRefresh = () => resolve({
        accessToken: 'access-2',
        refreshToken: 'refresh-2',
        expiresIn: 3600,
        obtainedAt: Date.now(),
      });
    }));
    const { service } = makeHarness({
      oauth: {
        accessToken: 'access-1',
        refreshToken: 'refresh-1',
        tokenEndpoint: 'https://auth.example.com/token',
        expiresAt: Date.now() + 10_000,
      },
    });

    const first = service.getValidToken('notion');
    const second = service.getValidToken('notion');
    const third = service.refreshIfPossible('notion');
    resolveFirstRefresh();

    await expect(Promise.all([first, second, third])).resolves.toEqual([
      'access-2',
      'access-2',
      'access-2',
    ]);
    expect(oauthHelpers.refreshMcpOAuthToken).toHaveBeenCalledTimes(1);

    oauthHelpers.refreshMcpOAuthToken.mockResolvedValueOnce({
      accessToken: 'access-3',
      refreshToken: 'refresh-3',
      expiresIn: 3600,
      obtainedAt: Date.now(),
    });
    await expect(service.refreshIfPossible('notion')).resolves.toBe('access-3');
    expect(oauthHelpers.refreshMcpOAuthToken).toHaveBeenCalledTimes(2);
  });

  it('keeps missing connectors non-fatal at token lookup boundaries', async () => {
    const { service } = makeHarness();

    await expect(service.getValidToken('missing')).resolves.toBe('');
    await expect(service.refreshIfPossible('missing')).resolves.toBe('');
    expect(oauthHelpers.refreshMcpOAuthToken).not.toHaveBeenCalled();
  });
});
