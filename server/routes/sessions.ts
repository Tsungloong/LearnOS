
import { Hono } from "hono";
import { registerSessionArchiveRoutes } from "./sessions/archive-routes.ts";
import { createSessionRouteContext } from "./sessions/context.ts";
import { registerSessionCreationRoutes } from "./sessions/creation-routes.ts";
import { registerSessionLifecycleRoutes } from "./sessions/lifecycle-routes.ts";
import { registerSessionMessageRoutes } from "./sessions/message-routes.ts";
import { registerSessionReadRoutes } from "./sessions/read-routes.ts";

export function createSessionsRoute(engine, hub = null) {
  const route = new Hono();
  const ctx = createSessionRouteContext(engine, hub);
  registerSessionReadRoutes(route, ctx);
  registerSessionMessageRoutes(route, ctx);
  registerSessionCreationRoutes(route, ctx);
  registerSessionLifecycleRoutes(route, ctx);
  registerSessionArchiveRoutes(route, ctx);
  return route;
}
