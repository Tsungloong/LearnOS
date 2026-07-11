import fs from "fs";
import path from "path";
import { KNOWN_CONTRIBUTION_DIRS, clonePlain, normalizePluginSource } from "./shared.ts";

export function getUserPluginsDir(this: any) {
  return this._pluginsDirs[this._pluginsDirs.length - 1] || null;
}

export function getAllowFullAccess(this: any) {
  return this._preferencesManager?.getAllowFullAccessPlugins() || false;
}

export function isValidPluginDir(this: any, dirPath) {
  const validMarkers = [
    ...KNOWN_CONTRIBUTION_DIRS,
    "manifest.json", "index.ts", "index.js", "extensions",
  ];
  return validMarkers.some((marker) => {
    const candidate = path.join(dirPath, marker);
    return fs.existsSync(candidate);
  });
}

export function getRouteApp(this: any, pluginId) {
  this.reconcileMissingPluginDirectories();
  this._refreshRouteRegistryForId(pluginId);
  return this.routeRegistry.get(pluginId) || null;
}

export function getExtensionFactories(this: any) {
  this.reconcileMissingPluginDirectories();
  return this._extensionFactories
    .filter((extension) => this._isPluginKeyRuntimeActive(extension.pluginKey))
    .map((extension) => extension.factory);
}

export function getPages(this: any, options: any = {}) {
  this.reconcileMissingPluginDirectories();
  const includeShadowed = options.includeShadowed === true;
  return this._pages.filter((page) => includeShadowed || this._isPluginKeyRuntimeActive(page.pluginKey));
}

export function getWidgets(this: any, options: any = {}) {
  this.reconcileMissingPluginDirectories();
  const includeShadowed = options.includeShadowed === true;
  return this._widgets.filter((widget) => includeShadowed || this._isPluginKeyRuntimeActive(widget.pluginKey));
}

export function getSettingsTabs(this: any, options: any = {}) {
  this.reconcileMissingPluginDirectories();
  const includeShadowed = options.includeShadowed === true;
  return this._settingsTabs.filter((tab) => includeShadowed || this._isPluginKeyRuntimeActive(tab.pluginKey));
}

export function getDiagnostics(this: any) {
  this.reconcileMissingPluginDirectories();
  this._annotateShadowing();
  return [...this._plugins.values()].map((entry) => {
    const pluginId = entry.id;
    return {
      id: pluginId,
      pluginKey: entry.pluginKey,
      name: entry.name,
      version: entry.version,
      source: entry.source || "community",
      trust: entry.trust || "restricted",
      hidden: !!entry.hidden,
      status: entry.status,
      shadowedBy: entry.shadowedBy || null,
      shadowedByPluginKey: entry.shadowedByPluginKey || null,
      shadows: Array.isArray(entry.shadows) ? [...entry.shadows] : [],
      error: entry.error || null,
      activationState: entry.activationState || null,
      activationEvents: Array.isArray(entry.activationEvents) ? [...entry.activationEvents] : [],
      activationReason: entry.activationReason || null,
      activationError: entry.activationError || null,
      formatIssue: entry.formatIssue ? clonePlain(entry.formatIssue) : null,
      contributions: Array.isArray(entry.contributions) ? [...entry.contributions] : [],
      uiHostCapabilities: Array.isArray(entry.uiHostCapabilities) ? [...entry.uiHostCapabilities] : [],
      routes: {
        hasRouteApp: this._isPluginKeyRuntimeActive(entry.pluginKey) && this._routeApps.has(entry.pluginKey),
        pages: this._pages.filter((item) => item.pluginKey === entry.pluginKey).map(clonePlain),
        widgets: this._widgets.filter((item) => item.pluginKey === entry.pluginKey).map(clonePlain),
        settingsTabs: this._settingsTabs.filter((item) => item.pluginKey === entry.pluginKey).map(clonePlain),
      },
      tools: this._tools
        .filter((item) => item._pluginKey === entry.pluginKey)
        .map((item) => ({ name: item.name, dynamic: !!item._dynamic })),
      commands: this._commands
        .filter((item) => item._pluginKey === entry.pluginKey)
        .map((item) => ({ name: item.name })),
      providers: this._providerPlugins
        .filter((item) => item._pluginKey === entry.pluginKey)
        .map((item) => ({ id: item.id, name: item.name || item.id })),
      config: {
        hasSchema: !!entry.configSchema,
        keys: Object.keys(entry.configSchema?.properties || {}),
      },
    };
  });
}

export function getUiHostCapabilityGrants(this: any) {
  return [...this._plugins.values()]
    .filter((entry) => (
      entry.status === "loaded"
      && this._isPluginKeyRuntimeActive(entry.pluginKey)
      && Array.isArray(entry.uiHostCapabilities)
      && entry.uiHostCapabilities.length > 0
    ))
    .map((entry) => ({
      pluginId: entry.id,
      pluginKey: entry.pluginKey,
      source: entry.source,
      hostCapabilities: [...entry.uiHostCapabilities],
    }));
}

export function getPlugin(this: any, id, options: any = {}) {
  this.reconcileMissingPluginDirectories();
  this._annotateShadowing();
  return this._resolvePluginEntry(id, options) || null;
}

export function listPlugins(this: any, options: any = {}) {
  this.reconcileMissingPluginDirectories();
  this._annotateShadowing();
  let entries = [...this._plugins.values()];
  if (options.source) {
    const source = normalizePluginSource(options.source);
    entries = entries.filter((entry) => entry.source === source);
  }
  return entries;
}
