import fs from "fs";
import path from "path";
import { normalizePluginConfigSchema } from "../plugin-config.ts";
import { detectIncompatiblePluginFormat } from "../../lib/plugin-format-guard.ts";
import {
  KNOWN_CONTRIBUTION_DIRS,
  addContribution,
  createPluginKey,
  hasConfigProperties,
  log,
  normalizeActivationEvents,
  normalizeCapabilityList,
  normalizePluginAliases,
  normalizePluginSource,
  normalizeUiHostCapabilities,
  pluginIdsForEntry,
  pluginSourcePriority,
  resolvePluginEntry,
} from "./shared.ts";

export function entryFromDescriptor(this: any, desc, overrides: any = {}) {
  const source = normalizePluginSource(overrides.source || desc.source);
  return {
    ...desc,
    ...overrides,
    source,
    pluginKey: createPluginKey(source, desc.id),
  };
}

export function setPluginEntry(this: any, entry) {
  entry.source = normalizePluginSource(entry.source);
  entry.pluginKey = entry.pluginKey || createPluginKey(entry.source, entry.id);
  this._plugins.set(entry.pluginKey, entry);
  return entry;
}

export function entriesForId(this: any, pluginId) {
  return [...this._plugins.values()].filter((entry: any) => pluginIdsForEntry(entry).includes(pluginId));
}

export function findPluginEntry(this: any, { id, source, pluginKey, pluginDir }: any = {}) {
  if (pluginKey && this._plugins.has(pluginKey)) return this._plugins.get(pluginKey);
  const normalizedSource = source ? normalizePluginSource(source) : null;
  if (id && normalizedSource) {
    return this._plugins.get(createPluginKey(normalizedSource, id))
      || [...this._plugins.values()].find((entry: any) => (
        entry.source === normalizedSource && pluginIdsForEntry(entry).includes(id)
      ))
      || null;
  }
  const entries = [...this._plugins.values()];
  return entries.find((entry: any) => (
    (!id || pluginIdsForEntry(entry).includes(id))
    && (!normalizedSource || entry.source === normalizedSource)
    && (!pluginDir || (entry.pluginDir && path.resolve(entry.pluginDir) === path.resolve(pluginDir)))
  )) || null;
}

export function resolvePluginEntryById(this: any, pluginId, options: any = {}) {
  if (!pluginId) return null;
  if (options.pluginKey) return this.findPluginEntry({ pluginKey: options.pluginKey });
  if (options.source) return this.findPluginEntry({ id: pluginId, source: options.source });
  if (this._plugins.has(pluginId)) return this._plugins.get(pluginId);
  return this._getRuntimeEntryForId(pluginId) || this._getPreferredEntryForId(pluginId);
}

export function isBuiltinPluginToggleAllowed(this: any, entry) {
  return entry?.source === "builtin" && entry?.manifest?.hidden === false;
}

export function getPreferredEntryForId(this: any, pluginId) {
  const entries = this._entriesForId(pluginId);
  return entries.sort((a, b) => pluginSourcePriority(a.source) - pluginSourcePriority(b.source))[0] || null;
}

export function getRuntimeEntryForId(this: any, pluginId) {
  const entries = this._entriesForId(pluginId)
    .filter((entry) => entry.status === "loaded")
    .sort((a, b) => pluginSourcePriority(a.source) - pluginSourcePriority(b.source));
  return entries[0] || null;
}

export function isPluginKeyRuntimeActive(this: any, pluginKey) {
  const entry = this._plugins.get(pluginKey);
  if (!entry || entry.status !== "loaded") return false;
  return this._getRuntimeEntryForId(entry.id)?.pluginKey === pluginKey;
}

export function refreshRouteRegistryForId(this: any, pluginId) {
  this.routeRegistry.delete(pluginId);
  const activeEntry = this._getRuntimeEntryForId(pluginId);
  if (!activeEntry) return;
  const routeRecord = this._routeApps.get(activeEntry.pluginKey);
  if (routeRecord?.app) this.routeRegistry.set(pluginId, routeRecord.app);
}

export function refreshRouteRegistryForEntry(this: any, entry) {
  for (const pluginId of pluginIdsForEntry(entry)) {
    this._refreshRouteRegistryForId(pluginId);
  }
}

export function isMissingReconcileablePlugin(this: any, entry) {
  if (!entry?.pluginDir) return false;
  if (normalizePluginSource(entry.source) !== "community") return false;
  return !fs.existsSync(entry.pluginDir);
}

export function cleanupPluginContributions(this: any, entry) {
  const pluginKey = entry.pluginKey;
  this._tools = this._tools.filter((tool) => tool._pluginKey !== pluginKey);
  this._commands = this._commands.filter((command) => command._pluginKey !== pluginKey);
  this._slashRegistry?.unregisterBySource("plugin", pluginKey);
  this._skillPaths = this._skillPaths.filter((skill) => skill.pluginKey !== pluginKey);
  this._agentTemplates = this._agentTemplates.filter((template) => template._pluginKey !== pluginKey);
  this._providerPlugins = this._providerPlugins.filter((provider) => provider._pluginKey !== pluginKey);
  this._configSchemas = this._configSchemas.filter((schema) => schema.pluginKey !== pluginKey);
  this._extensionFactories = this._extensionFactories.filter((extension) => extension.pluginKey !== pluginKey);
  this._pages = this._pages.filter((page) => page.pluginKey !== pluginKey);
  this._widgets = this._widgets.filter((widget) => widget.pluginKey !== pluginKey);
  this._settingsTabs = this._settingsTabs.filter((tab) => tab.pluginKey !== pluginKey);
  this._routeApps.delete(pluginKey);
  this._refreshRouteRegistryForEntry(entry);
}

export function startPluginRuntimeCleanup(this: any, entry) {
  entry._loadCancelled = true;
  const instance = entry.instance || null;
  const disposables = Array.isArray(entry._disposables)
    ? [...entry._disposables].reverse()
    : [];
  entry._disposables = [];
  entry.instance = null;
  entry.activationState = entry.hasLifecycle ? "inactive" : "none";

  const run = async () => {
    if (instance && typeof instance.onunload === "function") {
      try {
        await instance.onunload();
      } catch (err) {
        log.error(`"${entry.id}" onunload error: ${err.message}`);
      }
    }
    for (const disposable of disposables) {
      try {
        disposable();
      } catch (err) {
        log.error(`"${entry.id}" disposable error: ${err.message}`);
      }
    }
  };
  void run();
}

export function forgetPluginEntry(this: any, entry, options: any = {}) {
  const pluginId = entry.id;
  const pluginKey = entry.pluginKey;
  const source = normalizePluginSource(entry.source);
  this._startPluginRuntimeCleanup(entry);
  this._cleanupPluginContributions(entry);
  this._plugins.delete(pluginKey);

  if (source === "community" && options.removePreferences !== false && this._preferencesManager) {
    const disabled = this._preferencesManager.getDisabledPlugins();
    if (Array.isArray(disabled) && disabled.includes(pluginId)) {
      this._preferencesManager.setDisabledPlugins(disabled.filter((id) => id !== pluginId));
    }
  }

  this._refreshRouteRegistryForEntry(entry);
}

export function reconcileMissingPluginDirectories(this: any, options: any = {}) {
  const removed = [];
  for (const entry of [...this._plugins.values()]) {
    if (!this._isMissingReconcileablePlugin(entry)) continue;
    log.warn(`community plugin "${entry.id}" directory missing, reconciling stale registry entry: ${entry.pluginDir}`);
    this._forgetPluginEntry(entry, { removePreferences: true });
    removed.push({
      id: entry.id,
      pluginKey: entry.pluginKey,
      source: normalizePluginSource(entry.source),
      pluginDir: entry.pluginDir,
    });
  }
  if (removed.length > 0 && options.emitUiChanged !== false) {
    this._bus?.emit({ type: "plugin_ui_changed" });
  }
  return removed;
}

export function annotateShadowing(this: any) {
  for (const entry of this._plugins.values()) {
    entry.shadowedBy = null;
    entry.shadowedByPluginKey = null;
    entry.shadows = [];
  }
  const byId = new Map();
  for (const entry of this._plugins.values()) {
    if (!byId.has(entry.id)) byId.set(entry.id, []);
    byId.get(entry.id).push(entry);
  }
  for (const entries of byId.values()) {
    const loaded = entries
      .filter((entry) => entry.status === "loaded")
      .sort((a, b) => pluginSourcePriority(a.source) - pluginSourcePriority(b.source));
    const active = loaded[0] || null;
    if (!active) continue;
    active.shadows = loaded.slice(1).map((entry) => entry.pluginKey);
    for (const entry of loaded.slice(1)) {
      entry.shadowedBy = active.source;
      entry.shadowedByPluginKey = active.pluginKey;
    }
  }
}

export function scan(this: any) {
  const results = [];
  const seen = new Set();
  for (let i = 0; i < this._pluginsDirs.length; i++) {
    const dir = this._pluginsDirs[i];
    const source = i === 0 ? "builtin" : "community";
    if (!fs.existsSync(dir)) continue;
    for (const entry of fs.readdirSync(dir, { withFileTypes: true })) {
      if (!entry.isDirectory() || entry.name.startsWith(".")) continue;
      const dirKey = `${source}:${entry.name}`;
      if (seen.has(dirKey)) continue;
      seen.add(dirKey);
      const pluginDir = path.join(dir, entry.name);
      try {
        const desc = this._readPluginDescriptor(pluginDir, entry.name);
        desc.source = source;
        desc.pluginKey = createPluginKey(source, desc.id);
        const idKey = `${source}:id:${desc.id}`;
        if (seen.has(idKey)) {
          log.warn(`plugin id "${desc.id}" 鍐茬獊锛坰ource "${source}", 鐩綍 "${entry.name}"锛夛紝璺宠繃`);
          continue;
        }
        seen.add(idKey);
        results.push(desc);
      } catch (err) {
        log.error(`failed to read plugin "${entry.name}": ${err.message}`);
      }
    }
  }
  this._scanned = results;
  this.reconcileMissingPluginDirectories();
  return results;
}

export function readPluginDescriptorInternal(this: any, pluginDir, dirName) {
  const formatIssue = detectIncompatiblePluginFormat(pluginDir);
  const manifestPath = path.join(pluginDir, "manifest.json");
  let manifest = null;
  if (fs.existsSync(manifestPath)) {
    manifest = JSON.parse(fs.readFileSync(manifestPath, "utf-8"));
  }
  const id = manifest?.id || formatIssue?.id || dirName;
  const name = manifest?.name || formatIssue?.name || dirName;
  const version = manifest?.version || formatIssue?.version || "0.0.0";
  const description = manifest?.description || "";
  const uiHostCapabilities = normalizeUiHostCapabilities(manifest?.ui?.hostCapabilities, id);
  const configSchema = manifest?.contributes?.configuration
    ? normalizePluginConfigSchema(id, manifest.contributes.configuration)
    : normalizePluginConfigSchema(id, {});
  const contributions = [];
  for (const dir of KNOWN_CONTRIBUTION_DIRS) {
    if (fs.existsSync(path.join(pluginDir, dir))) addContribution(contributions, dir);
  }
  if (fs.existsSync(path.join(pluginDir, "extensions"))) addContribution(contributions, "extensions");
  const hasLifecycle = resolvePluginEntry(pluginDir) !== null;
  if (hasLifecycle) addContribution(contributions, "lifecycle");
  if (manifest?.contributes?.configuration && hasConfigProperties(configSchema)) {
    addContribution(contributions, "configuration");
  }
  const trust = manifest?.trust === "full-access" ? "full-access" : "restricted";
  const hidden = !!manifest?.hidden;
  const activationEvents = normalizeActivationEvents(manifest?.activationEvents, hasLifecycle);
  const capabilities = normalizeCapabilityList(manifest?.capabilities);
  const sensitiveCapabilities = normalizeCapabilityList(manifest?.sensitiveCapabilities);
  const aliases = normalizePluginAliases(manifest?.aliases, id);
  return {
    id,
    aliases,
    name,
    version,
    description,
    pluginDir,
    manifest,
    contributions,
    trust,
    hidden,
    uiHostCapabilities,
    configSchema,
    activationEvents,
    capabilities,
    sensitiveCapabilities,
    hasLifecycle,
    formatIssue,
    source: undefined as any,
    pluginKey: undefined as any,
  };
}
