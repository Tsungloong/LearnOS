/* eslint-disable prefer-rest-params */
/**
 * AgentManager — 多 Agent 生命周期管理
 *
 * 从 Engine 提取，负责 agent 的扫描/初始化/创建/切换/删除。
 * 不持有 engine 引用，通过构造器注入依赖。
 */
import fs from "fs";
import fsp from "fs/promises";
import path from "path";
import YAML from "js-yaml";
import { Agent } from "./agent.ts";
import { safeReadYAMLSync } from "../shared/safe-fs.ts";
import { createModuleLogger } from "../lib/debug-log.ts";
import { clearConfigCache } from "../lib/memory/config-loader.ts";
import { hasCompiledMemory, writeCompiledMemorySnapshot } from "../lib/memory/compiled-memory-snapshot.ts";
import { t } from "../lib/i18n.ts";
import { ActivityStore } from "../lib/desk/activity-store.ts";
import { createHash } from "crypto";
import {
  generateAgentId as _generateAgentId,
  generateDescription,
} from "./llm-utils.ts";
import { findModel, parseModelRef } from "../shared/model-ref.ts";
import { DEFAULT_HEARTBEAT_INTERVAL_MINUTES } from "../shared/default-workspace.ts";
import { relativePathInsideBase } from "./message-utils.ts";
import { detachAgentFromBundles } from "../lib/skill-bundles/store.ts";
import { assertKnownYuan, getAgentConfigRepairState } from "./yuan-registry.ts";
import * as agentListing from "./agent-manager/listing.ts";
import * as agentCreation from "./agent-manager/creation.ts";
import * as agentInstances from "./agent-manager/instances.ts";

const log = createModuleLogger("agent-mgr");
const DELETED_AGENT_TOMBSTONE = ".deleted-agent.json";

function writeStartupLog(startupLog, message) {
  if (typeof startupLog === "function") {
    startupLog(message);
  } else if (typeof startupLog?.log === "function") {
    startupLog.log(message);
  }
}

function writeStartupError(startupLog, message) {
  if (typeof startupLog?.error === "function") {
    startupLog.error(message);
  } else {
    writeStartupLog(startupLog, message);
  }
}

function normalizeAgentPluginMeta(raw) {
  if (!raw || typeof raw !== "object" || Array.isArray(raw)) {
    return {
      ownerPluginId: null,
      visibility: "public",
    };
  }
  const ownerPluginId = typeof raw.ownerPluginId === "string" && raw.ownerPluginId.trim()
    ? raw.ownerPluginId.trim()
    : null;
  const visibility = typeof raw.visibility === "string" && raw.visibility.trim()
    ? raw.visibility.trim()
    : "public";
  return {
    ownerPluginId,
    visibility,
    ...(typeof raw.kind === "string" && raw.kind.trim() ? { kind: raw.kind.trim() } : {}),
  };
}

function agentMatchesListOptions(agent, options: any = {}) {
  const ownerPluginId = typeof options.ownerPluginId === "string" && options.ownerPluginId.trim()
    ? options.ownerPluginId.trim()
    : null;
  const includePluginPrivate = options.includePluginPrivate === true;
  const plugin = normalizeAgentPluginMeta(agent?.plugin);
  if (ownerPluginId && plugin.ownerPluginId !== ownerPluginId) return false;
  if (
    (plugin.visibility === "plugin_private" || plugin.visibility === "private")
    && !includePluginPrivate
    && plugin.ownerPluginId !== ownerPluginId
  ) {
    return false;
  }
  return true;
}

function fallbackUserNameForLocale(locale) {
  return String(locale || "zh").startsWith("zh") ? "用户" : "User";
}

function renderIdentityTemplateForList(identityMd, cfg, agentId) {
  const agentName = cfg?.agent?.name || agentId;
  const userName = cfg?.user?.name || fallbackUserNameForLocale(cfg?.locale);
  return String(identityMd || "")
    .replace(/\{\{userName\}\}/g, userName)
    .replace(/\{\{agentName\}\}/g, agentName)
    .replace(/\{\{agentId\}\}/g, agentId);
}

export class AgentManager {
  declare _activeAgentId: any;
  declare _activityStores: any;
  declare _agentListCache: any;
  declare _agents: any;
  declare _d: any;
  declare _descRefreshPending: any;
  declare _memoryMaintenanceConcurrency: any;
  declare _memoryMaintenanceQueue: any;
  declare _memoryMaintenanceQueued: any;
  declare _memoryMaintenanceRunning: any;
  declare _runtimeInitConcurrency: any;
  declare _runtimeInitPromises: any;
  declare _runtimeInitQueue: any;
  declare _runtimeInitRunning: any;
  declare _switchQueue: any;
  /**
   * @param {object} deps
   * @param {string} deps.agentsDir
   * @param {string} deps.productDir
   * @param {string} deps.userDir
   * @param {string} deps.channelsDir
   * @param {() => import('./preferences-manager.ts').PreferencesManager} deps.getPrefs
   * @param {() => import('./model-manager.ts').ModelManager} deps.getModels
   * @param {() => object|null} deps.getHub
   * @param {() => import('./skill-manager.ts').SkillManager} deps.getSkills
   * @param {() => object} deps.getSearchConfig
   * @param {() => object} deps.resolveUtilityConfig
   * @param {() => object} deps.getSharedModels
   * @param {() => import('./channel-manager.ts').ChannelManager} deps.getChannelManager
   * @param {() => import('./session-coordinator.ts').SessionCoordinator} deps.getSessionCoordinator
   */
  constructor(deps) {
    this._d = deps;
    this._agents = new Map();
    this._activeAgentId = null;
    this._switchQueue = Promise.resolve();
    this._activityStores = new Map();
    this._agentListCache = null;       // { raw: [{id,name,yuan,identity}], ts: number }
    this._descRefreshPending = false;
    this._runtimeInitPromises = new Map();
    this._runtimeInitQueue = [];
    this._runtimeInitRunning = 0;
    this._runtimeInitConcurrency = 2;
    this._memoryMaintenanceQueue = [];
    this._memoryMaintenanceQueued = new Set();
    this._memoryMaintenanceRunning = 0;
    this._memoryMaintenanceConcurrency = 1;
  }

  /** 清除 listAgents 缓存（agent 增删改时调用） */
  invalidateAgentListCache() { this._agentListCache = null; }

  /** 重建所有已初始化 agent 的 _systemPrompt（花名册变更时调用） */
  _rebuildAllAgentSystemPrompts() {
    for (const [id, agent] of this._agents) {
      if (!agent.runtimeInitialized) continue;
      try {
        agent._systemPrompt = agent.buildSystemPrompt({
          forceMemoryEnabled: agent._memoryMasterEnabled,
        });
      } catch (err) {
        log.warn(`rebuild systemPrompt for ${id} failed: ${err?.message || err}`);
      }
    }
  }

  get agents() { return this._agents; }
  get activeAgentId() { return this._activeAgentId; }
  set activeAgentId(id) { this._activeAgentId = id; }
  get switching() { return this._switchQueue !== Promise.resolve(); }

  /** 当前焦点 agent */
  get agent() { return this._agents.get(this._activeAgentId); }

  /** 按 ID 获取 agent */
  getAgent(agentId) { return this._agents.get(agentId) || null; }

  _deletedAgentTombstonePath(agentId) {
    return path.join(this._d.agentsDir, agentId, DELETED_AGENT_TOMBSTONE);
  }

  _readDeletedAgentInfo(agentId) {
    const agentDir = path.join(this._d.agentsDir, agentId);
    const tombstonePath = this._deletedAgentTombstonePath(agentId);
    if (!fs.existsSync(tombstonePath)) return null;
    let tombstone: any = {};
    try {
      tombstone = JSON.parse(fs.readFileSync(tombstonePath, "utf-8"));
    } catch {}
    let cfg: any = {};
    try {
      cfg = safeReadYAMLSync(path.join(agentDir, "config.yaml"), {}, YAML);
    } catch {}
    const name = tombstone.agentName || cfg.agent?.name || agentId;
    return {
      id: agentId,
      name,
      agentName: name,
      yuan: tombstone.yuan || cfg.agent?.yuan || "hanako",
      deletedAt: tombstone.deletedAt || null,
    };
  }

  isAgentDeleted(agentId) {
    if (!agentId) return false;
    return !!this._readDeletedAgentInfo(agentId);
  }

  getDeletedAgentInfo(agentId) {
    if (!agentId) return null;
    return this._readDeletedAgentInfo(agentId);
  }

  // ── Activity Store（per-agent 懒缓存） ──

  get activityStores() { return this._activityStores; }

  getActivityStore(agentId) {
    let store = this._activityStores.get(agentId);
    if (!store) {
      const agDir = path.join(this._d.agentsDir, agentId);
      store = new ActivityStore(
        path.join(agDir, "desk", "activities.json"),
        path.join(agDir, "activity"),
      );
      this._activityStores.set(agentId, store);
    }
    return store;
  }

  // ── Init ──

  async initAllAgents(log, startId) {
    this._activeAgentId = startId;

    const entries = this._scanAgentDirs();
    const ids = new Set([this._activeAgentId, ...entries.map(e => e.name)].filter(Boolean));
    for (const agentId of ids) {
      await this._loadAgentConfigOnly(agentId, { required: agentId === this._activeAgentId });
    }

    let activeRuntimeReady = false;
    // 焦点 agent 先初始化 — 失败不阻塞启动，让用户能进应用修配置
    try {
      await this.ensureAgentRuntime(this._activeAgentId, {
        log,
        priority: "foreground",
        reason: "startup",
      });
      activeRuntimeReady = true;
    } catch (err) {
      writeStartupError(log, `焦点 agent "${this._activeAgentId}" init 失败: ${err.message}`);
      if (err.stack) writeStartupError(log, err.stack);
      // 仍然创建实例放入 map，让应用能启动。
      // 关键：必须至少把 config 加载进来，否则 agent.config.models.chat 读不到，
      // 下游会误判为"没配模型"，触发 session 创建跳过 / 记忆系统未启动等连锁崩溃（#414）。
      if (!this._agents.has(this._activeAgentId)) {
        await this._loadAgentConfigOnly(this._activeAgentId, { required: true });
      }
    }

    writeStartupLog(log, `[init] ${this._agents.size} 个 agent 已加载配置，焦点 runtime ${activeRuntimeReady ? "已就绪" : "待修复"}`);
  }

  async _loadAgentConfigOnly(agentId, { required = false } = {}) {
    if (this._agents.has(agentId)) return this._agents.get(agentId);
    if (this.isAgentDeleted(agentId)) {
      if (required) throw new Error(`agent "${agentId}" has been deleted`);
      return null;
    }

    const ag = this._createAgentInstance(agentId, () => ({}));
    ag.setGetOwnerIds(this._makeOwnerIdsFn(ag));
    try {
      ag.loadConfigOnly();
    } catch (err) {
      log.error(`agent "${agentId}" config load 失败: ${err.message}`);
      if (!required) return null;
    }
    this._registerAgent(agentId, ag);
    return ag;
  }

  async ensureAgentRuntime(agentId, options: any = {}) {
    if (!agentId) throw new Error("ensureAgentRuntime: agentId is required");
    let ag = this._agents.get(agentId);
    if (!ag) {
      ag = await this._loadAgentConfigOnly(agentId, { required: true });
    }
    if (!ag) throw new Error(t("error.agentNotFound", { id: agentId }));
    if (ag.runtimeInitialized === true) return ag;

    const existing = this._runtimeInitPromises.get(agentId);
    if (existing) return existing;

    const promise = new Promise((resolve, reject) => {
      this._runtimeInitQueue.push({
        agentId,
        priority: options.priority === "foreground" ? 0 : 1,
        log: options.log || (() => {}),
        resolve,
        reject,
      });
      this._pumpRuntimeInitQueue();
    });
    this._runtimeInitPromises.set(agentId, promise);
    return promise;
  }

  _pumpRuntimeInitQueue() {
    while (this._runtimeInitRunning < this._runtimeInitConcurrency && this._runtimeInitQueue.length) {
      this._runtimeInitQueue.sort((a, b) => a.priority - b.priority);
      const task = this._runtimeInitQueue.shift();
      this._runtimeInitRunning++;
      this._runRuntimeInitTask(task)
        .then(task.resolve, task.reject)
        .finally(() => {
          this._runtimeInitRunning--;
          this._runtimeInitPromises.delete(task.agentId);
          this._pumpRuntimeInitQueue();
        });
    }
  }

  async _runRuntimeInitTask(task) {
    const ag = this._agents.get(task.agentId);
    if (!ag) throw new Error(t("error.agentNotFound", { id: task.agentId }));
    if (ag.runtimeInitialized === true) return ag;
    if (typeof ag.init !== "function") return ag;

    const sharedModels = this._d.getSharedModels?.() || {};
    const resolveModel = (bareId) =>
      this._d.getModels().resolveModelWithCredentials(bareId);
    await ag.init(task.log, sharedModels, resolveModel);
    this._d.getSkills()?.syncAgentSkills?.(ag);
    this._d.getHub()?.scheduler?.startAgentHeartbeat?.(task.agentId, ag);
    return ag;
  }

  scheduleAgentMemoryMaintenance(agentId, reason = "manual", agentRef = null) {
    if (!agentId || this._memoryMaintenanceQueued.has(agentId)) return;
    this._memoryMaintenanceQueued.add(agentId);
    this._memoryMaintenanceQueue.push({ agentId, reason, agentRef });
    this._pumpMemoryMaintenanceQueue();
  }

  _pumpMemoryMaintenanceQueue() {
    while (this._memoryMaintenanceRunning < this._memoryMaintenanceConcurrency && this._memoryMaintenanceQueue.length) {
      const task = this._memoryMaintenanceQueue.shift();
      this._memoryMaintenanceRunning++;
      this._runMemoryMaintenanceTask(task)
        .catch((err) => {
          log.error(`记忆后台维护出错 (${task.agentId}, ${task.reason}): ${err.message}`);
        })
        .finally(() => {
          this._memoryMaintenanceQueued.delete(task.agentId);
          this._memoryMaintenanceRunning--;
          this._pumpMemoryMaintenanceQueue();
        });
    }
  }

  async _runMemoryMaintenanceTask({ agentId, agentRef }) {
    const ag = agentRef || this._agents.get(agentId);
    if (ag?.runtimeInitialized !== true || !ag.memoryTicker) return;
    await ag.memoryTicker.tick();
  }

  // ── List ──

  static AGENT_LIST_TTL = 30_000; // 30 秒

  listAgents(options: any = {}) {
    return agentListing.listAgents.apply(this, arguments as any);
  }

  listDeletedAgents() {
    return agentListing.listDeletedAgents.apply(this, arguments as any);
  }

  listActiveAgentsForRoster() {
    return agentListing.listActiveAgentsForRoster.apply(this, arguments as any);
  }

  _readRosterEntry(agentId) {
    return agentListing._readRosterEntry.apply(this, arguments as any);
  }

  _scanAgentList() {
    return agentListing._scanAgentList.apply(this, arguments as any);
  }

  _hasDescription(agentId) {
    return agentListing._hasDescription.apply(this, arguments as any);
  }

  async _refreshDescription(agentId) {
    return agentListing._refreshDescription.apply(this, arguments as any);
  }  async _rollbackAgentCreation(agentDir, agentId) {
    return agentCreation._rollbackAgentCreation.apply(this, arguments as any);
  }

  async createAgent({ name, id, yuan, enabledSkills, initialFiles, avatarPath, initialMemory }) {
    return agentCreation.createAgent.apply(this, arguments as any);
  }  async switchAgentOnly(agentId) {
    return this._enqueueSwitch(() => this._doSwitchAgentOnly(agentId));
  }

  /**
   * 完整切换：切 agent 指针 + 恢复调度 + 同步 skills + 创建 session。
   * 排队执行，快速连续切换会按序落到最终目标。
   */
  async switchAgent(agentId) {
    return this._enqueueSwitch(() => this._doSwitchAgent(agentId));
  }

  /** Promise 链互斥：所有切换操作排队执行，前一个失败不阻塞后续 */
  _enqueueSwitch(fn) {
    const queued = this._switchQueue.catch(() => {}).then(fn);
    this._switchQueue = queued;
    return queued;
  }

  // 纯切指针：不动 heartbeat / cron / channel。heartbeat 是 per-agent 闭包，
  // 与 _activeAgentId 解耦，跨 agent 跳转期间应持续运行。pause/resume 是
  // _doSwitchAgent 重建焦点 session 窗口期的保护措施，不属于这条路径。
  async _doSwitchAgentOnly(agentId) {
    if (!this._agents.has(agentId)) {
      throw new Error(t("error.agentNotFound", { id: agentId }));
    }
    const prevAgentId = this._activeAgentId;
    log.log(`switching agent to ${agentId}`);
    try {
      clearConfigCache();
      await this.ensureAgentRuntime(agentId, {
        priority: "foreground",
        reason: "switch",
      });
      this._activeAgentId = agentId;

      // migration #5 之后 models.chat 是 {id, provider}；
      // 若仍是字符串或缺 provider，说明 migration 未能推断（provider 被删除等），
      // 当作未配置处理，保留上一个 defaultModel 的状态。
      const chatRef = this.agent.config.models?.chat;
      const ref = (typeof chatRef === "object" && chatRef?.id && chatRef?.provider) ? chatRef : null;
      const models = this._d.getModels();
      if (ref) {
        const model = findModel(models.availableModels, ref.id, ref.provider);
        if (!model) {
          throw new Error(t("error.agentModelNotAvailable", { id: agentId, model: `${ref.provider}/${ref.id}` }));
        }
        models.defaultModel = model;
      } else if (chatRef) {
        log.warn(`switchAgent(${agentId}): models.chat 缺 provider (${JSON.stringify(chatRef)})，跳过默认模型设置`);
      }
      const effectiveModel = ref?.id || models.defaultModel?.id || "inherited";
      log.log(`agent switched to ${this.agent.agentName} (${agentId}), model=${effectiveModel}`);
    } catch (err) {
      this._activeAgentId = prevAgentId;
      throw err;
    }
  }

  async _doSwitchAgent(agentId) {
    const hub = this._d.getHub();
    const engine = this._d.getEngine?.();
    const previousCwd = engine?.cwd || null;
    // pause/resume 严格配对：try/finally 保证 resume 一定调到，
    // 包括 _doSwitchAgentOnly / syncAgentSkills / createSession 任一抛错的路径。
    await hub?.pauseForAgentSwitch();
    try {
      await this._doSwitchAgentOnly(agentId);
      this._d.getSkills().syncAgentSkills(this.agent);
      const homeFolder = engine?.getExplicitHomeCwd?.(agentId) || null;
      const nextCwd = homeFolder || previousCwd || engine?.getHomeCwd?.(agentId) || undefined;
      const sessionResult = await this._d.getSessionCoordinator().createSession(null, nextCwd);
      const cwd = sessionResult?.session?.sessionManager?.getCwd?.() || nextCwd || null;
      log.log(`已切换到助手: ${this.agent.agentName} (${agentId})`);
      return {
        ...sessionResult,
        cwd,
        homeFolder,
      };
    } finally {
      hub?.resumeAfterAgentSwitch();
    }
  }

  async createSessionForAgent(agentId, cwd, memoryEnabled = true, model = null, opts: any = {}) {
    if (agentId && agentId !== this._activeAgentId) {
      await this.switchAgentOnly(agentId);
    }
    return this._d.getSessionCoordinator().createSession(null, cwd, memoryEnabled, model, opts);
  }

  // ── Delete ──

  async deleteAgent(agentId) {
    if (agentId === this._activeAgentId) {
      throw new Error(t("error.agentDeleteActive"));
    }

    const agentDir = path.join(this._d.agentsDir, agentId);
    if (!fs.existsSync(agentDir)) {
      throw new Error(t("error.agentNotExists", { id: agentId }));
    }
    if (this.isAgentDeleted(agentId)) {
      throw new Error(t("error.agentNotExists", { id: agentId }));
    }

    const ag = this._agents.get(agentId);
    this._d.getHub()?.abortAgentPhoneSessions?.("agent-deleted", { agentId });
    try {
      await this._d.getSessionCoordinator()?.discardSessionsForAgent?.(agentId, "agent deleted");
    } catch (err) {
      log.warn(`session runtime cleanup failed before deleting agent (${agentId}): ${err.message}`);
    }
    if (ag) {
      this._agents.delete(agentId);
      this._activityStores.delete(agentId);
      await this._d.getHub()?.scheduler?.removeAgentCron(agentId);
      await this._d.getHub()?.scheduler?.stopHeartbeat(agentId);
      await ag.dispose();
    }

    // 频道清理
    try {
      await this._d.getChannelManager().cleanupAgentFromChannels(agentId);
    } catch (err) {
      log.error(`频道清理失败 (${agentId}): ${err.message}`);
    }

    const tombstone = {
      version: 1,
      agentId,
      agentName: ag?.agentName || ag?.name || this._readAgentNameFromConfig(agentDir) || agentId,
      yuan: ag?.config?.agent?.yuan || this._readAgentYuanFromConfig(agentDir) || "hanako",
      deletedAt: new Date().toISOString(),
    };
    await fsp.writeFile(
      this._deletedAgentTombstonePath(agentId),
      JSON.stringify(tombstone, null, 2),
      "utf-8",
    );

    try {
      this._d.getEngine?.()?.subagentThreads?.removeByAgentId?.(agentId);
    } catch (err) {
      log.warn(`subagent 线程账本清理失败 (${agentId}): ${err.message}`);
    }

    if (this._d.hanakoHome) {
      try {
        detachAgentFromBundles({ hanakoHome: this._d.hanakoHome }, agentId);
      } catch (err) {
        log.error(`Skill Bundle 解耦失败 (${agentId}): ${err.message}`);
      }
    }

    const prefs = this._d.getPrefs();
    const primaryId = prefs.getPrimaryAgent();
    if (primaryId === agentId) {
      prefs.savePrimaryAgent(this._activeAgentId);
    }

    const order = prefs.getPreferences()?.agentOrder || [];
    const newOrder = order.filter(id => id !== agentId);
    if (newOrder.length !== order.length) {
      const p = prefs.getPreferences();
      p.agentOrder = newOrder;
      prefs.savePreferences(p);
    }

    this.invalidateAgentListCache();
    this._rebuildAllAgentSystemPrompts();
    log.log(`已删除助手: ${agentId}`);
  }

  // ── Utility ──

  setPrimaryAgent(agentId) {
    const agentDir = path.join(this._d.agentsDir, agentId);
    if (this.isAgentDeleted(agentId) || !fs.existsSync(path.join(agentDir, "config.yaml"))) {
      throw new Error(t("error.agentNotExists", { id: agentId }));
    }
    this._d.getPrefs().savePrimaryAgent(agentId);
  }

  agentIdFromSessionPath(sessionPath) {
    const rel = relativePathInsideBase(sessionPath, this._d.agentsDir);
    if (rel === null || rel === "") return null;
    return rel.split(path.sep)[0] || null;
  }

  // ── Dispose ──

  async disposeAll(sessionCoord) {
    // 对所有缓存 session 做 final 滚动摘要（带超时保护）
    const entries = sessionCoord ? [...sessionCoord._sessions.entries()] : [];
    if (entries.length > 0) {
      const summaryPromises = entries.map(([sp, entry]) => {
        const agent = this._agents.get(entry.agentId) || this.agent;
        return Promise.race([
          agent?._memoryTicker?.notifySessionEnd(sp) ?? Promise.resolve(),
          new Promise(r => setTimeout(r, 4000)),
        ]);
      });
      await Promise.allSettled(summaryPromises);
    }
    await Promise.allSettled(
      [...this._agents.values()].map(ag => ag.dispose()),
    );
    this._agents.clear();
  }

  // ── Internal ──

  _scanAgentDirs() {
    return agentInstances._scanAgentDirs.apply(this, arguments as any);
  }

  _scanDeletedAgentDirs() {
    return agentInstances._scanDeletedAgentDirs.apply(this, arguments as any);
  }

  _readAgentNameFromConfig(agentDir) {
    return agentInstances._readAgentNameFromConfig.apply(this, arguments as any);
  }

  _readAgentYuanFromConfig(agentDir) {
    return agentInstances._readAgentYuanFromConfig.apply(this, arguments as any);
  }

  _makeOwnerIdsFn(ag) {
    return agentInstances._makeOwnerIdsFn.apply(this, arguments as any);
  }

  _registerAgent(agentId, ag) {
    return agentInstances._registerAgent.apply(this, arguments as any);
  }

  _createAgentInstance(agentId, getOwnerIds) {
    return agentInstances._createAgentInstance.apply(this, arguments as any);
  }

  async _generateAgentId(name) {
    return agentInstances._generateAgentId.apply(this, arguments as any);
  }
}
