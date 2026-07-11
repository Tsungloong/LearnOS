export function loadConfiguration(this: any, entry) {
  const schema = entry.configSchema;
  if (!schema || Object.keys(schema.properties || {}).length === 0) return;
  this._configSchemas.push({
    pluginId: entry.id,
    pluginKey: entry.pluginKey,
    source: entry.source,
    schema,
  });
}

export function resolveConfigEntry(this: any, pluginId, options: any = {}) {
  if (options.source || options.pluginKey) return this._resolvePluginEntry(pluginId, options);
  return this.findPluginEntry({ id: pluginId, source: "community" })
    || this._resolvePluginEntry(pluginId, options);
}

export function getConfigSchema(this: any, pluginId, options: any = {}) {
  const entry = this._resolveConfigEntry(pluginId, options);
  if (!entry) return null;
  return this._configSchemas.find((schema) => schema.pluginKey === entry.pluginKey)?.schema ?? null;
}

export function getAllConfigSchemas(this: any) {
  return [...this._configSchemas];
}

export function getConfig(this: any, pluginId, options: any = {}) {
  const entry = this._resolveConfigEntry(pluginId, options);
  if (!entry?.ctx?.config) return null;
  return {
    pluginId,
    pluginKey: entry.pluginKey,
    source: entry.source,
    schema: entry.ctx.config.getSchema(),
    values: entry.ctx.config.getAll({ ...options, redacted: true }),
  };
}

export function setConfig(this: any, pluginId, values, options: any = {}) {
  const entry = this._resolveConfigEntry(pluginId, options);
  if (!entry?.ctx?.config) throw new Error(`Plugin "${pluginId}" not found`);
  const nextValues = entry.ctx.config.setMany(values, options);
  this._bus?.emit({ type: "plugin_config_changed", pluginId, scope: options.scope || "global" });
  return {
    pluginId,
    pluginKey: entry.pluginKey,
    source: entry.source,
    schema: entry.ctx.config.getSchema(),
    values: entry.ctx.config.getAll({ ...options, redacted: true }),
    rawValues: nextValues,
  };
}
