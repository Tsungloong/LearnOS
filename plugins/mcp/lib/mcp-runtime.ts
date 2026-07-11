import fs from "node:fs";
import {
  RECONNECT_INITIAL_DELAY_MS,
  RECONNECT_MAX_DELAY_MS,
  RECONNECT_GROW_FACTOR,
  RECONNECT_MAX_ATTEMPTS,
  STATUS_CONNECTING,
  STATUS_RECONNECTING,
  STATUS_FAILED,
  STATUS_NEEDS_AUTH,
  MCP_CONNECTORS_STATUS_TOOL_NAME,
  normalizeTool,
  normalizeConnector,
  toMcpToolId,
  normalizeMcpConfig,
  normalizeAgentMcpConfig,
  isMcpToolEnabledForAgentConfig,
  createMcpConnectorsStatusToolDefinition,
  createMcpToolDefinition,
  isAuthError,
  createDefaultClient,
  validateConnector,
  uniqueConnectorId,
  connectorClientFingerprint,
  publicConnector,
  unmaskConnectorPatch,
} from "./mcp-runtime/shared.ts";
import { McpOAuthService } from "./mcp-runtime/oauth.ts";
import { McpSettingsService } from "./mcp-runtime/settings.ts";

export {
  MCP_CONNECTORS_STATUS_TOOL_NAME,
  createMcpConnectorsStatusToolDefinition,
  createMcpToolDefinition,
  isMcpToolEnabledForAgentConfig,
  normalizeMcpConfig,
  toMcpToolId,
};

export class McpRuntime {
  declare Client: any;
  declare clientErrors: any;
  declare clientFactory: any;
  declare clients: any;
  declare connectorStatus: any;
  declare ctx: any;
  declare desiredStates: any;
  declare establishing: any;
  declare fetchImpl: any;
  declare private oauthService: McpOAuthService;
  declare private settingsService: McpSettingsService;
  declare reconnectState: any;
  declare toolDisposers: any;
  constructor(ctx, { Client = null, clientFactory = null, fetchImpl = globalThis.fetch } = {}) {
    this.ctx = ctx;
    this.Client = Client;
    this.fetchImpl = fetchImpl;
    this.clientFactory = clientFactory || ((connector, opts) => (
      this.Client ? new this.Client(connector, opts) : createDefaultClient(connector, opts)
    ));
    this.clients = new Map();
    this.clientErrors = new Map();
    // Explicit per-connector intent. The single source of truth for "does the
    // user want this connector running?" — never inferred from clients.has(id).
    // Only desiredStates.get(id) === "running" permits auto-reconnect.
    this.desiredStates = new Map();
    // Runtime-only transient status overrides (connecting/reconnecting/failed/
    // needs-auth). Absent entry => derive running/stopped from the live client.
    this.connectorStatus = new Map();
    // In-flight backoff bookkeeping: { attempts, timer } keyed by connector id.
    this.reconnectState = new Map();
    // Connector ids whose client is currently in its start()/initialize phase.
    // While establishing, the start() promise (and its catch) is the single
    // authoritative writer; a transport's onClose firing during this window is
    // ignored so a death never gets handled twice (rejected promise + close).
    this.establishing = new Set();
    this.toolDisposers = [];
    this.oauthService = new McpOAuthService({
      getConfig: () => this.getConfig(),
      saveConfig: (config) => this.saveConfig(config),
      stopConnector: (connectorId) => this.stopConnector(connectorId),
      getFetchImpl: () => this.fetchImpl,
    });
    this.settingsService = new McpSettingsService({
      getConfig: () => this.getConfig(),
      setEnabled: (enabled) => this.setEnabled(enabled),
      addConnector: (input) => this.addConnector(input),
      updateConnector: (connectorId, patch) => this.updateConnector(connectorId, patch),
      removeConnector: (connectorId) => this.removeConnector(connectorId),
      startConnector: (connectorId) => this.startConnector(connectorId),
      stopConnector: (connectorId) => this.stopConnector(connectorId),
      refreshTools: (connectorId) => this.refreshTools(connectorId),
      updateAgentMcpConnector: (agentId, connectorId, patch) => (
        this.updateAgentMcpConnector(agentId, connectorId, patch)
      ),
    });
  }

  async load() {
    fs.mkdirSync(this.ctx.dataDir, { recursive: true });
    this.registerCachedTools();
    const config = this.getConfig();
    if (config.enabled) {
      for (const connector of config.connectors.filter((s) => s.autoStart)) {
        this.startConnector(connector.id).catch((err) => {
          this.ctx.log.warn(`auto-start failed for ${connector.id}: ${err.message}`);
        });
      }
    }
  }

  async dispose() {
    for (const dispose of this.toolDisposers.splice(0)) {
      try { dispose(); } catch {}
    }
    // Stop trying to reconnect anything: a runtime teardown is a deliberate
    // close, so flip every connector's intent to stopped first.
    for (const id of this.reconnectState.keys()) {
      const state = this.reconnectState.get(id);
      if (state?.timer) clearTimeout(state.timer);
    }
    this.reconnectState.clear();
    for (const id of this.clients.keys()) {
      this.desiredStates.set(id, "stopped");
    }
    for (const client of this.clients.values()) {
      await client.stop().catch(() => {});
    }
    this.clients.clear();
    this.clientErrors.clear();
    this.connectorStatus.clear();
    this.desiredStates.clear();
    this.oauthService.dispose();
  }

  getConfig() {
    return normalizeMcpConfig(this.ctx.config.get("mcp"));
  }

  saveConfig(config) {
    const normalized = normalizeMcpConfig(config);
    this.ctx.config.set("mcp", {
      enabled: normalized.enabled,
      connectors: normalized.connectors,
    });
    return normalized;
  }

  getState(agentConfig = null) {
    const config = this.getConfig();
    const connectors = config.connectors.map((connector) => publicConnector({
      connector,
      status: this.connectorStatusFor(connector.id),
      error: this.clientErrors.get(connector.id) || "",
    }));
    return {
      enabled: config.enabled,
      connectors,
      servers: connectors,
      agentConfig: normalizeAgentMcpConfig(agentConfig),
    };
  }

  // Single status derivation: a transient runtime override (connecting/
  // reconnecting/failed/needs-auth) wins; otherwise read liveness off the
  // owning client. Never sourced from anywhere else.
  connectorStatusFor(id) {
    const override = this.connectorStatus.get(id);
    if (override) return override;
    return this.clients.get(id)?.running ? "running" : "stopped";
  }

  async setEnabled(enabled) {
    const config = this.getConfig();
    config.enabled = enabled === true;
    const saved = this.saveConfig(config);
    if (!saved.enabled) {
      for (const connector of saved.connectors) {
        await this.stopConnector(connector.id);
      }
    }
    this.registerCachedTools();
    return saved;
  }

  addConnector(input) {
    const config = this.getConfig();
    const id = uniqueConnectorId(config.connectors, input?.id || input?.name || input?.url || input?.command || "connector");
    const connector = normalizeConnector({ ...input, id }, id);
    validateConnector(connector);
    config.connectors.push(connector);
    const saved = this.saveConfig(config);
    this.registerCachedTools();
    return saved.connectors.find((s) => s.id === id);
  }

  addServer(input) {
    return this.addConnector(input);
  }

  async updateConnector(id, patch) {
    const config = this.getConfig();
    const index = config.connectors.findIndex((s) => s.id === id);
    if (index === -1) throw new Error(`MCP connector "${id}" not found`);
    const existing = config.connectors[index];
    const unmaskedPatch = unmaskConnectorPatch(existing, patch || {});
    const next = normalizeConnector({ ...existing, ...unmaskedPatch, id: existing.id, tools: patch?.tools || existing.tools }, existing.id);
    validateConnector(next);
    const changedClient = connectorClientFingerprint(next) !== connectorClientFingerprint(existing);
    config.connectors[index] = next;
    const saved = this.saveConfig(config);
    if (changedClient) await this.stopConnector(id);
    this.clientErrors.delete(id);
    this.registerCachedTools();
    return saved.connectors[index];
  }

  async updateServer(id, patch) {
    return this.updateConnector(id, patch);
  }

  async removeConnector(id) {
    await this.stopConnector(id);
    const config = this.getConfig();
    config.connectors = config.connectors.filter((s) => s.id !== id);
    const saved = this.saveConfig(config);
    this.registerCachedTools();
    return saved;
  }

  async removeServer(id) {
    return this.removeConnector(id);
  }

  async startConnector(id) {
    const config = this.getConfig();
    if (!config.enabled) throw new Error("MCP connectors are disabled globally");
    const connector = config.connectors.find((s) => s.id === id);
    if (!connector) throw new Error(`MCP connector "${id}" not found`);
    // Record intent up front: a manual/auto start means the user wants this
    // connector running, which is what later authorizes auto-reconnect.
    this.desiredStates.set(id, "running");
    // A fresh start cancels any pending backoff from a prior death.
    this._cancelReconnect(id);
    const existing = this.clients.get(id);
    if (existing?.running) {
      this.connectorStatus.delete(id);
      return connector;
    }

    const client = this._createClient(connector);
    this.clients.set(id, client);
    this.clientErrors.delete(id);
    this.connectorStatus.set(id, STATUS_CONNECTING);
    this.establishing.add(id);
    try {
      await client.start();
      await this.refreshTools(id);
      this.connectorStatus.delete(id);
      return this.getConfig().connectors.find((s) => s.id === id);
    } catch (err) {
      this.clients.delete(id);
      this.clientErrors.set(id, err.message || "MCP connector failed to start");
      this.connectorStatus.delete(id);
      await client.stop().catch(() => {});
      throw err;
    } finally {
      this.establishing.delete(id);
    }
  }

  // Build a client wired to report unexpected disconnects back to this runtime.
  // The onClose handler closes over the connector id so the reconnect decision
  // is always made against that connector's own desiredState (ownership unique).
  // It also captures the client instance: only the connector's *current* client
  // may drive a close, so a late event from an already-replaced client (e.g. a
  // stdio exit racing a successful reconnect) is harmlessly ignored.
  _createClient(connector) {
    const id = connector.id;
    const holder: any = {};
    holder.client = this.clientFactory(connector, {
      log: this.ctx.log,
      fetchImpl: this.fetchImpl,
      // OAuth self-heal seams (#1286 ③a, 方案 A). The client holds a connector
      // snapshot, so a refresh written to config never reaches it; these
      // callbacks let the client pull the freshest token per request and force a
      // refresh on a 401, all keyed to this connector's id (ownership unique).
      getAuthToken: () => this.getValidToken(id),
      refreshAuthToken: () => this.refreshIfPossible(id),
      onClose: (info) => {
        // Stale client (already replaced) or a death during the start phase
        // (owned by the start() promise) — ignore; otherwise handle the close.
        if (this.clients.get(id) !== holder.client) return;
        if (this.establishing.has(id)) return;
        this._onClientClose(id, info || {});
      },
    });
    return holder.client;
  }

  async startServer(id) {
    return this.startConnector(id);
  }

  async stopConnector(id) {
    // Intent first: mark stopped and tear down any pending reconnect *before*
    // touching the client, so a close event racing in during stop() can never
    // resurrect a connector the user just asked to stop.
    this.desiredStates.set(id, "stopped");
    this._cancelReconnect(id);
    this.connectorStatus.delete(id);
    const client = this.clients.get(id);
    if (!client) return;
    this.clients.delete(id);
    this.clientErrors.delete(id);
    await client.stop();
  }

  async stopServer(id) {
    return this.stopConnector(id);
  }

  // ── Auto-reconnect ────────────────────────────────────────────────────────
  // A transport reported that a connection died. `expected` distinguishes a
  // deliberate stop() (do nothing) from an unexpected disconnect (maybe
  // reconnect). All reconnect decisions are gated on explicit intent, never on
  // whether a client happens to be in the map.

  _onClientClose(id, info) {
    if (info.expected) return; // deliberate stop/teardown — honour the user.

    // Auth-terminal close (401/403, or a dead refresh token's invalid_grant): the
    // connection is dead and re-trying with the same invalid credentials would
    // just fail again. Mark needs-auth and stop here; the OAuth self-heal / manual
    // re-auth consumes this state. We do NOT silently swallow the failure — the
    // error stays recorded and surfaced via getState.
    if (info.needsAuth) {
      // Auth loss is terminal for automatic recovery: retrying with the same
      // invalid credentials just fails again. Cancel any in-flight backoff first
      // so a previously-armed reconnect timer can't overwrite needs-auth, then
      // mark the state for the OAuth self-heal / manual re-auth to consume.
      this._cancelReconnect(id);
      this._markDeadClient(id, info.reason || "authentication required");
      // "Needs re-auth" is a credential fact, orthogonal to the keepalive
      // (autoReconnect) preference: report it whenever the connector is still a
      // going concern (desired-running, present, globally enabled), even when
      // autoReconnect is off — otherwise that connector would silently fall to
      // "stopped" and the user would never be told to re-authorize. This matches
      // the reconnect-attempt path, which also marks needs-auth unconditionally.
      if (this._isDesiredLiveConnector(id)) {
        this.connectorStatus.set(id, STATUS_NEEDS_AUTH);
      } else {
        // The user already stopped / removed / globally-disabled this connector:
        // there is nothing to re-auth into, so leave no stale transient override.
        this.connectorStatus.delete(id);
      }
      return;
    }

    this._markDeadClient(id, info.reason || "connection lost");
    if (!this._canAutoReconnect(id)) {
      // Reconnect not permitted (manual stop, global disable, autoReconnect off,
      // or connector removed). Leave it stopped — do not resurrect.
      this.connectorStatus.delete(id);
      return;
    }
    this._scheduleReconnect(id);
  }

  // Record the error and drop the dead client so callTool fails fast, but keep
  // the transient status override (set by the caller) driving the public view.
  _markDeadClient(id, reason) {
    const dead = this.clients.get(id);
    if (dead) {
      this.clients.delete(id);
      dead.stop?.().catch?.(() => {});
    }
    this.clientErrors.set(id, reason);
  }

  // Is this connector still one the user wants live, and that still exists and is
  // globally enabled? These are the intent gates that say "this connector is a
  // going concern" — independent of the keepalive (autoReconnect) preference.
  // A needs-auth credential fact is reported whenever this holds, even when
  // autoReconnect is off (re-auth is orthogonal to retry-on-drop).
  _isDesiredLiveConnector(id) {
    if (this.desiredStates.get(id) !== "running") return false;
    const config = this.getConfig();
    if (!config.enabled) return false;
    return config.connectors.some((s) => s.id === id);
  }

  // Reconnect is permitted only when ALL intent gates agree. This is the red
  // line: a single false here means the connector stays down. It layers the
  // keepalive opt-out (autoReconnect) on top of the going-concern gates.
  _canAutoReconnect(id) {
    if (!this._isDesiredLiveConnector(id)) return false;
    const connector = this.getConfig().connectors.find((s) => s.id === id);
    return connector?.autoReconnect !== false;
  }

  _scheduleReconnect(id) {
    const prior = this.reconnectState.get(id);
    const attempts = prior?.attempts || 0;
    if (prior?.timer) clearTimeout(prior.timer);
    const delay = Math.min(
      RECONNECT_INITIAL_DELAY_MS * RECONNECT_GROW_FACTOR ** attempts,
      RECONNECT_MAX_DELAY_MS,
    );
    this.connectorStatus.set(id, STATUS_RECONNECTING);
    const timer = setTimeout(() => {
      this._attemptReconnect(id).catch((err) => {
        this.ctx.log.warn?.(`mcp reconnect crashed for ${id}: ${err?.message || err}`);
      });
    }, delay);
    // Don't let a pending reconnect keep the process alive.
    timer.unref?.();
    this.reconnectState.set(id, { attempts, timer });
  }

  async _attemptReconnect(id) {
    // Re-check intent at fire time: the user may have stopped or disabled while
    // the backoff timer was pending.
    if (!this._canAutoReconnect(id)) {
      this._cancelReconnect(id);
      this.connectorStatus.delete(id);
      return;
    }
    const connector = this.getConfig().connectors.find((s) => s.id === id);
    const attempt = (this.reconnectState.get(id)?.attempts || 0) + 1;

    const client = this._createClient(connector);
    this.clients.set(id, client);
    this.connectorStatus.set(id, STATUS_RECONNECTING);
    // While establishing, this attempt's promise is the single authoritative
    // writer; the client's onClose is suppressed so a death during start can't
    // be handled twice (rejected promise + close event).
    this.establishing.add(id);
    try {
      await client.start();
      await this.refreshTools(id);
      // Success: live again. Clear transient state and the error, reset backoff.
      this.clientErrors.delete(id);
      this.connectorStatus.delete(id);
      this.reconnectState.delete(id);
    } catch (err) {
      this.clients.delete(id);
      await client.stop().catch(() => {});
      this.clientErrors.set(id, err?.message || "MCP reconnect failed");
      // Auth error during reconnect (token expired while the connection was
      // down): retrying with the same credentials is futile. Short-circuit to
      // needs-auth — do NOT count it as a generic failure or keep backing off.
      // The OAuth self-heal / manual re-auth consumes this; the error is kept.
      if (isAuthError(err)) {
        this._cancelReconnect(id);
        this.connectorStatus.set(id, STATUS_NEEDS_AUTH);
        return;
      }
      if (attempt >= RECONNECT_MAX_ATTEMPTS) {
        // Exhausted the budget — give up and wait for a manual start.
        this.reconnectState.delete(id);
        this.connectorStatus.set(id, STATUS_FAILED);
        this.ctx.log.warn?.(`mcp connector ${id} failed to reconnect after ${attempt} attempts`);
        return;
      }
      // Still re-checking intent before scheduling the next attempt.
      if (!this._canAutoReconnect(id)) {
        this._cancelReconnect(id);
        this.connectorStatus.delete(id);
        return;
      }
      this.reconnectState.set(id, { attempts: attempt, timer: null });
      this._scheduleReconnect(id);
    } finally {
      this.establishing.delete(id);
    }
  }

  _cancelReconnect(id) {
    const state = this.reconnectState.get(id);
    if (state?.timer) clearTimeout(state.timer);
    this.reconnectState.delete(id);
  }

  async refreshTools(id) {
    const client = this.clients.get(id);
    if (!client?.running) throw new Error(`MCP connector "${id}" is not running`);
    const tools = await client.listTools();
    const config = this.getConfig();
    const connector = config.connectors.find((s) => s.id === id);
    if (!connector) throw new Error(`MCP connector "${id}" not found`);
    connector.tools = tools.map(normalizeTool).filter(Boolean);
    this.saveConfig(config);
    this.registerCachedTools();
    return connector.tools;
  }

  async callTool(connectorId, toolName, args) {
    const config = this.getConfig();
    if (!config.enabled) throw new Error("MCP connectors are disabled globally");
    const client = this.clients.get(connectorId);
    if (!client?.running) throw new Error(`MCP connector "${connectorId}" is not running`);
    return client.callTool(toolName, args);
  }

  registerCachedTools() {
    for (const dispose of this.toolDisposers.splice(0)) {
      try { dispose(); } catch {}
    }
    const statusDefinition = createMcpConnectorsStatusToolDefinition({
      getState: () => this.getState(),
      getGlobalEnabled: () => this.getConfig().enabled,
    });
    this.toolDisposers.push(this.ctx.registerTool(statusDefinition));
    const config = this.getConfig();
    for (const connector of config.connectors) {
      for (const tool of connector.tools || []) {
        const definition = createMcpToolDefinition({
          connectorId: connector.id,
          serverId: connector.id,
          toolName: tool.name,
          description: tool.description || `${connector.name}: ${tool.title || tool.name}`,
          inputSchema: tool.inputSchema,
          getGlobalEnabled: () => this.getConfig().enabled,
          getAgentConfig: (agentId) => this.getAgentConfig(agentId),
          callTool: (connectorId, toolName, args) => this.callTool(connectorId, toolName, args),
        });
        this.toolDisposers.push(this.ctx.registerTool(definition));
      }
    }
  }

  async getAgentConfig(agentId) {
    if (!agentId || !this.ctx.bus?.request) return {};
    const result = await this.ctx.bus.request("agent:config", { agentId });
    if (result?.error) throw new Error(result.error);
    return result?.config || {};
  }

  async updateAgentMcpConnector(agentId, connectorId, patch) {
    if (!agentId) throw new Error("agentId is required");
    const current = await this.getAgentConfig(agentId);
    const existingMcp = current.mcp && typeof current.mcp === "object" ? current.mcp : {};
    const normalizedMcp = normalizeAgentMcpConfig(current);
    const connectors = normalizedMcp.connectors && typeof normalizedMcp.connectors === "object"
      ? { ...normalizedMcp.connectors }
      : {};
    const existingConnector = connectors[connectorId] && typeof connectors[connectorId] === "object"
      ? connectors[connectorId]
      : {};
    connectors[connectorId] = {
      ...existingConnector,
      ...(typeof patch.enabled === "boolean" ? { enabled: patch.enabled } : {}),
      ...(patch.tools && typeof patch.tools === "object" ? { tools: { ...(existingConnector.tools || {}), ...patch.tools } } : {}),
    };
    const partial = {
      mcp: {
        ...existingMcp,
        connectors,
        servers: null,
      },
    };
    const result = await this.ctx.bus.request("agent:update-config", { agentId, partial });
    if (result?.error) throw new Error(result.error);
    return result?.config || partial;
  }

  async updateAgentMcpServer(agentId, serverId, patch) {
    return this.updateAgentMcpConnector(agentId, serverId, patch);
  }

  async handleSettingsAction(input: any = {}) {
    return this.settingsService.handleAction(input);
  }

  async startOAuth(connectorId, redirectUri) {
    return this.oauthService.startOAuth(connectorId, redirectUri);
  }

  async completeOAuth({ state, code, error }) {
    return this.oauthService.completeOAuth({ state, code, error });
  }

  getOAuthStatus(sessionId) {
    return this.oauthService.getOAuthStatus(sessionId);
  }

  // Full-authorization write-back (initial login / re-login). Persists the token
  // and any DCR client registration, then STOPS the connector so the next start
  // rebuilds the live client (which snapshots the connector) against the new
  // credentials. This is the only OAuth write path that tears down the client.
  async saveConnectorOAuth(connectorId, token, { clientRegistration = null } = {}) {
    return this.oauthService.saveConnectorOAuth(connectorId, token, { clientRegistration });
  }

  // Pure persistence of OAuth credentials onto a connector. No client lifecycle
  // side effects — callers decide whether to stop/restart. Centralizing the
  // write keeps the oauth/expiresAt/DCR fields in exactly one place.
  _writeConnectorOAuth(connectorId, token, clientRegistration = null) {
    return this.oauthService.writeConnectorOAuth(connectorId, token, clientRegistration);
  }

  // Return a usable access token for a connector, refreshing it in place when it
  // is within 60s of expiry (RFC 6749 §6). The refreshed token is written back
  // WITHOUT stopping the connector — a live client picks it up via the injected
  // getAuthToken callback, so an in-use session is never torn down by a refresh.
  // Concurrent callers are deduplicated onto a single in-flight refresh promise.
  async getValidToken(connectorId) {
    return this.oauthService.getValidToken(connectorId);
  }

  // Force a refresh if the connector still has a refresh token, returning the new
  // access token (or "" if refresh is impossible). Used by the 401 self-heal path.
  async refreshIfPossible(connectorId) {
    return this.oauthService.refreshIfPossible(connectorId);
  }

  // Single in-flight refresh per connector: many requests hitting a near-expiry
  // (or 401) at once must not fire N parallel refreshes that race each other's
  // write-back. The first caller starts the refresh; the rest await the same
  // promise. The map entry is cleared on settle so a later expiry refreshes anew.
  _refreshConnectorToken(connectorId) {
    return this.oauthService.refreshConnectorToken(connectorId);
  }

  async _doRefreshConnectorToken(connectorId) {
    return this.oauthService.performConnectorTokenRefresh(connectorId);
  }

  async logoutOAuth(connectorId) {
    return this.oauthService.logoutOAuth(connectorId);
  }
}
