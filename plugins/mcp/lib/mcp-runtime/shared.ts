import fs from "node:fs";
import path from "node:path";
import { McpStdioClient } from "../mcp-stdio-client.ts";
import {
  McpAutoHttpClient,
  McpHttpError,
  McpLegacySseClient,
  McpStreamableHttpClient,
  isAuthTerminalError,
  resolveMcpHttpProxyDiagnostics,
} from "../mcp-http-client.ts";
import {
  createMcpOAuthAuthorization,
  exchangeMcpOAuthCode,
  refreshMcpOAuthToken,
} from "../mcp-oauth.ts";
import { createSettingsUpdate } from "../../../../lib/tools/settings-update-result.ts";

export const DEFAULT_CONFIG = {
  enabled: false,
  connectors: [],
  servers: [],
};

export const TRANSPORTS = new Set(["stdio", "remote", "streamable-http", "sse"]);
export const AUTH_TYPES = new Set(["none", "bearer", "oauth"]);
export const MASKED_SECRET = "********";

// Auto-reconnect backoff, modelled on the MCP SDK's reconnection options:
// start at 1s, double each attempt, cap at ~30s, give up after a bounded number
// of attempts and leave the connector "failed" for manual recovery. These are
// runtime-only knobs (not persisted); per-connector opt-out is `autoReconnect`.
export const RECONNECT_INITIAL_DELAY_MS = 1_000;
export const RECONNECT_MAX_DELAY_MS = 30_000;
export const RECONNECT_GROW_FACTOR = 2;
export const RECONNECT_MAX_ATTEMPTS = 8;

// Refresh an OAuth access token this long before its stated expiry, so a request
// firing right at the boundary still goes out with a valid token (clock skew +
// in-flight latency buffer). Matches the design's 60s pre-expiry window.
export const OAUTH_REFRESH_LEEWAY_MS = 60_000;

// Runtime-only connector statuses layered on top of the persisted config.
// "running"/"stopped" are derived from the live client; the rest are transient
// in-memory states surfaced through getState() (and thus the stage-1 status
// tool) without ever being written to disk.
export const STATUS_CONNECTING = "connecting";
export const STATUS_RECONNECTING = "reconnecting";
export const STATUS_FAILED = "failed";
export const STATUS_NEEDS_AUTH = "needs-auth";

export function normalizeTool(tool) {
  if (!tool || typeof tool.name !== "string" || !tool.name) return null;
  return {
    name: tool.name,
    title: typeof tool.title === "string" ? tool.title : tool.name,
    description: typeof tool.description === "string" ? tool.description : "",
    inputSchema: tool.inputSchema && typeof tool.inputSchema === "object"
      ? tool.inputSchema
      : { type: "object", properties: {} },
  };
}

export function normalizeConnector(connector, fallbackId = "") {
  if (!connector || typeof connector !== "object") return null;
  const id = sanitizeId(connector.id || fallbackId);
  if (!id) return null;
  const env = normalizeStringRecord(connector.env);
  const headers = normalizeStringRecord(connector.headers);
  const tools = Array.isArray(connector.tools)
    ? connector.tools.map(normalizeTool).filter(Boolean)
    : [];
  const transport = normalizeTransport(connector);
  const authorizationToken = stringOrEmpty(connector.authorizationToken || connector.authorization_token);
  const oauth = normalizeOAuthState(connector.oauth);
  const authType = normalizeAuthType(connector.authType, { authorizationToken, oauth, connector });

  return {
    id,
    name: stringOrEmpty(connector.name) || id,
    description: stringOrEmpty(connector.description),
    transport,
    url: stringOrEmpty(connector.url || connector.baseUrl),
    command: stringOrEmpty(connector.command),
    args: Array.isArray(connector.args) ? connector.args.filter((arg) => typeof arg === "string") : [],
    cwd: stringOrEmpty(connector.cwd),
    env,
    headers,
    registryUrl: stringOrEmpty(connector.registryUrl),
    timeout: normalizeTimeoutSeconds(connector.timeout),
    authType,
    authorizationToken,
    oauthClientId: stringOrEmpty(connector.oauthClientId || connector.clientId),
    oauthClientSecret: stringOrEmpty(connector.oauthClientSecret || connector.clientSecret),
    // Provenance of the OAuth client id (CLAUDE.md #6 read-time migration):
    // "manual" = user-entered, "dcr" = obtained via RFC 7591 dynamic client
    // registration. Old connectors predate this field — default to "manual"
    // when a client id is already present, otherwise "" (unknown/unregistered).
    clientIdSource: normalizeClientIdSource(connector),
    oauth,
    autoStart: connector.autoStart === true || connector.isActive === true,
    // Read-time compat (CLAUDE.md #7): connectors saved before auto-reconnect
    // existed have no `autoReconnect` field; default them to true so existing
    // users get keepalive without a migration script. Only an explicit `false`
    // opts out of automatic reconnection.
    autoReconnect: connector.autoReconnect !== false,
    tools,
  };
}

export function sanitizeId(value) {
  return String(value || "")
    .trim()
    .replace(/[^a-zA-Z0-9_-]+/g, "_")
    .replace(/^_+|_+$/g, "")
    .slice(0, 64);
}

export function toMcpToolId(serverId, toolName) {
  return sanitizeId(`${serverId}_${toolName}`);
}

export function normalizeMcpConfig(value) {
  const input = value && typeof value === "object" ? value : {};
  const rawConnectors = Array.isArray(input.connectors)
    ? input.connectors
    : (Array.isArray(input.servers) ? input.servers : []);
  const connectors = rawConnectors
    .map((connector, index) => normalizeConnector(connector, `connector_${index + 1}`))
    .filter(Boolean);
  return {
    ...DEFAULT_CONFIG,
    enabled: input.enabled === true,
    connectors,
    servers: connectors,
  };
}

export function normalizeAgentMcpConfig(agentConfig) {
  const mcp = agentConfig?.mcp && typeof agentConfig.mcp === "object" ? agentConfig.mcp : {};
  const connectors = mcp.connectors && typeof mcp.connectors === "object"
    ? mcp.connectors
    : (mcp.servers && typeof mcp.servers === "object" ? mcp.servers : {});
  return {
    ...mcp,
    connectors,
    servers: connectors,
  };
}

export function isMcpToolEnabledForAgentConfig(agentConfig, { globalEnabled, serverId, connectorId, toolName }: any = {}) {
  if (globalEnabled !== true) return false;
  const id = connectorId || serverId;
  const mcp = normalizeAgentMcpConfig(agentConfig);
  const connector = mcp.connectors?.[id] || mcp.servers?.[id];
  if (connector?.enabled !== true) return false;
  return connector?.tools?.[toolName] === true;
}

export function mcpToolError(text, details: any = {}) {
  return {
    isError: true,
    content: [{ type: "text", text }],
    details: {
      errorCode: "mcp_unavailable",
      ...details,
    },
  };
}

export function normalizeMcpToolResult(value) {
  if (value && Array.isArray(value.content)) return value;
  if (typeof value === "string") return { content: [{ type: "text", text: value }] };
  return {
    content: [{ type: "text", text: JSON.stringify(value ?? null) }],
  };
}

// Unprefixed name; PluginManager.addTool prefixes the plugin id ("mcp"),
// so the agent-facing tool resolves to "mcp_connectors_status".
export const MCP_CONNECTORS_STATUS_TOOL_NAME = "connectors_status";

export const MCP_CONNECTORS_STATUS_DESCRIPTION =
  "Report the live status of every configured MCP connector (running/stopped, last error, "
  + "auth state, and cached tool count). Use this to self-diagnose whether an MCP tool failure "
  + "is a connector problem (stopped/error/auth) versus an upstream API error. Read-only; takes no input.";

// Project the redacted getState() view down to the fields an agent needs for
// self-diagnosis. getState() is the single source of truth; this never reads
// connector status from anywhere else and never re-derives secrets.
export function statusConnectorView(connector) {
  return {
    id: connector.id,
    name: connector.name,
    transport: connector.transport,
    status: connector.status,
    error: connector.error || "",
    authType: connector.authType,
    authStatus: connector.authStatus,
    toolCount: Array.isArray(connector.tools) ? connector.tools.length : 0,
  };
}

export function createMcpConnectorsStatusToolDefinition({ getState, getGlobalEnabled }) {
  return {
    name: MCP_CONNECTORS_STATUS_TOOL_NAME,
    description: MCP_CONNECTORS_STATUS_DESCRIPTION,
    parameters: { type: "object", properties: {} },
    invocationStyle: "pi_tool",
    metadata: { kind: "mcp", readOnly: true },
    // Read-only diagnostics are available to any agent whenever Connectors are
    // globally enabled; they are intentionally not gated per-connector, since
    // the point is to inspect connectors the agent may not have enabled.
    isEnabledForAgentConfig: () => getGlobalEnabled() === true,
    execute: async () => {
      if (getGlobalEnabled() !== true) {
        return mcpToolError("MCP is disabled globally. Enable Connectors in Settings to inspect connector status.");
      }
      // getState() already runs every connector through publicConnector(),
      // which masks env/headers and drops tokens/secrets.
      const state = getState();
      return {
        content: [{
          type: "text",
          text: JSON.stringify({
            enabled: state.enabled === true,
            connectors: (state.connectors || []).map(statusConnectorView),
          }, null, 2),
        }],
      };
    },
  };
}

export function createMcpToolDefinition({
  serverId,
  connectorId = serverId,
  toolName,
  description,
  inputSchema,
  getGlobalEnabled,
  getAgentConfig,
  callTool,
}) {
  const name = toMcpToolId(connectorId, toolName);
  return {
    name,
    description: description || `MCP connector tool ${connectorId}/${toolName}`,
    parameters: inputSchema || { type: "object", properties: {} },
    invocationStyle: "pi_tool",
    metadata: { kind: "mcp", connectorId, serverId: connectorId, toolName },
    isEnabledForAgentConfig: (agentConfig) => isMcpToolEnabledForAgentConfig(agentConfig, {
      globalEnabled: getGlobalEnabled(),
      connectorId,
      serverId: connectorId,
      toolName,
    }),
    execute: async (_toolCallId, params, runtimeCtx: any = {}) => {
      if (getGlobalEnabled() !== true) {
        return mcpToolError("MCP is disabled globally. Enable Connectors in Settings before calling this tool.", {
          connectorId,
          serverId: connectorId,
          toolName,
        });
      }
      const agentConfig = await getAgentConfig(runtimeCtx.agentId);
      if (!isMcpToolEnabledForAgentConfig(agentConfig, {
        globalEnabled: true,
        connectorId,
        serverId: connectorId,
        toolName,
      })) {
        return mcpToolError(`MCP connector tool "${connectorId}/${toolName}" is not enabled for this agent.`, {
          connectorId,
          serverId: connectorId,
          toolName,
          agentId: runtimeCtx.agentId || null,
        });
      }
      try {
        return normalizeMcpToolResult(await callTool(connectorId, toolName, params || {}));
      } catch (err) {
        return mcpToolError(`MCP connector tool "${connectorId}/${toolName}" failed: ${err.message}`, {
          connectorId,
          serverId: connectorId,
          toolName,
        });
      }
    },
  };
}

export function isPlainObject(value) {
  if (value === null || typeof value !== "object" || Array.isArray(value)) return false;
  const proto = Object.getPrototypeOf(value);
  return proto === Object.prototype || proto === null;
}

// Classify a reconnect/start error as auth-terminal (re-auth required, retrying
// is futile). Delegates to the shared classifier so the rule is identical at the
// live-request layer (_failLiveSession) and here: an HTTP 401/403, OR a dead
// refresh token surfacing as an OAuth invalid_grant (HTTP 400) from the
// pre-request refresh during start(). Used to short-circuit reconnect into
// needs-auth instead of burning the whole backoff budget re-hammering the AS.
export function isAuthError(err) {
  return isAuthTerminalError(err);
}

export function normalizeBoolean(value, fieldName) {
  if (value === true || value === "true") return true;
  if (value === false || value === "false") return false;
  throw new Error(`${fieldName} must be boolean`);
}

export function connectorIdFromPayload(payload) {
  const id = sanitizeId(payload.connectorId || payload.serverId || payload.id);
  if (!id) throw new Error("connectorId is required");
  return id;
}

export function connectorInputFromPayload(payload) {
  const source = isPlainObject(payload.connector) ? payload.connector : payload;
  return omitKeys(source, ["connector", "connectorId", "serverId", "enableGlobal", "enabled", "value"]);
}

export function connectorPatchFromPayload(payload) {
  const source = isPlainObject(payload.patch) ? payload.patch : payload;
  return omitKeys(source, ["connectorId", "serverId", "id", "patch", "value"]);
}

export function omitKeys(source, keys) {
  const blocked = new Set(keys);
  return Object.fromEntries(
    Object.entries(source || {}).filter(([key]) => !blocked.has(key)),
  );
}

export function createDefaultClient(connector, opts) {
  if (connector.transport === "stdio") return new McpStdioClient(connector, opts);
  if (connector.transport === "streamable-http") return new McpStreamableHttpClient(connector, opts);
  if (connector.transport === "sse") return new McpLegacySseClient(connector, opts);
  return new McpAutoHttpClient(connector, opts);
}

export function normalizeTransport(connector) {
  const raw = stringOrEmpty(connector.transport || connector.type);
  if (raw === "http") return "remote";
  if (raw === "streamableHttp" || raw === "streamable-http") return "streamable-http";
  if (TRANSPORTS.has(raw)) return raw;
  if (stringOrEmpty(connector.url || connector.baseUrl)) return "remote";
  return "stdio";
}

export function normalizeAuthType(value, { authorizationToken, oauth, connector }) {
  const raw = stringOrEmpty(value);
  if (AUTH_TYPES.has(raw)) return raw;
  if (authorizationToken) return "bearer";
  if (oauth.accessToken || connector.oauthClientId || connector.clientId) return "oauth";
  return "none";
}

export function normalizeClientIdSource(connector) {
  const raw = stringOrEmpty(connector.clientIdSource);
  if (raw === "manual" || raw === "dcr") return raw;
  return stringOrEmpty(connector.oauthClientId || connector.clientId) ? "manual" : "";
}

export function normalizeOAuthState(value) {
  if (!value || typeof value !== "object") return {};
  return {
    accessToken: stringOrEmpty(value.accessToken),
    refreshToken: stringOrEmpty(value.refreshToken),
    tokenType: stringOrEmpty(value.tokenType) || (value.accessToken ? "Bearer" : ""),
    tokenEndpoint: stringOrEmpty(value.tokenEndpoint),
    scope: stringOrEmpty(value.scope),
    expiresIn: Number(value.expiresIn || 0) || 0,
    expiresAt: Number(value.expiresAt || 0) || 0,
    obtainedAt: Number(value.obtainedAt || 0) || 0,
  };
}

export function validateConnector(connector) {
  if (!connector) throw new Error("connector is required");
  if (connector.transport === "stdio") {
    if (!connector.command) throw new Error("command is required");
    return;
  }
  if (!connector.url) throw new Error("url is required");
  const url = new URL(connector.url);
  if (url.protocol !== "http:" && url.protocol !== "https:") {
    throw new Error("url must use http or https");
  }
}

export function uniqueConnectorId(connectors, raw) {
  const base = sanitizeId(raw) || "connector";
  const taken = new Set(connectors.map((s) => s.id));
  if (!taken.has(base)) return base;
  let index = 2;
  while (taken.has(`${base}_${index}`)) index += 1;
  return `${base}_${index}`;
}

export function connectorClientFingerprint(connector) {
  return JSON.stringify({
    transport: connector.transport,
    url: connector.url,
    command: connector.command,
    args: connector.args,
    cwd: connector.cwd,
    env: connector.env,
    headers: connector.headers,
    registryUrl: connector.registryUrl,
    timeout: connector.timeout,
    authType: connector.authType,
    authorizationToken: connector.authorizationToken,
    oauthAccessToken: connector.oauth?.accessToken || "",
  });
}

export function publicConnector({ connector, status, error = "" }) {
  return {
    ...connector,
    status,
    error,
    env: redactRecord(connector.env),
    headers: redactRecord(connector.headers),
    authorizationToken: connector.authorizationToken ? "********" : "",
    oauthClientSecret: connector.oauthClientSecret ? "********" : "",
    oauth: {
      connected: !!connector.oauth?.accessToken,
      scope: connector.oauth?.scope || "",
      expiresAt: connector.oauth?.expiresAt || 0,
    },
    proxy: resolveMcpHttpProxyDiagnostics(connector),
    authStatus: connectorAuthStatus(connector),
  };
}

export function connectorAuthStatus(connector) {
  if (connector.authType === "none") return "none";
  if (connector.authType === "bearer") return connector.authorizationToken ? "token" : "missing";
  if (connector.authType === "oauth") return connector.oauth?.accessToken ? "connected" : "disconnected";
  return "none";
}

export function stringOrEmpty(value) {
  return typeof value === "string" ? value.trim() : "";
}

export function normalizeStringRecord(value) {
  if (!value || typeof value !== "object" || Array.isArray(value)) return {};
  return Object.fromEntries(
    Object.entries(value).filter(([key, val]) => typeof key === "string" && typeof val === "string"),
  );
}

export function normalizeTimeoutSeconds(value) {
  if (value === "" || value == null) return 0;
  const numeric = Number(value);
  return Number.isFinite(numeric) && numeric > 0 ? numeric : 0;
}

export function redactRecord(value) {
  const record = normalizeStringRecord(value);
  return Object.fromEntries(
    Object.entries(record).map(([key, val]) => [key, val ? MASKED_SECRET : ""]),
  );
}

export function unmaskConnectorPatch(existing, patch) {
  const next = { ...patch };
  if (patch.authorizationToken === MASKED_SECRET) {
    next.authorizationToken = existing.authorizationToken || "";
  }
  if (patch.oauthClientSecret === MASKED_SECRET) {
    next.oauthClientSecret = existing.oauthClientSecret || "";
  }
  if (patch.env && typeof patch.env === "object" && !Array.isArray(patch.env)) {
    next.env = unmaskRecord(existing.env, patch.env);
  }
  if (patch.headers && typeof patch.headers === "object" && !Array.isArray(patch.headers)) {
    next.headers = unmaskRecord(existing.headers, patch.headers);
  }
  return next;
}

export function unmaskRecord(existing, patch) {
  const existingRecord = normalizeStringRecord(existing);
  const patchRecord = normalizeStringRecord(patch);
  return Object.fromEntries(
    Object.entries(patchRecord).map(([key, val]) => [
      key,
      val === MASKED_SECRET && Object.hasOwn(existingRecord, key) ? existingRecord[key] : val,
    ]),
  );
}

export function configPathForDataDir(dataDir) {
  return path.join(dataDir, "config.json");
}
