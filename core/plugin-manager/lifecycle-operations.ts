import path from "path";
import { semverGte } from "../../lib/plugin-versioning.ts";
import { createPluginKey, log, normalizePluginSource } from "./shared.ts";

export function enqueue(this: any, fn) {
  const op = this._opQueue.then(fn);
  this._opQueue = op.catch((err) => {
    log.error(`op failed: ${err?.stack || err}`);
  });
  return op;
}

export function isFullAccessAllowed(this: any, entryOrDesc, options: any = {}) {
  if (entryOrDesc.source === "builtin") return true;
  if (entryOrDesc.source === "dev") return options.allowFullAccess === true;
  return this._preferencesManager?.getAllowFullAccessPlugins() || false;
}

export async function installPlugin(this: any, pluginDir, options: any = {}) {
  return this._enqueue(async () => {
    const dirName = path.basename(pluginDir);
    const source = normalizePluginSource(options.source);
    const desc = this._readPluginDescriptor(pluginDir, dirName);
    desc.source = source;
    desc.pluginKey = createPluginKey(source, desc.id);
    const existing = this.findPluginEntry({ id: options.pluginId || desc.id, source })
      || [...this._plugins.values()].find(
        (plugin: any) => plugin.source === source && path.basename(plugin.pluginDir) === dirName,
      );
    if (existing) {
      await this.unloadPlugin(existing.id, { pluginKey: existing.pluginKey });
      this._plugins.delete(existing.pluginKey);
    }

    const disabledList = source === "dev"
      ? []
      : (this._preferencesManager?.getDisabledPlugins() || []);

    const entry = this._entryFromDescriptor(desc, {
      status: "loading",
      activationState: "inactive",
      activationReason: null,
      instance: null,
      _disposables: [],
    });
    this._setPluginEntry(entry);

    if (disabledList.includes(desc.id)) {
      entry.status = "disabled";
      this._refreshRouteRegistryForEntry(entry);
      return entry;
    }

    if (desc.formatIssue) {
      entry.status = "incompatible";
      entry.error = desc.formatIssue.message;
      this._bus?.emit({ type: "plugin_ui_changed" });
      this._refreshRouteRegistryForEntry(entry);
      return entry;
    }

    if (desc.trust === "full-access" && !this._isFullAccessAllowed(entry, options)) {
      entry.status = "restricted";
      this._refreshRouteRegistryForEntry(entry);
      return entry;
    }

    const minVer = desc.manifest?.minAppVersion;
    if (minVer && !semverGte(this._appVersion, minVer)) {
      entry.status = "incompatible";
      entry.error = `requires app v${minVer}+, current v${this._appVersion}`;
      this._bus?.emit({ type: "plugin_ui_changed" });
      this._refreshRouteRegistryForEntry(entry);
      return entry;
    }

    try {
      await this._loadPluginWithBoundary(entry);
      entry.status = "loaded";
      entry.error = null;
    } catch (err) {
      entry.status = "failed";
      entry.error = err.message;
    }
    this._refreshRouteRegistryForEntry(entry);
    this._bus?.emit({ type: "plugin_ui_changed" });
    return entry;
  });
}

export async function removePlugin(this: any, pluginId, options: any = {}) {
  return this._enqueue(async () => {
    const entry = this._resolvePluginEntry(pluginId, options);
    if (!entry) throw new Error(`Plugin "${pluginId}" not found`);
    if (entry.source === "builtin") throw new Error(`Builtin plugin "${pluginId}" cannot be removed`);
    if (entry.status === "loaded" || entry.status === "failed") {
      await this.unloadPlugin(entry.id, { pluginKey: entry.pluginKey });
    }
    this._plugins.delete(entry.pluginKey);
    if (entry.source === "dev" || options.persist === false) {
      // Dev removal is scoped to the dev slot and must not change community preferences.
    } else if (this._preferencesManager) {
      const disabled = this._preferencesManager.getDisabledPlugins();
      this._preferencesManager.setDisabledPlugins(
        disabled.filter((id) => id !== entry.id),
      );
    } else {
      log.warn("removePlugin: preferencesManager unavailable, disabled list not updated");
    }
    this._refreshRouteRegistryForEntry(entry);
    this._bus?.emit({ type: "plugin_ui_changed" });
    return entry.pluginDir;
  });
}

export async function disablePlugin(this: any, pluginId, options: any = {}) {
  return this._enqueue(async () => {
    const entry = this._resolvePluginEntry(pluginId, options);
    if (!entry) throw new Error(`Plugin "${pluginId}" not found`);
    if (entry.source === "builtin" && !this._isBuiltinPluginToggleAllowed(entry)) {
      throw new Error(`Builtin plugin "${pluginId}" cannot be disabled`);
    }
    if (entry.status === "loaded") {
      await this.unloadPlugin(entry.id, { pluginKey: entry.pluginKey });
    }
    entry.status = "disabled";
    if (entry.source === "dev" || options.persist === false) {
      // Dev enablement is scoped to the dev slot and must not change community preferences.
    } else if (this._preferencesManager) {
      const disabled = this._preferencesManager.getDisabledPlugins();
      if (!disabled.includes(entry.id)) {
        this._preferencesManager.setDisabledPlugins([...disabled, entry.id]);
      }
    } else {
      log.warn("disablePlugin: preferencesManager unavailable, preference not persisted");
    }
    this._refreshRouteRegistryForEntry(entry);
    this._bus?.emit({ type: "plugin_ui_changed" });
  });
}

export async function enablePlugin(this: any, pluginId, options: any = {}) {
  return this._enqueue(async () => {
    const entry = this._resolvePluginEntry(pluginId, options);
    if (!entry) throw new Error(`Plugin "${pluginId}" not found`);
    if (entry.source === "builtin" && !this._isBuiltinPluginToggleAllowed(entry)) return;
    if (entry.source === "dev" || options.persist === false) {
      // Dev enablement is scoped to the dev slot and must not change community preferences.
    } else if (this._preferencesManager) {
      const disabled = this._preferencesManager.getDisabledPlugins();
      this._preferencesManager.setDisabledPlugins(
        disabled.filter((id) => id !== entry.id),
      );
    } else {
      log.warn("enablePlugin: preferencesManager unavailable, preference not persisted");
    }
    if (entry.trust === "full-access" && !this._isFullAccessAllowed(entry, options)) {
      entry.status = "restricted";
      this._bus?.emit({ type: "plugin_ui_changed" });
      return entry;
    }
    if (entry.status === "loaded") {
      await this.unloadPlugin(entry.id, { pluginKey: entry.pluginKey });
    }
    try {
      await this._loadPluginWithBoundary(entry);
      entry.status = "loaded";
      entry.error = null;
    } catch (err) {
      entry.status = "failed";
      entry.error = err.message;
    }
    this._refreshRouteRegistryForEntry(entry);
    this._bus?.emit({ type: "plugin_ui_changed" });
    return entry;
  });
}

export async function setFullAccess(this: any, allow) {
  return this._enqueue(async () => {
    if (this._preferencesManager) {
      this._preferencesManager.setAllowFullAccessPlugins(allow);
    } else {
      log.warn("setFullAccess: preferencesManager unavailable, preference not persisted");
    }
    for (const entry of this._plugins.values()) {
      if ((entry.source !== "community" && !this._isBuiltinPluginToggleAllowed(entry)) || entry.trust !== "full-access") continue;
      const disabledList = this._preferencesManager?.getDisabledPlugins() || [];
      if (disabledList.includes(entry.id)) continue;

      if (allow && entry.status === "restricted") {
        try {
          await this._loadPluginWithBoundary(entry);
          entry.status = "loaded";
          entry.error = null;
        } catch (err) {
          entry.status = "failed";
          entry.error = err.message;
        }
        this._refreshRouteRegistryForEntry(entry);
      } else if (!allow && entry.status === "loaded") {
        await this.unloadPlugin(entry.id, { pluginKey: entry.pluginKey });
        entry.status = "restricted";
        this._refreshRouteRegistryForEntry(entry);
      }
    }
    this._bus?.emit({ type: "plugin_ui_changed" });
  });
}

export async function cleanupPluginEntry(this: any, entry) {
  const pluginId = entry.id;

  if (entry.instance) {
    if (typeof entry.instance.onunload === "function") {
      try {
        await entry.instance.onunload();
      } catch (err) {
        log.error(`"${pluginId}" onunload error: ${err.message}`);
      }
    }
    for (const disposable of entry._disposables.reverse()) {
      try {
        disposable();
      } catch (err) {
        log.error(`"${pluginId}" disposable error: ${err.message}`);
      }
    }
    entry._disposables = [];
  }
  entry.instance = null;
  entry.activationState = entry.hasLifecycle ? "inactive" : "none";
  this._cleanupPluginContributions(entry);
}

export async function unloadPlugin(this: any, pluginId, options: any = {}) {
  const entry = this._resolvePluginEntry(pluginId, options);
  if (!entry) return;

  entry._loadCancelled = true;
  await this._cleanupPluginEntry(entry);

  entry.status = "unloaded";
  this._refreshRouteRegistryForEntry(entry);
}
