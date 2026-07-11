import fs from "fs";
import path from "path";
import { createPluginContext } from "../plugin-context.ts";
import { freshImport } from "../fresh-import.ts";
import { semverGte } from "../../lib/plugin-versioning.ts";
import {
  PluginLoadTimeoutError,
  activationMatches,
  log,
  pluginDataDirForEntry,
  resolvePluginEntry,
} from "./shared.ts";

export async function loadAll(this: any) {
  this.reconcileMissingPluginDirectories();
  const descriptors = this._scanned.length > 0 ? this._scanned : this.scan();
  const disabledList = this._preferencesManager?.getDisabledPlugins() || [];
  for (const desc of descriptors) {
    const entry = this._entryFromDescriptor(desc, {
      status: "loading",
      activationState: "inactive",
      activationReason: null,
      instance: null,
      _disposables: [],
    });

    if ((entry.source === "community" || this._isBuiltinPluginToggleAllowed(entry)) && disabledList.includes(entry.id)) {
      entry.status = "disabled";
      this._setPluginEntry(entry);
      continue;
    }

    if (desc.formatIssue) {
      entry.status = "incompatible";
      entry.error = desc.formatIssue.message;
      this._setPluginEntry(entry);
      log.warn(`"${desc.id}" skipped: ${entry.error}`);
      continue;
    }

    if (desc.source === "community" && desc.trust === "full-access") {
      const allowed = this._preferencesManager?.getAllowFullAccessPlugins() || false;
      if (!allowed) {
        entry.status = "restricted";
        this._setPluginEntry(entry);
        continue;
      }
    }

    const minVer = desc.manifest?.minAppVersion;
    if (minVer && !semverGte(this._appVersion, minVer)) {
      entry.status = "incompatible";
      entry.error = `requires app v${minVer}+, current v${this._appVersion}`;
      this._setPluginEntry(entry);
      log.warn(`"${desc.id}" skipped: ${entry.error}`);
      continue;
    }

    this._setPluginEntry(entry);
    try {
      await this._loadPluginWithBoundary(entry);
      entry.status = "loaded";
      entry.error = null;
      this._refreshRouteRegistryForEntry(entry);
    } catch (err) {
      entry.status = "failed";
      entry.error = err.message;
      this._refreshRouteRegistryForEntry(entry);
      log.error(`plugin "${desc.id}" failed to load: ${err.message}`);
    }
  }
}

export async function loadPluginWithBoundary(this: any, entry) {
  const loadToken = Symbol(entry.id);
  entry._loadToken = loadToken;
  entry._loadCancelled = false;
  entry.error = null;
  const start = Date.now();
  log.log(`loading plugin "${entry.id}"...`);

  try {
    await this._withLoadTimeout(
      entry,
      this._loadPlugin(entry, loadToken),
      "load",
    );
    if (entry._loadToken !== loadToken || entry._loadCancelled) {
      throw new Error(`Plugin "${entry.id}" load was cancelled`);
    }
    log.log(`plugin "${entry.id}" loaded (${Date.now() - start}ms)`);
  } catch (err) {
    entry._loadCancelled = true;
    await this._cleanupPluginEntry(entry);
    throw err;
  }
}

export async function withLoadTimeout(this: any, entry, promise, stage) {
  let timer = null;
  try {
    return await Promise.race([
      promise,
      new Promise((_, reject) => {
        timer = setTimeout(() => {
          entry._loadCancelled = true;
          reject(new PluginLoadTimeoutError(entry.id, entry._loadStage || stage, this._loadTimeoutMs));
        }, this._loadTimeoutMs);
        timer.unref?.();
      }),
    ]);
  } finally {
    if (timer) clearTimeout(timer);
  }
}

export async function runLoadStage(this: any, entry, stage, fn) {
  const start = Date.now();
  entry._loadStage = stage;
  log.log(`loading "${entry.id}" ${stage}...`);
  try {
    const result = await fn();
    log.log(`loaded "${entry.id}" ${stage} (${Date.now() - start}ms)`);
    return result;
  } catch (err) {
    log.error(`"${entry.id}" ${stage} failed: ${err?.message || err}`);
    throw err;
  }
}

export async function runLoadStageIf(this: any, entry, condition, stage, fn) {
  if (!condition) return undefined;
  return this._runLoadStage(entry, stage, fn);
}

export function hasContributionDir(this: any, entry, dirName) {
  return fs.existsSync(path.join(entry.pluginDir, dirName));
}

export function assertActiveLoad(this: any, entry, loadToken) {
  if (entry._loadToken !== loadToken || entry._loadCancelled) {
    throw new Error(`Plugin "${entry.id}" load was cancelled`);
  }
}

export async function loadPlugin(this: any, entry, loadToken) {
  const accessLevel = (entry.source === "builtin" || entry.trust === "full-access")
    ? "full-access"
    : "restricted";
  entry.accessLevel = accessLevel;

  entry.ctx = createPluginContext({
    pluginId: entry.id,
    pluginKey: entry.pluginKey,
    source: entry.source,
    pluginDir: entry.pluginDir,
    dataDir: pluginDataDirForEntry(this._dataDir, entry),
    bus: this._bus,
    accessLevel,
    registerSessionFile: this._registerSessionFile,
    configSchema: entry.configSchema,
    logSink: this._logSink,
    runtimeContext: this._runtimeContext,
    permissions: entry.manifest?.permissions,
    capabilities: entry.capabilities,
    sensitiveCapabilities: entry.sensitiveCapabilities,
  });

  this._assertActiveLoad(entry, loadToken);
  await this._runLoadStageIf(entry, this._hasContributionDir(entry, "tools"), "tools", () => this._loadTools(entry));
  this._assertActiveLoad(entry, loadToken);
  await this._runLoadStageIf(entry, this._hasContributionDir(entry, "skills"), "skills", () => this._loadSkillPaths(entry));
  this._assertActiveLoad(entry, loadToken);
  await this._runLoadStageIf(entry, this._hasContributionDir(entry, "commands"), "commands", () => this._loadCommands(entry));
  this._assertActiveLoad(entry, loadToken);
  await this._runLoadStageIf(entry, this._hasContributionDir(entry, "agents"), "agent templates", () => this._loadAgentTemplates(entry));
  this._assertActiveLoad(entry, loadToken);
  await this._runLoadStageIf(entry, !!entry.manifest?.contributes?.configuration, "configuration", () => this._loadConfiguration(entry));

  if (accessLevel === "full-access") {
    this._assertActiveLoad(entry, loadToken);
    await this._runLoadStageIf(entry, this._hasContributionDir(entry, "routes"), "routes", () => this._loadRoutes(entry));
    this._assertActiveLoad(entry, loadToken);
    await this._runLoadStageIf(entry, this._hasContributionDir(entry, "extensions"), "extensions", () => this._loadExtensions(entry));
    this._assertActiveLoad(entry, loadToken);
    await this._runLoadStageIf(entry, this._hasContributionDir(entry, "providers"), "providers", () => this._loadProviders(entry));
    this._assertActiveLoad(entry, loadToken);
    await this._runLoadStageIf(entry, !!entry.manifest?.contributes?.page, "page", () => this._loadPage(entry));
    this._assertActiveLoad(entry, loadToken);
    await this._runLoadStageIf(entry, !!entry.manifest?.contributes?.widget, "widget", () => this._loadWidget(entry));
    this._assertActiveLoad(entry, loadToken);
    await this._runLoadStageIf(entry, !!entry.manifest?.contributes?.settingsTab, "settings tab", () => this._loadSettingsTab(entry));

    if (activationMatches(entry.activationEvents, { event: "onStartup" })) {
      this._assertActiveLoad(entry, loadToken);
      await this._activatePluginEntry(entry, { event: "onStartup" }, loadToken);
    }
  }
}

export async function activatePluginEntry(this: any, entry, reason: any = {}, loadToken = entry._loadToken) {
  if (!entry.hasLifecycle || entry.activationState === "activated") return entry;
  if (entry._activationPromise) return entry._activationPromise;

  entry.activationState = "activating";
  entry.activationReason = reason;
  const run = async () => {
    try {
      const indexPath = resolvePluginEntry(entry.pluginDir);
      const mod = await this._runLoadStage(entry, "lifecycle import", () => freshImport(indexPath));
      const PluginClass = mod.default;
      if (PluginClass && typeof PluginClass === "function") {
        const instance = new PluginClass();
        entry.instance = instance;
        instance.ctx = entry.ctx;
        instance.register = (disposable) => {
          if (typeof disposable !== "function") return;
          if (entry._loadToken !== loadToken || entry._loadCancelled) {
            try {
              disposable();
            } catch (err) {
              log.error(`"${entry.id}" late disposable error: ${err.message}`);
            }
            return;
          }
          entry._disposables.push(disposable);
        };
        instance.ctx.registerTool = (toolDef) => {
          const dispose = this.addTool(entry.id, toolDef, { pluginKey: entry.pluginKey, source: entry.source });
          if (entry._loadToken !== loadToken || entry._loadCancelled) {
            try {
              dispose();
            } catch (err) {
              log.error(`"${entry.id}" late dynamic tool cleanup error: ${err.message}`);
            }
            return () => {};
          }
          return dispose;
        };
        if (typeof instance.onload === "function") {
          this._assertActiveLoad(entry, loadToken);
          await this._runLoadStage(entry, "lifecycle onload", () => instance.onload());
        }
      }
      entry.activationState = "activated";
      entry.activationError = null;
      return entry;
    } catch (err) {
      entry.activationState = "failed";
      entry.activationError = err.message;
      throw err;
    } finally {
      entry._activationPromise = null;
    }
  };

  entry._activationPromise = this._withLoadTimeout(entry, run(), `activation ${reason.event || "manual"}`);
  return entry._activationPromise;
}

export async function activatePlugin(this: any, pluginId, reason: any = {}, options = {}) {
  const entry = this._resolvePluginEntry(pluginId, options);
  if (!entry) throw new Error(`Plugin "${pluginId}" not found`);
  if (!activationMatches(entry.activationEvents, reason)) return entry;
  return this._activatePluginEntry(entry, reason);
}

export async function activatePluginRoute(this: any, pluginId, routePath) {
  const entry = this._getRuntimeEntryForId(pluginId);
  if (!entry) return null;
  const page = this._pages.find((item) => item.pluginKey === entry.pluginKey && item.route === routePath);
  const widget = this._widgets.find((item) => item.pluginKey === entry.pluginKey && item.route === routePath);
  if (page) return this.activatePlugin(pluginId, { event: "onPageOpen", route: routePath }, { pluginKey: entry.pluginKey });
  if (widget) return this.activatePlugin(pluginId, { event: "onWidgetOpen", route: routePath }, { pluginKey: entry.pluginKey });
  return entry;
}
