import fs from "fs";
import fsp from "fs/promises";
import path from "path";
import YAML from "js-yaml";
import { Agent } from "../agent.ts";
import { safeReadYAMLSync } from "../../shared/safe-fs.ts";
import { createModuleLogger } from "../../lib/debug-log.ts";
import { clearConfigCache } from "../../lib/memory/config-loader.ts";
import { hasCompiledMemory, writeCompiledMemorySnapshot } from "../../lib/memory/compiled-memory-snapshot.ts";
import { t } from "../../lib/i18n.ts";
import { ActivityStore } from "../../lib/desk/activity-store.ts";
import { createHash } from "crypto";
import {
  generateAgentId as generateAgentIdValue,
  generateDescription,
} from "../llm-utils.ts";
import { findModel, parseModelRef } from "../../shared/model-ref.ts";
import { DEFAULT_HEARTBEAT_INTERVAL_MINUTES } from "../../shared/default-workspace.ts";
import { relativePathInsideBase } from "../message-utils.ts";
import { detachAgentFromBundles } from "../../lib/skill-bundles/store.ts";
import { assertKnownYuan, getAgentConfigRepairState } from "../yuan-registry.ts";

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

export function _scanAgentDirs(this: any) {
    try {
      return fs.readdirSync(this._d.agentsDir, { withFileTypes: true })
        .filter(e => e.isDirectory()
          && fs.existsSync(path.join(this._d.agentsDir, e.name, "config.yaml"))
          && !this.isAgentDeleted(e.name));
    } catch { return []; }
  }

export function _scanDeletedAgentDirs(this: any) {
    try {
      return fs.readdirSync(this._d.agentsDir, { withFileTypes: true })
        .filter(e => e.isDirectory()
          && fs.existsSync(path.join(this._d.agentsDir, e.name, "config.yaml"))
          && fs.existsSync(this._deletedAgentTombstonePath(e.name)));
    } catch { return []; }
  }

export function _readAgentNameFromConfig(this: any, agentDir) {
    try {
      const cfg = safeReadYAMLSync(path.join(agentDir, "config.yaml"), {}, YAML);
      return cfg.agent?.name || null;
    } catch {
      return null;
    }
  }

export function _readAgentYuanFromConfig(this: any, agentDir) {
    try {
      const cfg = safeReadYAMLSync(path.join(agentDir, "config.yaml"), {}, YAML);
      return cfg.agent?.yuan || null;
    } catch {
      return null;
    }
  }

  /** 构造 per-agent getOwnerIds 闭包：从 agent 自身的 config.bridge 读取 */
export function _makeOwnerIdsFn(this: any, ag) {
    return () => {
      const bridgeCfg = ag.config?.bridge || {};
      const ids: any = {};
      for (const [plat, cfg] of Object.entries(bridgeCfg)) {
        if (plat === 'readOnly') continue;
        if (typeof cfg === 'object' && (cfg as any)?.owner) ids[plat] = (cfg as any).owner;
      }
      return ids;
    };
  }

  /**
   * 注册 agent 到长驻 Map，写入前校验 id 与实例字段一致。
   * 防止未来某次改动让 Map key 和 agent.id 错位（这是过去 agent.id=undefined 类 bug 的温床）。
   */
export function _registerAgent(this: any, agentId, ag) {
    if (ag.id !== agentId) {
      throw new Error(`agent id mismatch: map key "${agentId}" vs instance.id "${ag.id}"`);
    }
    this._agents.set(agentId, ag);
  }

export function _createAgentInstance(this: any, agentId, getOwnerIds) {
    const ag = new Agent({
      id: agentId,
      agentsDir: this._d.agentsDir,
      productDir: this._d.productDir,
      userDir: this._d.userDir,
      channelsDir: this._d.channelsDir,
      searchConfigResolver: () => this._d.getSearchConfig(),
    });
    ag.setGetOwnerIds(getOwnerIds);
    // 回调注入：Agent 通过 _cb 访问 Engine 能力，不直接持有 Engine 引用
    const getEngine = () => this._d.getEngine?.();
    ag.setCallbacks({
      emitDevLog:           (text, level) => getEngine()?.emitDevLog?.(text, level),
      getConfirmStore:      () => getEngine()?.confirmStore ?? null,
      getAutomationSuggestionStore: () => getEngine()?.automationSuggestionStore ?? null,
      getApprovalGateway:   () => getEngine()?.approvalGateway ?? null,
      getCurrentSessionPath:() => getEngine()?.currentSessionPath ?? null,
      getSessionPermissionMode: (sp) => getEngine()?.getSessionPermissionMode?.(sp) ?? null,
      getSessionCwd:        (sp) => getEngine()?.getSessionByPath?.(sp)?.sessionManager?.getCwd?.() ?? null,
      getSessionWorkspaceFolders: (sp) => getEngine()?.getSessionWorkspaceFolders?.(sp) ?? [],
      getHomeCwd:           (agentId) => getEngine()?.getHomeCwd?.(agentId) ?? null,
      getStudioCronStore:   () => getEngine()?.getStudioCronStore?.() ?? null,
      emitEvent:            (event, sp) => getEngine()?._emitEvent?.(event, sp),
      emitSessionEvent:     (event) => getEngine()?.emitSessionEvent?.(event),
      getDeferredResults:   () => getEngine()?.deferredResults ?? null,
      getSubagentRunStore:  () => getEngine()?.subagentRuns ?? null,
      getSubagentThreadStore: () => getEngine()?.subagentThreads ?? null,
      getActivityHub:       () => getEngine()?.activityHub ?? null,
      getTaskRegistry:      () => getEngine()?.taskRegistry ?? null,
      getTerminalSessionManager: () => getEngine()?.terminalSessions ?? null,
      registerSessionFile:  (entry) => getEngine()?.registerSessionFile?.(entry),
      setSubagentController: (id, ctrl) => getEngine()?.setSubagentController(id, ctrl),
      removeSubagentController: (id) => getEngine()?.removeSubagentController(id),
      executeIsolated:      (prompt, opts) => getEngine()?.executeIsolated(prompt, opts),
      getCurrentModelId:    () => getEngine()?.currentModel?.id ?? null,
      getSkillsDir:         () => getEngine()?.skillsDir ?? null,
      getLearnSkills:       () => getEngine()?.getLearnSkills?.() ?? {},
      getPreferences:       () => getEngine()?.preferences ?? null,
      isChannelsEnabled:    () => getEngine()?.isChannelsEnabled?.() ?? false,
      // 花名册唯一事实源：tombstone / 坏目录已在 AgentManager 层过滤
      listActiveAgents:     () => this.listActiveAgentsForRoster(),
      createChannelEntry:    (input) => getEngine()?.createChannelEntry?.(input),
      resolveUtilityConfig: () => getEngine()?.resolveUtilityConfig?.({ agentId: ag.id }),
      getCwd:               () => getEngine()?.cwd ?? "",
      getTimezone:          () => getEngine()?.getTimezone?.() ?? "",
      scheduleMemoryMaintenance: (agentId, reason) =>
        this.scheduleAgentMemoryMaintenance(agentId, reason, ag),
      getEngine,  // update-settings-tool 仍需要完整 engine
    });
    ag.setOnInstallCallback(async (skillName) => {
      const enabled = new Set(ag.config?.skills?.enabled || []);
      enabled.add(skillName);
      const engine = this._d.getEngine?.();
      if (engine?.reloadSkills) {
        await engine.reloadSkills();
      } else {
        const skills = this._d.getSkills();
        await skills.reload(this._d.getResourceLoader?.(), this._agents);
      }
      if (engine?.updateConfig) {
        await engine.updateConfig({ skills: { enabled: [...enabled] } }, { agentId: ag.id });
      } else {
        ag.updateConfig({ skills: { enabled: [...enabled] } });
        this._d.getSkills()?.syncAgentSkills?.(ag);
      }
      engine?._emitAppEvent?.("skills-changed", { agentId: ag.id });
    });
    ag.setNotifyHandler((payload) => {
      const engine = this._d.getEngine?.();
      if (typeof engine?.deliverNotification === "function") {
        return engine.deliverNotification(payload, { agentId: ag.id });
      }
      this._d.getHub()?.eventBus?.emit({
        type: "notification",
        title: payload?.title || "",
        body: payload?.body || "",
        agentId: ag.id,
      }, null);
      return undefined;
    });
    ag.setDescriptionRefreshHandler(() => {
      this._refreshDescription(ag.id).catch(() => {});
    });
    return ag;
  }

export async function _generateAgentId(this: any, name) {
    let utilConfig;
    try {
      utilConfig = this._d.resolveUtilityConfig();
    } catch {
      // utility 模型未配置（新用户常见），直接走兜底 ID
      return `agent-${Date.now().toString(36)}`;
    }
    return generateAgentIdValue(utilConfig, name, this._d.agentsDir);
  }
