import { Hono } from "hono";
import { isValidSessionPath } from "../../../core/message-utils.ts";
import {
  PluginIframeTicketError,
  verifyPluginIframeTicket,
} from "../../../core/plugin-iframe-ticket-service.ts";
import {
  DEFAULT_PLUGIN_ASSET_SESSION_TTL_MS,
  createPluginAssetSessionCookie,
  issuePluginAssetSession,
} from "../../../core/plugin-asset-session-service.ts";
import {
  PLUGIN_SURFACE_SESSION_HEADER,
  PLUGIN_SURFACE_SESSION_QUERY,
} from "../../http/plugin-surface-session.ts";
import { PLUGIN_HOST_ROUTE_PLUGIN_IDS } from "../../http/route-security.ts";

const PLUGIN_IFRAME_TICKET_QUERY = "pluginIframeTicket";
const PLUGIN_IFRAME_HOST_QUERY_PARAMS = new Set([
  PLUGIN_IFRAME_TICKET_QUERY,
  PLUGIN_SURFACE_SESSION_QUERY,
  "agentId",
  "sessionPath",
  "hana-theme",
  "hana-css",
]);

/**
 * 浠ｇ悊鍒嗗彂锛氬皢 /plugins/:pluginId/* 鐨勮姹傝浆鍙戝埌瀵瑰簲 plugin 瀛?app銆?
 * @param {import("hono").Context} c
 * @param {import("hono").Hono} pluginApp
 * @param {string} pluginId
 * @param {string} [agentId] - 褰撳墠 agent id锛屾敞鍏ュ埌瀛愯姹傜殑 X-Hana-Agent-Id header
 */
export async function proxyToPlugin(c: any, pluginApp: any, pluginId: string, agentId?: string, requestPrincipal: any = null, sessionPath: string | null = null) {
  const url = new URL(c.req.url);
  const prefix = `/plugins/${pluginId}`;
  const prefixIndex = url.pathname.indexOf(prefix);
  const subPath = prefixIndex !== -1
    ? url.pathname.slice(prefixIndex + prefix.length) || "/"
    : "/";
  url.pathname = subPath;
  url.searchParams.delete(PLUGIN_IFRAME_TICKET_QUERY);
  url.searchParams.delete(PLUGIN_SURFACE_SESSION_QUERY);
  url.searchParams.delete("sessionPath");

  const headers = new Headers(c.req.raw.headers);
  headers.delete(PLUGIN_SURFACE_SESSION_HEADER);
  if (agentId) headers.set("X-Hana-Agent-Id", agentId);

  const hasBody = c.req.method !== "GET" && c.req.method !== "HEAD";
  const subReq = new Request(url.toString(), {
    method: c.req.method,
    headers,
    body: hasBody ? c.req.raw.body : undefined,
    ...(hasBody ? { duplex: "half" } : {}),
  });
  return pluginApp.fetch(subReq, {
    pluginRouteRequest: {
      pluginId,
      agentId: agentId || null,
      sessionPath: sessionPath || null,
      principal: requestPrincipal,
    },
  });
}

export function normalizePluginSessionPath(engine: any, raw: any): string | null {
  const sessionPath = typeof raw === "string" && raw.trim() ? raw.trim() : "";
  if (!sessionPath || !engine?.agentsDir) return null;
  return isValidSessionPath(sessionPath, engine.agentsDir) ? sessionPath : null;
}

/**
 * Standalone route proxy (for tests).
 * @param {Map<string, import("hono").Hono>} routeRegistry
 */
export function createPluginProxyRoute(routeRegistry: any) {
  const route = new Hono();
  route.all("/plugins/:pluginId/*", async (c) => {
    const pluginId = c.req.param("pluginId");
    const pluginApp = routeRegistry.get(pluginId);
    if (!pluginApp) return c.json({ error: `Plugin "${pluginId}" not found` }, 404);
    return proxyToPlugin(c, pluginApp, pluginId);
  });
  return route;
}

export function safePathSegment(value: any, fallback: string) {
  const text = String(value || "").trim().replace(/[^a-zA-Z0-9._-]+/g, "-").replace(/^-+|-+$/g, "");
  return text || fallback;
}

export function createPluginRouteError(message: string, status = 400, code = "PLUGIN_ERROR") {
  const err = new Error(message) as Error & { status: number; code: string };
  err.status = status;
  err.code = code;
  return err;
}

export function parsePluginIframeSurfaceRoute(routeUrl: any) {
  const parsed = new URL(String(routeUrl || ""), "http://hana.local");
  const match = /^\/api\/plugins\/([^/]+)(\/.*)?$/.exec(parsed.pathname);
  if (!match) {
    throw createPluginRouteError("plugin iframe routeUrl must target /api/plugins/:pluginId/*", 400, "PLUGIN_IFRAME_ROUTE_INVALID");
  }
  const pluginId = decodeURIComponent(match[1]);
  const surfacePath = canonicalPluginIframeSurfacePath(match[2] || "/", parsed.searchParams);
  return { pluginId, surfacePath };
}

function canonicalPluginIframeSurfacePath(pathname: string, searchParams: URLSearchParams) {
  const params = [];
  for (const [key, value] of searchParams.entries()) {
    if (PLUGIN_IFRAME_HOST_QUERY_PARAMS.has(key)) continue;
    params.push([key, value]);
  }
  params.sort(([leftKey, leftValue], [rightKey, rightValue]) => (
    leftKey === rightKey
      ? leftValue.localeCompare(rightValue)
      : leftKey.localeCompare(rightKey)
  ));
  const search = params
    .map(([key, value]) => `${encodeURIComponent(key)}=${encodeURIComponent(value)}`)
    .join("&");
  const safePath = pathname && pathname.startsWith("/") ? pathname : `/${pathname || ""}`;
  return search ? `${safePath}?${search}` : safePath;
}

function pluginIframeSurfaceRouteFromRequest(c: any) {
  return parsePluginIframeSurfaceRoute(new URL(c.req.url).pathname + new URL(c.req.url).search);
}

export function verifyPluginIframeTicketForRequest(c: any, engine: any, pluginId: string) {
  const ticket = c.req.query(PLUGIN_IFRAME_TICKET_QUERY);
  if (!ticket) return null;
  const surface = pluginIframeSurfaceRouteFromRequest(c);
  if (surface.pluginId !== pluginId) {
    throw new PluginIframeTicketError("plugin iframe ticket plugin mismatch");
  }
  return verifyPluginIframeTicket({
    hanakoHome: engine.hanakoHome,
    ticket,
    pluginId,
    surfacePath: surface.surfacePath,
  } as any);
}

export function readAuthPrincipal(c: any) {
  try {
    return c.get("authPrincipal");
  } catch {
    return null;
  }
}

function responseNeedsPluginAssetSession(c: any, response: Response, iframeTicket: any) {
  const method = String(c.req.method || "GET").toUpperCase();
  if (method !== "GET" && method !== "HEAD") return false;
  if (response.status >= 400) return false;
  if (iframeTicket) return true;
  return String(response.headers.get("content-type") || "").toLowerCase().includes("text/html");
}

export function appendPluginAssetSessionCookie(c: any, engine: any, pluginId: string, response: Response, iframeTicket: any) {
  if (!responseNeedsPluginAssetSession(c, response, iframeTicket)) return response;
  if (!engine?.hanakoHome) return response;
  const principal = readAuthPrincipal(c);
  if (!iframeTicket && principal?.credentialKind === "plugin_surface_session") return response;
  const principalId = iframeTicket?.principalId || principal?.principalId;
  if (!principalId) return response;
  const issued = issuePluginAssetSession({
    hanakoHome: engine.hanakoHome,
    pluginId,
    principalId,
  } as any);
  const maxAgeSeconds = Math.max(
    1,
    Math.floor((Date.parse(issued.expiresAt) - Date.now()) / 1000)
      || Math.ceil(DEFAULT_PLUGIN_ASSET_SESSION_TTL_MS / 1000),
  );
  const headers = new Headers(response.headers);
  headers.append("Set-Cookie", createPluginAssetSessionCookie({
    pluginId,
    token: issued.token,
    maxAgeSeconds,
    secure: new URL(c.req.url).protocol === "https:",
  } as any));
  return new Response(response.body, {
    status: response.status,
    statusText: response.statusText,
    headers,
  });
}

export function verifyPluginIframeTicketForHostRequest(c: any, engine: any, { requireTicket = true } = {}) {
  const ticket = c.req.query(PLUGIN_IFRAME_TICKET_QUERY);
  if (!ticket) {
    if (!requireTicket) return null;
    throw new PluginIframeTicketError("plugin iframe ticket required");
  }
  const surface = pluginIframeSurfaceRouteFromRequest(c);
  assertPluginIframeSurfaceAllowed(surface);
  return verifyPluginIframeTicket({
    hanakoHome: engine.hanakoHome,
    ticket,
    pluginId: surface.pluginId,
    surfacePath: surface.surfacePath,
  } as any);
}

export function assertPluginIframeSurfaceAllowed(surface: any) {
  if (!surface?.pluginId || !surface?.surfacePath) {
    throw new PluginIframeTicketError("plugin iframe route invalid");
  }
  if (PLUGIN_HOST_ROUTE_PLUGIN_IDS.has(surface.pluginId)) {
    throw new PluginIframeTicketError("plugin iframe ticket cannot target plugin host routes", {
      code: "plugin_iframe_ticket_route_forbidden",
    });
  }
  const pathname = new URL(surface.surfacePath, "http://hana.local").pathname;
  if (PLUGIN_HOST_ROUTE_SURFACE_PATHS.has(pathname)) {
    throw new PluginIframeTicketError("plugin iframe ticket cannot target plugin host routes", {
      code: "plugin_iframe_ticket_route_forbidden",
    });
  }
}

const PLUGIN_HOST_ROUTE_SURFACE_PATHS = new Set([
  "/config",
  "/config-schema",
]);

export function pluginRouteRequestPrincipal(authPrincipal: any, iframeTicket: any, pluginId: string) {
  if (authPrincipal && typeof authPrincipal === "object") {
    return {
      kind: authPrincipal.kind ?? null,
      principalId: authPrincipal.principalId ?? null,
      pluginId: authPrincipal.pluginId ?? null,
      credentialId: authPrincipal.credentialId ?? null,
      credentialKind: authPrincipal.credentialKind ?? null,
      connectionKind: authPrincipal.connectionKind ?? null,
    };
  }
  if (iframeTicket && typeof iframeTicket === "object") {
    return {
      kind: "plugin",
      principalId: iframeTicket.principalId ?? null,
      pluginId,
      credentialId: iframeTicket.ticketId ?? null,
      credentialKind: "plugin_iframe_ticket",
      connectionKind: null,
    };
  }
  return null;
}
