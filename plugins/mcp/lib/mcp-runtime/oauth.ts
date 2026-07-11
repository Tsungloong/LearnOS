import {
  createMcpOAuthAuthorization,
  exchangeMcpOAuthCode,
  refreshMcpOAuthToken,
} from '../mcp-oauth.ts';
import { OAUTH_REFRESH_LEEWAY_MS, stringOrEmpty } from './shared.ts';

type OAuthToken = {
  accessToken?: string;
  refreshToken?: string;
  expiresIn?: number;
  obtainedAt?: number;
  tokenEndpoint?: string;
  scope?: string;
  expiresAt?: number;
  [key: string]: unknown;
};

type OAuthConnector = {
  id: string;
  url?: string;
  authType?: string;
  authorizationToken?: string;
  oauthClientId?: string;
  oauthClientSecret?: string;
  clientIdSource?: string;
  oauth?: OAuthToken;
  [key: string]: unknown;
};

type OAuthConfig = {
  enabled: boolean;
  connectors: OAuthConnector[];
};

type OAuthSession = {
  state: string;
  connectorId: string;
  tokenEndpoint: string;
  redirectUri: string;
  clientId: string;
  clientSecret?: string;
  clientIdSource?: string;
  codeVerifier: string;
  resource?: string;
  status: 'pending' | 'done' | 'error';
  result?: { connectorId: string };
  error?: string;
  [key: string]: unknown;
};

export type McpOAuthPorts = {
  getConfig: () => OAuthConfig;
  saveConfig: (config: OAuthConfig) => OAuthConfig;
  stopConnector: (connectorId: string) => Promise<unknown>;
  getFetchImpl: () => typeof globalThis.fetch;
};

/**
 * Owns OAuth authorization sessions and refresh de-duplication state.
 *
 * The service deliberately depends on four narrow runtime ports instead of an
 * McpRuntime instance. Connector lifecycle and config storage remain owned by
 * the runtime; OAuth owns only its transient sessions and refresh promises.
 */
export class McpOAuthService {
  readonly #ports: McpOAuthPorts;
  readonly #sessions = new Map<string, OAuthSession>();
  readonly #refreshInFlight = new Map<string, Promise<string>>();

  constructor(ports: McpOAuthPorts) {
    this.#ports = ports;
  }

  dispose() {
    this.#sessions.clear();
    this.#refreshInFlight.clear();
  }

  async startOAuth(connectorId: string, redirectUri: string) {
    const connector = this.#findConnector(connectorId);
    const { url, session } = await createMcpOAuthAuthorization({
      connector,
      redirectUri,
      fetchImpl: this.#ports.getFetchImpl(),
    });
    this.#sessions.set(session.state, { status: 'pending', ...session });
    return { sessionId: session.state, url };
  }

  async completeOAuth({ state, code, error }) {
    const session = this.#sessions.get(state);
    if (!session) throw new Error('OAuth session not found');
    if (error) {
      session.status = 'error';
      session.error = error;
      return session;
    }
    try {
      const token = await exchangeMcpOAuthCode({
        tokenEndpoint: session.tokenEndpoint,
        code,
        redirectUri: session.redirectUri,
        clientId: session.clientId,
        clientSecret: session.clientSecret,
        codeVerifier: session.codeVerifier,
        resource: session.resource,
        fetchImpl: this.#ports.getFetchImpl(),
      });
      await this.saveConnectorOAuth(session.connectorId, token, {
        clientRegistration: {
          clientId: stringOrEmpty(session.clientId),
          clientSecret: stringOrEmpty(session.clientSecret),
          clientIdSource: stringOrEmpty(session.clientIdSource),
        },
      });
      session.status = 'done';
      session.result = { connectorId: session.connectorId };
      return session;
    } catch (caught) {
      session.status = 'error';
      session.error = caught instanceof Error ? caught.message : String(caught);
      throw caught;
    }
  }

  getOAuthStatus(sessionId: string) {
    const session = this.#sessions.get(sessionId);
    if (!session) return { status: 'missing' };
    if (session.status === 'done') return { status: 'done', result: session.result || null };
    if (session.status === 'error') return { status: 'error', error: session.error || 'OAuth failed' };
    return { status: 'pending' };
  }

  async saveConnectorOAuth(connectorId: string, token: OAuthToken, { clientRegistration = null } = {}) {
    this.writeConnectorOAuth(connectorId, token, clientRegistration);
    await this.#ports.stopConnector(connectorId);
    const connector = this.#findConnector(connectorId, ' after OAuth save');
    if (!stringOrEmpty(connector.oauth?.accessToken)) {
      throw new Error(`OAuth token was not persisted for MCP connector "${connectorId}"`);
    }
    return connector;
  }

  writeConnectorOAuth(connectorId: string, token: OAuthToken, clientRegistration = null) {
    const config = this.#ports.getConfig();
    const connector = this.#findConnectorIn(config, connectorId);
    connector.authType = 'oauth';
    connector.authorizationToken = '';
    if (clientRegistration?.clientId) {
      connector.oauthClientId = clientRegistration.clientId;
      connector.oauthClientSecret = clientRegistration.clientSecret || '';
      connector.clientIdSource = clientRegistration.clientIdSource || 'manual';
    }
    connector.oauth = {
      ...token,
      expiresAt: token.expiresIn ? token.obtainedAt + token.expiresIn * 1000 : 0,
    };
    return this.#ports.saveConfig(config);
  }

  async getValidToken(connectorId: string) {
    const connector = this.#getConnector(connectorId);
    const oauth = connector?.oauth || {};
    const accessToken = stringOrEmpty(oauth.accessToken);
    const refreshToken = stringOrEmpty(oauth.refreshToken);
    const expiresAt = Number(oauth.expiresAt || 0) || 0;
    const nearExpiry = expiresAt > 0 && Date.now() > expiresAt - OAUTH_REFRESH_LEEWAY_MS;
    if (!nearExpiry || !refreshToken) return accessToken;
    return this.refreshConnectorToken(connectorId);
  }

  async refreshIfPossible(connectorId: string) {
    const connector = this.#getConnector(connectorId);
    const refreshToken = stringOrEmpty(connector?.oauth?.refreshToken);
    if (!refreshToken) return '';
    return this.refreshConnectorToken(connectorId);
  }

  refreshConnectorToken(connectorId: string) {
    const inFlight = this.#refreshInFlight.get(connectorId);
    if (inFlight) return inFlight;
    const promise = this.#doRefreshConnectorToken(connectorId)
      .finally(() => {
        if (this.#refreshInFlight.get(connectorId) === promise) {
          this.#refreshInFlight.delete(connectorId);
        }
      });
    this.#refreshInFlight.set(connectorId, promise);
    return promise;
  }

  performConnectorTokenRefresh(connectorId: string) {
    return this.#doRefreshConnectorToken(connectorId);
  }

  async logoutOAuth(connectorId: string) {
    const config = this.#ports.getConfig();
    const connector = this.#findConnectorIn(config, connectorId);
    connector.oauth = {};
    connector.authorizationToken = '';
    const saved = this.#ports.saveConfig(config);
    await this.#ports.stopConnector(connectorId);
    return saved.connectors.find((item) => item.id === connectorId);
  }

  async #doRefreshConnectorToken(connectorId: string) {
    const connector = this.#findConnector(connectorId);
    const oauth = connector.oauth || {};
    const refreshToken = stringOrEmpty(oauth.refreshToken);
    if (!refreshToken) throw new Error(`MCP connector "${connectorId}" has no refresh token`);
    const token = await refreshMcpOAuthToken({
      tokenEndpoint: stringOrEmpty(oauth.tokenEndpoint),
      refreshToken,
      clientId: stringOrEmpty(connector.oauthClientId),
      clientSecret: stringOrEmpty(connector.oauthClientSecret),
      scope: stringOrEmpty(oauth.scope),
      resource: stringOrEmpty(connector.url),
      fetchImpl: this.#ports.getFetchImpl(),
    });
    this.writeConnectorOAuth(connectorId, token);
    return stringOrEmpty(token.accessToken);
  }

  #findConnector(connectorId: string, suffix = '') {
    return this.#findConnectorIn(this.#ports.getConfig(), connectorId, suffix);
  }

  #getConnector(connectorId: string) {
    return this.#ports.getConfig().connectors.find((item) => item.id === connectorId);
  }

  #findConnectorIn(config: OAuthConfig, connectorId: string, suffix = '') {
    const connector = config.connectors.find((item) => item.id === connectorId);
    if (!connector) throw new Error(`MCP connector "${connectorId}" not found${suffix}`);
    return connector;
  }
}
