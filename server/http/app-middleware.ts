import { AppError } from '../../shared/errors.ts';
import { errorBus } from '../../shared/error-bus.ts';
import { isCorsOriginAllowed } from './cors-policy.ts';
import { inferHttpConnectionKind } from './transport-context.ts';
import { isPublicHttpRoute } from './route-security.ts';
import { PluginIframeTicketError } from '../../core/plugin-iframe-ticket-service.ts';
import { PluginAssetSessionError } from '../../core/plugin-asset-session-service.ts';
import { PluginSurfaceSessionError } from '../../core/plugin-surface-session-service.ts';
import { verifyPluginIframeTicketForHostRequest } from '../routes/plugins.ts';
import {
  isMalformedPluginAssetRequest,
  isPluginAssetRequest,
  verifyPluginAssetSessionForHostRequest,
  verifyPluginSurfaceSessionForAssetRequest,
} from './plugin-assets.ts';
import { resolveHttpRequestPrincipal } from './request-principal.ts';

/* eslint-disable @typescript-eslint/no-explicit-any -- server adapters expose runtime-shaped contexts */

export function registerHttpMiddleware(app: any, {
  engine,
  serverAuthService,
  serverRuntimeState,
  corsAllowedOrigin,
}: any): void {
  app.use("*", async (c: any, next: any) => {
    const origin = c.req.header("origin") || "";
    const isAllowed = isCorsOriginAllowed({
      origin,
      configuredOrigin: corsAllowedOrigin,
    } as any);
    if (origin && isAllowed) {
      c.header("Access-Control-Allow-Origin", origin);
      c.header("Access-Control-Allow-Credentials", "true");
    }
    c.header("Access-Control-Allow-Methods", "GET, POST, PUT, DELETE, OPTIONS");
    c.header("Access-Control-Allow-Headers", "Content-Type, Authorization, X-Hana-Plugin-Surface-Session");
    if (c.req.method === "OPTIONS") return c.text("", 204);
  
    const transport = inferHttpConnectionKind({
      hostHeader: c.req.header("host"),
      remoteAddress: (c.env as any)?.incoming?.socket?.remoteAddress,
      networkMode: serverRuntimeState.mode,
    } as any);
    if (!transport.connectionKind) {
      return c.json({ error: "invalid_transport", detail: transport.reason }, 403);
    }
    const routePath = new URL(c.req.url).pathname;
    c.set("transportConnectionKind", transport.connectionKind);
  
    if (isResourceTicketContentRequest(c, routePath)) {
      await next();
      return;
    }
  
    if (isPluginIframeTicketRequest(c, routePath)) {
      try {
        verifyPluginIframeTicketForHostRequest(c, engine, { requireTicket: true });
      } catch (err: any) {
        if (err instanceof PluginIframeTicketError) {
          return c.json({ error: (err as any).code, detail: err.message }, (err as any).status);
        }
        throw err;
      }
      await next();
      return;
    }
  
    if (isMalformedPluginAssetRequest(c.req.url, routePath)) {
      return c.json({ error: "plugin_asset_not_found" }, 404);
    }
  
    if (isPluginAssetSessionRequest(c, routePath)) {
      try {
        const session = verifyPluginAssetSessionForHostRequest(c, engine, { requireSession: false });
        if (session) {
          await next();
          return;
        }
        const surfaceSession = verifyPluginSurfaceSessionForAssetRequest(c, engine, { requireSession: false });
        if (surfaceSession) {
          await next();
          return;
        }
      } catch (err: any) {
        if (err instanceof PluginAssetSessionError) {
          return c.json({ error: (err as any).code, detail: err.message }, (err as any).status);
        }
        if (err instanceof PluginSurfaceSessionError) {
          return c.json({ error: (err as any).code, detail: err.message }, (err as any).status);
        }
        throw err;
      }
    }
  
    if (isPublicHttpRoute({ method: c.req.method, path: routePath })) {
      await next();
      return;
    }
  
    // 主鉴权 → plugin surface session 后备（仅 missing_credential 时）→ 路由授权。
    // 链路实现与契约见 server/http/request-principal.ts（与测试共用）。
    const resolved = resolveHttpRequestPrincipal(c, engine, {
      serverAuthService,
      connectionKind: transport.connectionKind,
    });
    if (!resolved.ok) {
      return c.json(resolved.body, resolved.status);
    }
    c.set("authPrincipal", resolved.principal);
  
    await next();
  });
  
  function isResourceTicketContentRequest(c: any, routePath: any) {
    const method = c.req.method;
    return (method === "GET" || method === "HEAD")
      && /^\/api\/resources\/[^/]+\/content$/.test(routePath)
      && !!c.req.query("ticket");
  }
  
  function isPluginIframeTicketRequest(c: any, routePath: any) {
    const method = c.req.method;
    return (method === "GET" || method === "HEAD")
      && /^\/api\/plugins\/[^/]+\/.+$/.test(routePath)
      && !!c.req.query("pluginIframeTicket");
  }
  
  function isPluginAssetSessionRequest(c: any, routePath: any) {
    const method = c.req.method;
    return (method === "GET" || method === "HEAD")
      && isPluginAssetRequest(routePath);
  }
  
  // 全局错误处理
  app.onError((err: any, c: any) => {
    const appErr = AppError.wrap(err);
    errorBus.report(appErr, {
      context: { method: c.req.method, url: c.req.url },
    });
    return c.json(
      { error: { code: appErr.code, message: appErr.message, traceId: appErr.traceId } },
      appErr.httpStatus
    );
  });
}
