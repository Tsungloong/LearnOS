/** Stable desk route facade; route groups live under ./desk/. */
/** Stable desk route facade; route groups live under ./desk/. */
import { Hono } from "hono";
import { createDeskRouteContext } from "./desk/context.ts";
import { registerDeskBeautifyRoutes } from "./desk/beautify-routes.ts";
import { registerDeskActivityRoutes } from "./desk/activity-routes.ts";
import { registerDeskCronRoutes } from "./desk/cron-routes.ts";
import { registerDeskSkillRoutes } from "./desk/skill-routes.ts";
import { registerDeskFileRoutes } from "./desk/file-routes.ts";

export function createDeskRoute(engine, hub) {
  const route = new Hono();
  const ctx = createDeskRouteContext(engine, hub);
  registerDeskBeautifyRoutes(route, ctx);
  registerDeskActivityRoutes(route, ctx);
  registerDeskCronRoutes(route, ctx);
  registerDeskSkillRoutes(route, ctx);
  registerDeskFileRoutes(route, ctx);
  return route;
}
