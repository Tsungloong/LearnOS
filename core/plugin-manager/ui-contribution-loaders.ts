import fs from "fs";
import path from "path";
import {
  createPluginRouteRequestContext,
  isPluginBusCapabilityError,
} from "../plugin-route-request-context.ts";
import { freshImport } from "../fresh-import.ts";
import { isPluginSourceFile, log, stripPluginSourceExt } from "./shared.ts";

export async function loadRoutes(this: any, entry) {
  const routesDir = path.join(entry.pluginDir, "routes");
  if (!fs.existsSync(routesDir)) return;
  const { Hono } = await import("hono");
  const app = new Hono();
  const ctx = entry.ctx;

  app.onError((err, c) => {
    if (isPluginBusCapabilityError(err)) {
      ctx.log.warn(`route bus capability denied: ${err.message}`);
      return c.json({
        error: (err as any).code,
        detail: err.message,
        capability: (err as any).capability,
        permission: (err as any).permission,
        pluginId: (err as any).pluginId,
        declared: (err as any).declared,
        granted: (err as any).granted,
      }, 403);
    }
    ctx.log.error("route error:", err.message);
    return c.json({ error: "Plugin internal error", plugin: entry.id }, 500);
  });

  const injectRequestContext = (c: any) => {
    c.set("pluginCtx", ctx);
    const request = c.env?.pluginRouteRequest || null;
    const agentId = (typeof request?.agentId === "string" && request.agentId)
      ? request.agentId
      : (c.req.header("X-Hana-Agent-Id") || null);
    const sessionPath = (typeof request?.sessionPath === "string" && request.sessionPath)
      ? request.sessionPath
      : null;
    c.set("agentId", agentId);
    c.set("sessionPath", sessionPath);
    c.set("pluginRequestContext", createPluginRouteRequestContext({
      pluginCtx: ctx,
      accessLevel: entry.accessLevel,
      capabilities: entry.capabilities,
      sensitiveCapabilities: entry.sensitiveCapabilities,
      principal: request?.principal || null,
      agentId,
      sessionPath,
    }));
  };

  app.use("*", async (c, next) => {
    injectRequestContext(c);
    await next();
  });

  const files = fs.readdirSync(routesDir).filter(isPluginSourceFile);
  for (const file of files) {
    const filePath = path.join(routesDir, file);
    try {
      const mod = await freshImport(filePath);
      if (typeof mod.default === "function") {
        const sub = mod.default;
        if (sub && typeof sub.fetch === "function") {
          sub.use("*", async (c, next) => {
            injectRequestContext(c);
            await next();
          });
          const prefix = "/" + stripPluginSourceExt(file);
          app.route(prefix, sub);
        } else if (typeof sub === "function") {
          sub(app, ctx);
        }
      }
      if (mod.register && typeof mod.register === "function") {
        mod.register(app, ctx);
      }
    } catch (err) {
      log.error(`route "${file}" in "${entry.id}" failed to load: ${err.message}`);
    }
  }
  this._routeApps.set(entry.pluginKey, {
    pluginId: entry.id,
    pluginKey: entry.pluginKey,
    source: entry.source,
    app,
  });
  this._refreshRouteRegistryForEntry(entry);
}

export async function loadExtensions(this: any, entry) {
  const extDir = path.join(entry.pluginDir, "extensions");
  if (!fs.existsSync(extDir)) return;
  const files = fs.readdirSync(extDir).filter(isPluginSourceFile);
  for (const file of files) {
    const filePath = path.join(extDir, file);
    try {
      const mod = await freshImport(filePath);
      const factory = mod.default ?? mod;
      if (typeof factory !== "function") {
        log.warn(`extension "${file}" in "${entry.id}" does not export a function, skipped`);
        continue;
      }
      this._extensionFactories.push({
        pluginId: entry.id,
        pluginKey: entry.pluginKey,
        source: entry.source,
        factory,
      });
    } catch (err) {
      log.error(`extension "${file}" in "${entry.id}" failed to load: ${err.message}`);
    }
  }
}

export function loadPage(this: any, entry) {
  const page = entry.manifest?.contributes?.page;
  if (!page) return;
  if (entry.accessLevel !== "full-access") {
    entry.ctx?.log?.warn("page contribution requires full-access, skipping");
    return;
  }
  const routesDir = path.join(entry.pluginDir, "routes");
  if (!fs.existsSync(routesDir)) {
    entry.ctx?.log?.warn(`page declares route "${page.route}" but routes/ directory not found`);
    return;
  }
  this._pages.push({
    pluginId: entry.id,
    pluginKey: entry.pluginKey,
    source: entry.source,
    title: page.title || entry.id,
    icon: page.icon || null,
    route: page.route,
    hostCapabilities: [...(entry.uiHostCapabilities || [])],
  });
}

export function loadWidget(this: any, entry) {
  const widget = entry.manifest?.contributes?.widget;
  if (!widget) return;
  if (entry.accessLevel !== "full-access") {
    entry.ctx?.log?.warn("widget contribution requires full-access, skipping");
    return;
  }
  const routesDir = path.join(entry.pluginDir, "routes");
  if (!fs.existsSync(routesDir)) {
    entry.ctx?.log?.warn(`widget declares route "${widget.route}" but routes/ directory not found`);
    return;
  }
  this._widgets.push({
    pluginId: entry.id,
    pluginKey: entry.pluginKey,
    source: entry.source,
    title: widget.title || entry.id,
    icon: widget.icon || null,
    route: widget.route,
    hostCapabilities: [...(entry.uiHostCapabilities || [])],
  });
}

export function loadSettingsTab(this: any, entry) {
  const settingsTab = entry.manifest?.contributes?.settingsTab;
  if (!settingsTab) return;
  if (entry.source !== "builtin") {
    entry.ctx?.log?.warn("settingsTab contribution is only available to bundled built-in plugins, skipping");
    return;
  }
  if (entry.accessLevel !== "full-access") {
    entry.ctx?.log?.warn("settingsTab contribution requires full-access, skipping");
    return;
  }
  if (typeof settingsTab.nativeComponent !== "string" || !settingsTab.nativeComponent) {
    entry.ctx?.log?.warn("settingsTab contribution requires nativeComponent, skipping");
    return;
  }
  this._settingsTabs.push({
    pluginId: entry.id,
    pluginKey: entry.pluginKey,
    source: entry.source,
    id: settingsTab.id || entry.id,
    title: settingsTab.title || entry.name || entry.id,
    icon: settingsTab.icon || null,
    nativeComponent: settingsTab.nativeComponent,
  });
}
