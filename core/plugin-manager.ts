import path from "path";
import * as activation from "./plugin-manager/activation.ts";
import * as configuration from "./plugin-manager/configuration.ts";
import * as contributionLoaders from "./plugin-manager/contribution-loaders.ts";
import * as diagnostics from "./plugin-manager/diagnostics.ts";
import * as lifecycleOperations from "./plugin-manager/lifecycle-operations.ts";
import * as scanner from "./plugin-manager/scanner.ts";
import * as uiContributionLoaders from "./plugin-manager/ui-contribution-loaders.ts";
import { DEFAULT_PLUGIN_LOAD_TIMEOUT_MS } from "./plugin-manager/shared.ts";

/**
 * Public plugin manager facade.
 *
 * Implementations live in responsibility-focused modules and are invoked with
 * the facade instance as `this`. Keeping every method on this prototype
 * preserves the public API, override points, and internal dynamic dispatch.
 */
export class PluginManager {
  declare _agentTemplates: any;
  declare _appVersion: any;
  declare _bus: any;
  declare _commands: any;
  declare _configSchemas: any;
  declare _dataDir: any;
  declare _extensionFactories: any;
  declare _getSessionPath: any;
  declare _loadTimeoutMs: any;
  declare _logSink: any;
  declare _opQueue: any;
  declare _pages: any;
  declare _plugins: any;
  declare _pluginsDirs: any;
  declare _preferencesManager: any;
  declare _providerPlugins: any;
  declare _registerSessionFile: any;
  declare _routeApps: any;
  declare _runtimeContext: any;
  declare _scanned: any;
  declare _settingsTabs: any;
  declare _skillPaths: any;
  declare _slashRegistry: any;
  declare _tools: any;
  declare _widgets: any;
  declare routeRegistry: any;

  constructor({
    pluginsDirs,
    pluginsDir,
    dataDir,
    bus,
    preferencesManager,
    appVersion,
    getSessionPath,
    registerSessionFile,
    slashRegistry,
    loadTimeoutMs,
    lifecycleTimeoutMs,
    logSink,
    runtimeContext,
  }) {
    this._pluginsDirs = pluginsDirs || (pluginsDir ? [pluginsDir] : []);
    this._dataDir = dataDir;
    this._bus = bus;
    this._preferencesManager = preferencesManager || null;
    this._appVersion = appVersion || "0.0.0";
    this._getSessionPath = getSessionPath || (() => null);
    this._registerSessionFile = registerSessionFile || null;
    this._logSink = typeof logSink === "function" ? logSink : null;
    this._runtimeContext = runtimeContext || null;
    this._plugins = new Map();
    this._scanned = [];
    this._opQueue = Promise.resolve();
    this.routeRegistry = new Map();
    this._routeApps = new Map();

    this._tools = [];
    this._commands = [];
    this._skillPaths = [];
    this._agentTemplates = [];
    this._providerPlugins = [];
    this._configSchemas = [];
    this._extensionFactories = [];
    this._pages = [];
    this._widgets = [];
    this._settingsTabs = [];

    this._slashRegistry = slashRegistry || null;
    const timeoutMs = Number(loadTimeoutMs ?? lifecycleTimeoutMs);
    this._loadTimeoutMs = Number.isFinite(timeoutMs) && timeoutMs > 0
      ? timeoutMs
      : DEFAULT_PLUGIN_LOAD_TIMEOUT_MS;
  }

  _entryFromDescriptor(desc, overrides: any = {}) {
    return scanner.entryFromDescriptor.call(this, desc, overrides);
  }

  _setPluginEntry(entry) {
    return scanner.setPluginEntry.call(this, entry);
  }

  _entriesForId(pluginId) {
    return scanner.entriesForId.call(this, pluginId);
  }

  findPluginEntry({ id, source, pluginKey, pluginDir }: any = {}) {
    return scanner.findPluginEntry.call(this, { id, source, pluginKey, pluginDir });
  }

  _resolvePluginEntry(pluginId, options: any = {}) {
    return scanner.resolvePluginEntryById.call(this, pluginId, options);
  }

  _isBuiltinPluginToggleAllowed(entry) {
    return scanner.isBuiltinPluginToggleAllowed.call(this, entry);
  }

  _getPreferredEntryForId(pluginId) {
    return scanner.getPreferredEntryForId.call(this, pluginId);
  }

  _getRuntimeEntryForId(pluginId) {
    return scanner.getRuntimeEntryForId.call(this, pluginId);
  }

  _isPluginKeyRuntimeActive(pluginKey) {
    return scanner.isPluginKeyRuntimeActive.call(this, pluginKey);
  }

  _refreshRouteRegistryForId(pluginId) {
    return scanner.refreshRouteRegistryForId.call(this, pluginId);
  }

  _refreshRouteRegistryForEntry(entry) {
    return scanner.refreshRouteRegistryForEntry.call(this, entry);
  }

  _isMissingReconcileablePlugin(entry) {
    return scanner.isMissingReconcileablePlugin.call(this, entry);
  }

  _cleanupPluginContributions(entry) {
    return scanner.cleanupPluginContributions.call(this, entry);
  }

  _startPluginRuntimeCleanup(entry) {
    return scanner.startPluginRuntimeCleanup.call(this, entry);
  }

  _forgetPluginEntry(entry, options: any = {}) {
    return scanner.forgetPluginEntry.call(this, entry, options);
  }

  reconcileMissingPluginDirectories(options: any = {}) {
    return scanner.reconcileMissingPluginDirectories.call(this, options);
  }

  _annotateShadowing() {
    return scanner.annotateShadowing.call(this);
  }

  scan() {
    return scanner.scan.call(this);
  }

  _readPluginDescriptor(pluginDir, dirName) {
    return scanner.readPluginDescriptorInternal.call(this, pluginDir, dirName);
  }

  async loadAll() {
    return activation.loadAll.call(this);
  }

  async _loadPluginWithBoundary(entry) {
    return activation.loadPluginWithBoundary.call(this, entry);
  }

  async _withLoadTimeout(entry, promise, stage) {
    return activation.withLoadTimeout.call(this, entry, promise, stage);
  }

  async _runLoadStage(entry, stage, fn) {
    return activation.runLoadStage.call(this, entry, stage, fn);
  }

  async _runLoadStageIf(entry, condition, stage, fn) {
    return activation.runLoadStageIf.call(this, entry, condition, stage, fn);
  }

  _hasContributionDir(entry, dirName) {
    return activation.hasContributionDir.call(this, entry, dirName);
  }

  _assertActiveLoad(entry, loadToken) {
    return activation.assertActiveLoad.call(this, entry, loadToken);
  }

  async _loadPlugin(entry, loadToken) {
    return activation.loadPlugin.call(this, entry, loadToken);
  }

  async _activatePluginEntry(entry, reason: any = {}, loadToken = entry._loadToken) {
    return activation.activatePluginEntry.call(this, entry, reason, loadToken);
  }

  async activatePlugin(pluginId, reason: any = {}, options = {}) {
    return activation.activatePlugin.call(this, pluginId, reason, options);
  }

  async activatePluginRoute(pluginId, routePath) {
    return activation.activatePluginRoute.call(this, pluginId, routePath);
  }

  async _loadTools(entry) {
    return contributionLoaders.loadTools.call(this, entry);
  }

  addTool(pluginId, toolDef, options: any = {}) {
    return contributionLoaders.addTool.call(this, pluginId, toolDef, options);
  }

  getPluginTool(pluginId, toolName, options: any = {}) {
    return contributionLoaders.getPluginTool.call(this, pluginId, toolName, options);
  }

  async executePluginTool(tool, { toolCallId, input = {}, runtimeCtx = {} }: any = {}) {
    return contributionLoaders.executePluginTool.call(this, tool, { toolCallId, input, runtimeCtx });
  }

  getAllTools(options: any = {}) {
    return contributionLoaders.getAllTools.call(this, options);
  }

  async _loadSkillPaths(entry) {
    return contributionLoaders.loadSkillPaths.call(this, entry);
  }

  getSkillPaths(options: any = {}) {
    return contributionLoaders.getSkillPaths.call(this, options);
  }

  async _loadCommands(entry) {
    return contributionLoaders.loadCommands.call(this, entry);
  }

  getAllCommands(options: any = {}) {
    return contributionLoaders.getAllCommands.call(this, options);
  }

  async _loadRoutes(entry) {
    return uiContributionLoaders.loadRoutes.call(this, entry);
  }

  async _loadExtensions(entry) {
    return uiContributionLoaders.loadExtensions.call(this, entry);
  }

  _loadConfiguration(entry) {
    return configuration.loadConfiguration.call(this, entry);
  }

  _resolveConfigEntry(pluginId, options: any = {}) {
    return configuration.resolveConfigEntry.call(this, pluginId, options);
  }

  getConfigSchema(pluginId, options: any = {}) {
    return configuration.getConfigSchema.call(this, pluginId, options);
  }

  getAllConfigSchemas() {
    return configuration.getAllConfigSchemas.call(this);
  }

  getConfig(pluginId, options: any = {}) {
    return configuration.getConfig.call(this, pluginId, options);
  }

  setConfig(pluginId, values, options: any = {}) {
    return configuration.setConfig.call(this, pluginId, values, options);
  }

  _loadPage(entry) {
    return uiContributionLoaders.loadPage.call(this, entry);
  }

  _loadWidget(entry) {
    return uiContributionLoaders.loadWidget.call(this, entry);
  }

  _loadSettingsTab(entry) {
    return uiContributionLoaders.loadSettingsTab.call(this, entry);
  }

  async _loadAgentTemplates(entry) {
    return contributionLoaders.loadAgentTemplates.call(this, entry);
  }

  getAgentTemplates(options: any = {}) {
    return contributionLoaders.getAgentTemplates.call(this, options);
  }

  async _loadProviders(entry) {
    return contributionLoaders.loadProviders.call(this, entry);
  }

  getProviderPlugins(options: any = {}) {
    return contributionLoaders.getProviderPlugins.call(this, options);
  }

  _enqueue(fn) {
    return lifecycleOperations.enqueue.call(this, fn);
  }

  readPluginDescriptor(pluginDir, dirName = path.basename(pluginDir)) {
    return this._readPluginDescriptor(pluginDir, dirName);
  }

  _isFullAccessAllowed(entryOrDesc, options: any = {}) {
    return lifecycleOperations.isFullAccessAllowed.call(this, entryOrDesc, options);
  }

  async installPlugin(pluginDir, options: any = {}) {
    return lifecycleOperations.installPlugin.call(this, pluginDir, options);
  }

  async removePlugin(pluginId, options: any = {}) {
    return lifecycleOperations.removePlugin.call(this, pluginId, options);
  }

  async disablePlugin(pluginId, options: any = {}) {
    return lifecycleOperations.disablePlugin.call(this, pluginId, options);
  }

  async enablePlugin(pluginId, options: any = {}) {
    return lifecycleOperations.enablePlugin.call(this, pluginId, options);
  }

  async setFullAccess(allow) {
    return lifecycleOperations.setFullAccess.call(this, allow);
  }

  async _cleanupPluginEntry(entry) {
    return lifecycleOperations.cleanupPluginEntry.call(this, entry);
  }

  async unloadPlugin(pluginId, options: any = {}) {
    return lifecycleOperations.unloadPlugin.call(this, pluginId, options);
  }

  getUserPluginsDir() {
    return diagnostics.getUserPluginsDir.call(this);
  }

  getAllowFullAccess() {
    return diagnostics.getAllowFullAccess.call(this);
  }

  isValidPluginDir(dirPath) {
    return diagnostics.isValidPluginDir.call(this, dirPath);
  }

  getRouteApp(pluginId) {
    return diagnostics.getRouteApp.call(this, pluginId);
  }

  getExtensionFactories() {
    return diagnostics.getExtensionFactories.call(this);
  }

  getPages(options: any = {}) {
    return diagnostics.getPages.call(this, options);
  }

  getWidgets(options: any = {}) {
    return diagnostics.getWidgets.call(this, options);
  }

  getSettingsTabs(options: any = {}) {
    return diagnostics.getSettingsTabs.call(this, options);
  }

  getDiagnostics() {
    return diagnostics.getDiagnostics.call(this);
  }

  getUiHostCapabilityGrants() {
    return diagnostics.getUiHostCapabilityGrants.call(this);
  }

  getPlugin(id, options: any = {}) {
    return diagnostics.getPlugin.call(this, id, options);
  }

  listPlugins(options: any = {}) {
    return diagnostics.listPlugins.call(this, options);
  }
}
