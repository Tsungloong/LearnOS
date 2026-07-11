
import { Hono } from "hono";
import { createChatRouteContext } from "./chat/context.ts";
import { registerChatEventSubscription } from "./chat/event-subscription.ts";
import { registerChatRestRoutes } from "./chat/rest-routes.ts";
import { registerChatWebSocketRoute } from "./chat/websocket-route.ts";
export * from "./chat/shared.ts";

export function createChatRoute(engine: any, hub: any, { upgradeWebSocket }: any) {
  const restRoute = new Hono();
  const wsRoute = new Hono();
  const ctx = createChatRouteContext(engine, hub);
  registerChatEventSubscription(ctx);
  registerChatRestRoutes(restRoute, ctx);
  registerChatWebSocketRoute(wsRoute, ctx, upgradeWebSocket);
  return { restRoute, wsRoute };
}
