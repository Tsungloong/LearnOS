/**
 * ProviderRegistry — 声明式 provider 插件注册表
 *
 * 职责：
 *   - 管理所有已知 provider 的静态声明（能力、协议、认证类型）
 *   - 将插件声明与 added-models.yaml 用户配置合并为 ProviderEntry
 *   - 读取 provider 凭证（api_key / base_url / api）
 *   - 管理 provider 的模型列表（CRUD + 持久化）
 *
 * 设计来源：OpenClaw 的插件注册表模式
 */

import fs from "fs";
import path from "path";
import YAML from "js-yaml";
import { atomicWriteSync, safeReadYAMLSync } from "../shared/safe-fs.ts";
import {
  normalizeProviderHeaders,
  normalizeProviderAuthType,
} from "../shared/provider-auth.ts";
import { validateProviderRuntime } from "./media-runtime-contract.ts";
import {
  DELETED_PROVIDERS_KEY,
  cloneData,
  normalizeDeletedProviders,
  normalizeProviderUserConfigMap,
  stripProviderRuntimeMetaMap,
  normalizeProviderSource,
  normalizeCapabilities,
} from "./provider-registry/normalization.ts";
import { ProviderCredentialService } from "./provider-registry/credentials.ts";
import { ProviderConfigurationService } from "./provider-registry/configuration.ts";
import { ProviderCatalog } from "./provider-registry/listing.ts";
import { ProviderModelConfigurationService } from "./provider-registry/crud.ts";

import { dashscopePlugin } from "../lib/providers/dashscope.ts";
import { openaiPlugin } from "../lib/providers/openai.ts";
import { anthropicPlugin } from "../lib/providers/anthropic.ts";
import { deepseekPlugin } from "../lib/providers/deepseek.ts";
import { geminiPlugin } from "../lib/providers/gemini.ts";
import { openrouterPlugin } from "../lib/providers/openrouter.ts";
import { ollamaPlugin } from "../lib/providers/ollama.ts";
import { minimaxPlugin } from "../lib/providers/minimax.ts";
import { minimaxTokenPlanPlugin } from "../lib/providers/minimax-token-plan.ts";
import { openaiCodexOAuthPlugin } from "../lib/providers/openai-codex-oauth.ts";
// 中国
import { siliconflowPlugin } from "../lib/providers/siliconflow.ts";
import { zhipuPlugin } from "../lib/providers/zhipu.ts";
import { moonshotPlugin } from "../lib/providers/moonshot.ts";
import { baichuanPlugin } from "../lib/providers/baichuan.ts";
import { stepfunPlugin } from "../lib/providers/stepfun.ts";
import { volcenginePlugin } from "../lib/providers/volcengine.ts";
import { volcengineSpeechPlugin } from "../lib/providers/volcengine-speech.ts";
import { hunyuanPlugin } from "../lib/providers/hunyuan.ts";
import { baiduCloudPlugin } from "../lib/providers/baidu-cloud.ts";
import { modelscopePlugin } from "../lib/providers/modelscope.ts";
import { infiniPlugin } from "../lib/providers/infini.ts";
import { mimoPlugin } from "../lib/providers/mimo.ts";
import { mimoTokenPlanPlugin } from "../lib/providers/mimo-token-plan.ts";
import { systemSpeechPlugin } from "../lib/providers/system-speech.ts";
// 国际
import { groqPlugin } from "../lib/providers/groq.ts";
import { togetherPlugin } from "../lib/providers/together.ts";
import { fireworksPlugin } from "../lib/providers/fireworks.ts";
import { mistralPlugin } from "../lib/providers/mistral.ts";
import { perplexityPlugin } from "../lib/providers/perplexity.ts";
import { xaiPlugin } from "../lib/providers/xai.ts";
// Coding Plan
import { dashscopeCodingPlugin } from "../lib/providers/dashscope-coding.ts";
import { kimiCodingPlugin } from "../lib/providers/kimi-coding.ts";
import { volcegineCodingPlugin } from "../lib/providers/volcengine-coding.ts";

const BUILTIN_PLUGINS = [
  dashscopePlugin,
  openaiPlugin,
  anthropicPlugin,
  deepseekPlugin,
  geminiPlugin,
  openrouterPlugin,
  ollamaPlugin,
  minimaxPlugin,
  minimaxTokenPlanPlugin,
  openaiCodexOAuthPlugin,
  // 中国
  siliconflowPlugin,
  zhipuPlugin,
  moonshotPlugin,
  baichuanPlugin,
  stepfunPlugin,
  volcenginePlugin,
  volcengineSpeechPlugin,
  hunyuanPlugin,
  baiduCloudPlugin,
  modelscopePlugin,
  infiniPlugin,
  mimoPlugin,
  mimoTokenPlanPlugin,
  systemSpeechPlugin,
  // 国际
  groqPlugin,
  togetherPlugin,
  fireworksPlugin,
  mistralPlugin,
  perplexityPlugin,
  xaiPlugin,
  // Coding Plan
  dashscopeCodingPlugin,
  kimiCodingPlugin,
  volcegineCodingPlugin,
];

// ── Types (JSDoc) ─────────────────────────────────────────────────────────────

/**
 * @typedef {object} ProviderPlugin
 * @property {string} id
 * @property {string} displayName
 * @property {"api-key"|"oauth"|"none"|"optional"} authType
 * @property {string} defaultBaseUrl
 * @property {string} defaultApi
 * @property {string} [authJsonKey] - OAuth provider 在 auth.json 中的 key（不同于 id 时）
 */

/**
 * @typedef {object} ProviderEntry
 * @property {string} id
 * @property {string} displayName
 * @property {"api-key"|"oauth"|"none"|"optional"} authType
 * @property {string} baseUrl        - 生效的 base URL（用户覆盖 > 插件默认）
 * @property {string} api            - 生效的 API 协议
 * @property {string} [authJsonKey]
 * @property {boolean} isBuiltin     - 是否为内置插件
 */

// ── ProviderRegistry ─────────────────────────────────────────────────────────

export class ProviderRegistry {
  declare private _addedModelsCache: any;
  declare private _addedModelsMtime: any;
  declare _entries: any;
  declare _hanakoHome: any;
  declare _plugins: any;
  declare private _catalog: ProviderCatalog;
  declare private _credentials: ProviderCredentialService;
  declare private _configuration: ProviderConfigurationService;
  declare private _modelConfiguration: ProviderModelConfigurationService;
  /**
   * @param {string} hanakoHome - 用户数据根目录（如 ~/.hanako-dev）
   */
  constructor(hanakoHome) {
    this._hanakoHome = hanakoHome;
    /** @type {Map<string, ProviderPlugin>} id → plugin */
    this._plugins = new Map();
    /** @type {Map<string, ProviderEntry>} id → entry（合并后） */
    this._entries = new Map();

    // mtime 缓存：避免热路径上重复读盘解析 YAML/JSON
    /** @private */ this._addedModelsCache = null;
    /** @private */ this._addedModelsMtime = 0;

    // 注册内置插件
    for (const plugin of BUILTIN_PLUGINS) {
      this._plugins.set(plugin.id, plugin);
    }
    this._catalog = new ProviderCatalog({
      getEntries: () => {
        if (this._entries.size === 0) this.reload();
        return this._entries;
      },
      loadUserConfig: () => this._loadAddedModels(),
      getAuthType: (providerId) => this.getAuthType(providerId),
      getCredentials: (providerId) => this.getCredentials(providerId),
    });
    this._credentials = new ProviderCredentialService({
      homePath: this._hanakoHome,
      getAll: () => this._catalog.getAll(),
      getEntry: (providerId) => this._catalog.get(providerId),
      getPlugin: (providerId) => this._plugins.get(providerId),
      loadUserConfig: () => this._loadAddedModels(),
    });
    this._configuration = new ProviderConfigurationService({
      homePath: this._hanakoHome,
      loadUserConfig: () => this._loadAddedModels(),
      saveUserConfig: (config, meta) => this._saveAddedModels(config, meta),
      getPlugin: (providerId) => this._plugins.get(providerId),
      deleteEntry: (providerId) => this._entries.delete(providerId),
      setEntry: (providerId, entry) => this._entries.set(providerId, entry),
      mergePlugin: (plugin, config, isBuiltin) => this._merge(plugin, config, isBuiltin),
      reload: () => this.reload(),
    });
    this._modelConfiguration = new ProviderModelConfigurationService({
      loadUserConfig: () => this._loadAddedModels(),
      saveUserConfig: (config, meta) => this._saveAddedModels(config, meta),
      getEntry: (providerId) => this._catalog.get(providerId),
      getDefaultModels: (providerId) => this._credentials.getDefaultModels(providerId),
      getDeletedProviderIds: () => {
        const existing = safeReadYAMLSync(
          path.join(this._hanakoHome, "added-models.yaml"),
          {},
          YAML,
        ) || {};
        return normalizeDeletedProviders(existing[DELETED_PROVIDERS_KEY]);
      },
      invalidateEntries: () => this._entries.clear(),
      removeProvider: (providerId) => this._configuration.remove(providerId),
    });
  }

  /**
   * 注册 provider 插件
   * 同一 id 注册两次会覆盖（方便测试/扩展）
   * @param {ProviderPlugin} plugin
   */
  register(plugin) {
    if (!plugin?.id) throw new Error("ProviderPlugin must have an id");
    validateProviderRuntime(plugin.runtime);
    this._plugins.set(plugin.id, plugin);
    // 让 reload() 在下次调用时重新合并
    this._entries.delete(plugin.id);
  }

  registerProviderContribution(plugin) {
    this.register(plugin);
  }

  /**
   * 一次性迁移：将 agent config.models.overrides 的模型能力字段迁移到 added-models.yaml
   * @param {string} agentsDir - agents 目录
   * @param {Function} [log] - 日志函数
   */
  migrateOverridesToAddedModels(agentsDir, log: (...args: any[]) => void = () => {}) {
    // 能力字段白名单：image 是新标准名；vision 是旧名，读到时转写为 image
    const CAPABILITY_KEYS = ["context", "maxOutput", "image", "video", "reasoning"];
    const userConfig = this._loadAddedModels();
    let changed = false;

    // 扫描所有 agent 的 config.yaml
    let agentDirs;
    try { agentDirs = fs.readdirSync(agentsDir, { withFileTypes: true }).filter(d => d.isDirectory()); }
    catch { return; }

    for (const dir of agentDirs) {
      const cfgPath = path.join(agentsDir, dir.name, "config.yaml");
      const cfg = safeReadYAMLSync(cfgPath, null, YAML);
      if (!cfg?.models?.overrides) continue;

      const overrides = cfg.models.overrides;
      let cfgChanged = false;

      for (const [modelId, ov] of Object.entries(overrides) as [string, any][]) {
        if (!ov || typeof ov !== "object") continue;
        const meta: any = {};
        // 旧字段 vision 重命名为 image（兼容两个版本后可删）
        if (ov.vision !== undefined && ov.image === undefined) {
          ov.image = ov.vision;
        }
        if (ov.vision !== undefined) {
          delete ov.vision;
          cfgChanged = true;
        }
        for (const key of CAPABILITY_KEYS) {
          if (ov[key] !== undefined) {
            meta[key] = ov[key];
            delete ov[key];
            cfgChanged = true;
          }
        }
        if (Object.keys(meta).length === 0) continue;

        // 找到对应 provider 并更新条目
        for (const [provName, prov] of Object.entries(userConfig) as [string, any][]) {
          if (!prov.models || !Array.isArray(prov.models)) continue;
          const idx = prov.models.findIndex(m => (typeof m === "object" ? m.id : m) === modelId);
          if (idx === -1) continue;
          const existing = typeof prov.models[idx] === "object" ? prov.models[idx] : { id: modelId };
          prov.models[idx] = { ...existing, ...meta };
          changed = true;
          log(`[migrate] override ${modelId}: ${Object.keys(meta).join(",")} → added-models.yaml`);
          break;
        }
      }

      // 清理空的 override 条目，保存 config.yaml
      if (cfgChanged) {
        for (const [modelId, ov] of Object.entries(overrides)) {
          if (ov && typeof ov === "object" && Object.keys(ov).length === 0) {
            delete overrides[modelId];
          }
        }
        if (Object.keys(overrides).length === 0) {
          delete cfg.models.overrides;
        }
        const header = "# HanaAgent 助手配置\n# 由设置页面管理，手动编辑也可以\n\n";
        const yamlStr = header + YAML.dump(cfg, { indent: 2, lineWidth: -1, sortKeys: false, quotingType: '"', forceQuotes: false });
        atomicWriteSync(cfgPath, yamlStr);
      }
    }

    if (changed) {
      this._saveAddedModels(userConfig);
      log("[migrate] model overrides migrated to added-models.yaml");
    }
  }

  /** 从 _hanakoHome 直接读 added-models.yaml（mtime 缓存，文件未变时跳过磁盘读取） */
  _loadAddedModels() {
    const ymlPath = path.join(this._hanakoHome, "added-models.yaml");
    try {
      const mtime = fs.statSync(ymlPath).mtimeMs;
      if (this._addedModelsCache && mtime === this._addedModelsMtime) {
        return cloneData(this._addedModelsCache);
      }
      const raw = safeReadYAMLSync(ymlPath, {}, YAML) || {};
      this._addedModelsCache = normalizeProviderUserConfigMap(raw.providers);
      this._addedModelsMtime = mtime;
      return cloneData(this._addedModelsCache);
    } catch {
      return {};
    }
  }

  /** Invalidates the Registry-owned added-models snapshot after an external file write. */
  invalidateUserConfigCache() {
    this._addedModelsCache = null;
    this._addedModelsMtime = 0;
  }

  /** 将 providers 对象写入 _hanakoHome/added-models.yaml */
  _saveAddedModels(providers, meta: any = {}) {
    const ymlPath = path.join(this._hanakoHome, "added-models.yaml");
    // 读取现有文件以保留 _migrated 等顶层元数据
    const existing = safeReadYAMLSync(ymlPath, {}, YAML) || {};
    const header =
      "# HanaAgent 供应商配置（全局，跨 agent 共享）\n" +
      "# 由设置页面管理\n\n";
    const data = { ...existing, providers: stripProviderRuntimeMetaMap(providers) };
    if (Array.isArray(meta.deletedProviders)) {
      const deletedProviders = normalizeDeletedProviders(meta.deletedProviders);
      if (deletedProviders.length > 0) data[DELETED_PROVIDERS_KEY] = deletedProviders;
      else delete data[DELETED_PROVIDERS_KEY];
    }
    const yamlStr = header + YAML.dump(data, {
      indent: 2,
      lineWidth: -1,
      sortKeys: false,
      quotingType: "\"",
      forceQuotes: false,
    });
    atomicWriteSync(ymlPath, yamlStr);
    // 写入后失效缓存，下次 _loadAddedModels 会重读
    this.invalidateUserConfigCache();
  }

  /**
   * 从 added-models.yaml 加载用户配置，与所有插件声明合并
   * 每次 added-models.yaml 变更后调用
   */
  reload() {
    this.invalidateUserConfigCache();
    this._entries.clear();
    const userConfig = this._loadAddedModels();

    // 1. 先处理所有已注册插件（内置 + 外部注册的）
    for (const [id, plugin] of this._plugins) {
      const uc = userConfig[id] || {};
      this._entries.set(id, this._merge(plugin, uc, true));
    }

    // 2. 处理 added-models.yaml 中有但没有对应插件的条目（用户自定义 provider）
    for (const [id, uc] of Object.entries(userConfig) as [string, any][]) {
      if (this._entries.has(id)) continue;
      // 没有插件声明，从配置推断
      const syntheticPlugin = {
        id,
        displayName: uc.display_name || id,
        authType: normalizeProviderAuthType(uc.auth_type),
        defaultBaseUrl: uc.base_url || "",
        defaultApi: uc.api || "openai-completions",
        runtime: uc.runtime,
        capabilities: uc.capabilities,
        source: { kind: "user" },
      };
      this._entries.set(id, this._merge(syntheticPlugin, uc, false));
    }
  }

  /**
   * 合并插件声明和用户配置
   * @private
   */
  _merge(plugin, userConfig, isBuiltin) {
    const runtime = plugin.runtime ? validateProviderRuntime(plugin.runtime) : null;
    const entry: any = {
      id: plugin.id,
      displayName: userConfig.display_name || plugin.displayName,
      authType: normalizeProviderAuthType(userConfig.auth_type || plugin.authType),
      baseUrl: userConfig.base_url || plugin.defaultBaseUrl,
      api: userConfig.api || plugin.defaultApi,
      headers: normalizeProviderHeaders(userConfig.headers || plugin.headers),
      authJsonKey: plugin.authJsonKey || plugin.id,
      isBuiltin,
      source: normalizeProviderSource(plugin, isBuiltin),
      ...(runtime ? { runtime } : {}),
    };
    entry.capabilities = normalizeCapabilities(plugin, entry);
    return entry;
  }

  /**
   * 获取所有 provider entry（已合并）
   * @returns {Map<string, ProviderEntry>}
   */
  getAll(): any {
    return this._catalog.getAll();
  }

  /**
   * 获取单个 provider entry
   * @param {string} providerId
   * @returns {ProviderEntry|null}
   */
  get(providerId): any {
    return this._catalog.get(providerId);
  }

  getProviderCapabilities(providerId): any {
    return this._catalog.getProviderCapabilities(providerId);
  }

  resolveChatProvider(providerId): any {
    return this._catalog.resolveChatProvider(providerId);
  }

  getChatProjection(providerId): any {
    return this._catalog.getChatProjection(providerId);
  }

  getChatModelIds(providerId): any[] {
    return this._catalog.getChatModelIds(providerId);
  }

  getMediaModels(providerId, capability): any[] {
    return this._catalog.getMediaModels(providerId, capability);
  }

  getMediaCredentialLanes(providerId, capability = "image_generation"): any[] {
    return this._catalog.getMediaCredentialLanes(providerId, capability);
  }

  getMediaProviderCredentialStatus(providerId, capability = "image_generation"): any {
    return this._catalog.getMediaProviderCredentialStatus(providerId, capability);
  }

  getMediaProviders(capability): any[] {
    return this._catalog.getMediaProviders(capability);
  }

  resolveMediaModel(ref): any {
    return this._catalog.resolveMediaModel(ref);
  }

  /**
   * 批量获取 provider entry
   * @param {string[]} providerIds
   * @returns {Map<string, ProviderEntry>}
   */
  getBatch(providerIds): any {
    return this._catalog.getBatch(providerIds);
  }

  /**
   * 列出所有 authType 为 "oauth" 的 provider id
   * @returns {string[]}
   */


  /**
   * 返回 added-models.yaml 的原始数据（不经过插件合并）
   * @returns {Record<string, any>}
   */
  getAllProvidersRaw(): any {
    return this._catalog.getAllProvidersRaw();
  }


  getOAuthProviderIds() {
    return this._credentials.getOAuthProviderIds();
  }

  getAuthJsonKey(providerId) {
    return this._credentials.getAuthJsonKey(providerId);
  }

  getDefaultModels(providerId) {
    return this._credentials.getDefaultModels(providerId);
  }

  setUserConfig(providerId, overrides) {
    return this._configuration.setUserConfig(providerId, overrides);
  }

  remove(providerId) {
    return this._configuration.remove(providerId);
  }

  isOAuth(providerId) {
    return this._credentials.isOAuth(providerId);
  }

  getAuthType(providerId) {
    return this._credentials.getAuthType(providerId);
  }

  allowsMissingApiKey(providerId, baseUrl = "") {
    return this._credentials.allowsMissingApiKey(providerId, baseUrl);
  }

  getCredentials(providerId) {
    return this._credentials.getCredentials(providerId);
  }

  _readOAuthEntry(authJsonKey) {
    return this._credentials.readOAuthEntry(authJsonKey);
  }

  clearAuthCache() {
    return this._credentials.clearAuthCache();
  }

  getProviderModels(providerId) {
    return this._credentials.getProviderModels(providerId);
  }

  _providerConfigIdForModelDefaults(providerId) {
    return this._modelConfiguration.providerConfigIdForModelDefaults(providerId);
  }

  getModelDefaultThinkingLevel(providerId, modelId) {
    return this._modelConfiguration.getModelDefaultThinkingLevel(providerId, modelId);
  }

  setModelDefaultThinkingLevel(providerId, modelId, level) {
    return this._modelConfiguration.setModelDefaultThinkingLevel(providerId, modelId, level);
  }

  addModel(providerId, model) {
    return this._modelConfiguration.addModel(providerId, model);
  }

  removeModel(providerId, modelId) {
    return this._modelConfiguration.removeModel(providerId, modelId);
  }

  updateModelEntry(providerId, modelId, meta) {
    return this._modelConfiguration.updateModelEntry(providerId, modelId, meta);
  }

  _ensureMediaConfig(userConfig, providerId, capability) {
    return this._modelConfiguration.ensureMediaConfig(userConfig, providerId, capability);
  }

  _mediaModelFallback(providerId, capability, modelId) {
    return this._modelConfiguration.mediaModelFallback(providerId, capability, modelId);
  }

  addMediaModel(providerId, capability, model) {
    return this._modelConfiguration.addMediaModel(providerId, capability, model);
  }

  updateMediaModelEntry(providerId, capability, modelId, patch) {
    return this._modelConfiguration.updateMediaModelEntry(providerId, capability, modelId, patch);
  }

  removeMediaModel(providerId, capability, modelId) {
    return this._modelConfiguration.removeMediaModel(providerId, capability, modelId);
  }

  saveProvider(providerId, data) {
    return this._modelConfiguration.saveProvider(providerId, data);
  }

  removeProvider(providerId) {
    return this._modelConfiguration.removeProvider(providerId);
  }

  getModelsByType(providerId, type) {
    return this._modelConfiguration.getModelsByType(providerId, type);
  }

  getAllModelsByType(type) {
    return this._modelConfiguration.getAllModelsByType(type);
  }
}
