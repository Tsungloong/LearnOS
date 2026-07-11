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
  generateAgentId as _generateAgentId,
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

export function listAgents(this: any, options: any = {}) {
    const now = Date.now();
    if (!this._agentListCache || now - this._agentListCache.ts > this.constructor.AGENT_LIST_TTL) {
      this._agentListCache = { raw: this._scanAgentList(), ts: now };
    }

    const prefs = this._d.getPrefs();
    const primaryId = prefs.getPrimaryAgent();
    const order = prefs.getPreferences()?.agentOrder || [];

    let agents = this._agentListCache.raw.map(a => ({
      ...a,
      isPrimary: a.id === primaryId,
      isCurrent: a.id === this._activeAgentId,
    }));
    agents = agents.filter((agent) => agentMatchesListOptions(agent, options));

    if (order.length) {
      agents.sort((a, b) => {
        const ia = order.indexOf(a.id);
        const ib = order.indexOf(b.id);
        return (ia === -1 ? 999 : ia) - (ib === -1 ? 999 : ib);
      });
    }

    // lazy refresh：在返回列表后，异步刷新缺少 description 的 agent（每次最多 1 个）
    if (!this._descRefreshPending) {
      const needsRefresh = agents.find(a => !this._hasDescription(a.id));
      if (needsRefresh) {
        this._descRefreshPending = true;
        this._refreshDescription(needsRefresh.id)
          .catch(() => {})
          .finally(() => { this._descRefreshPending = false; });
      }
    }

    return agents;
  }

export function listDeletedAgents(this: any) {
    const entries = this._scanDeletedAgentDirs();
    return entries
      .map((entry) => this._readDeletedAgentInfo(entry.name))
      .filter(Boolean);
  }

  /**
   * 团队花名册唯一事实源：返回未删除、config 可用的 agent 轻量条目。
   * system prompt Team 区块、subagent 发现、DM、workflow、channel 工具
   * 都通过注入的回调消费这份列表，禁止在 Agent 内部私扫 agentsDir（#1657 / #1633）。
   */
export function listActiveAgentsForRoster(this: any) {
    try {
      return this._scanAgentDirs().map((entry) => this._readRosterEntry(entry.name));
    } catch {
      return [];
    }
  }

export function _readRosterEntry(this: any, agentId) {
    const dir = path.join(this._d.agentsDir, agentId);
    try {
      const cfg = safeReadYAMLSync(path.join(dir, "config.yaml"), {}, YAML);
      const chatRef = cfg.models?.chat;
      const model = typeof chatRef === "object"
        ? String(chatRef?.id || "")
        : String(chatRef || "");
      let summary = "";
      try {
        summary = fs.readFileSync(path.join(dir, "description.md"), "utf-8")
          .split("\n")
          .filter((l) => !l.trim().startsWith("<!--"))
          .join("\n")
          .trim();
      } catch {}
      return { id: agentId, name: cfg.agent?.name || agentId, summary, model };
    } catch {
      return { id: agentId, name: agentId, summary: "", model: "" };
    }
  }

  /** 扫盘读取所有 agent 元数据（I/O 密集，由缓存保护） */
export function _scanAgentList(this: any) {
    const entries = fs.readdirSync(this._d.agentsDir, { withFileTypes: true });
    const agents = [];
    for (const entry of entries) {
      if (!entry.isDirectory()) continue;
      if (this.isAgentDeleted(entry.name)) continue;
      const configPath = path.join(this._d.agentsDir, entry.name, "config.yaml");
      if (!fs.existsSync(configPath)) continue;
      try {
        const cfg = safeReadYAMLSync(configPath, {}, YAML);
        let identity = "";
        try {
          const idMd = fs.readFileSync(path.join(this._d.agentsDir, entry.name, "identity.md"), "utf-8");
          const renderedIdMd = renderIdentityTemplateForList(idMd, cfg, entry.name);
          const lines = renderedIdMd.split("\n").filter(l => l.trim() && !l.startsWith("#"));
          identity = lines[0]?.trim() || "";
        } catch {}
        const avatarDir = path.join(this._d.agentsDir, entry.name, "avatars");
        let hasAvatar = false;
        try {
          const avatarFiles = fs.readdirSync(avatarDir);
          hasAvatar = avatarFiles.some(f => /\.(png|jpe?g|gif|webp)$/i.test(f));
        } catch {}
        const chatRef = cfg.models?.chat;
        const chatModel = typeof chatRef === "object"
          ? { id: chatRef.id, provider: chatRef.provider }
          : (chatRef ? { id: chatRef } : null);
        const repairState = getAgentConfigRepairState(cfg, this._d.productDir);
        agents.push({
          id: entry.name,
          name: cfg.agent?.name || entry.name,
          yuan: cfg.agent?.yuan || "hanako",
          plugin: normalizeAgentPluginMeta(cfg.plugin),
          needsRepair: !!repairState,
          repairState,
          identity,
          hasAvatar,
          chatModel,
          homeFolder: cfg.desk?.home_folder || null,
          memoryMasterEnabled: cfg.memory?.enabled !== false,
        });
      } catch {}
    }
    return agents;
  }

  /** 检查 description.md 是否存在 */
export function _hasDescription(this: any, agentId) {
    try {
      fs.accessSync(path.join(this._d.agentsDir, agentId, "description.md"));
      return true;
    } catch { return false; }
  }

  /**
   * 异步刷新 agent 的 description.md
   * 通过 hash 比对 descriptionSource + yuan 类型，变化时调用 LLM 重新生成。
   */
export async function _refreshDescription(this: any, agentId) {
    try {
      const ag = this._agents.get(agentId);
      if (!ag) return;

      const source = ag.descriptionSource || ag.personality;
      const yuan = ag.config?.agent?.yuan || "hanako";
      const hash = createHash("sha256").update(source + "\n" + yuan).digest("hex");

      const descPath = path.join(this._d.agentsDir, agentId, "description.md");

      // 读取已有 hash
      try {
        const firstLine = fs.readFileSync(descPath, "utf-8").split("\n")[0].trim();
        const match = firstLine.match(/^<!--\s*sourceHash:\s*(\S+)\s*-->$/);
        if (match?.[1] === hash) return; // 没变化，跳过
      } catch {} // 文件不存在，继续生成

      const utilConfig = this._d.resolveUtilityConfig({ agentId });
      const locale = ag.config?.locale || "zh";
      const desc = await generateDescription(utilConfig, source, locale);
      if (!desc) {
        log.log(`[description] ${agentId}: 生成跳过（LLM 不可用或返回空）`);
        return;
      }

      fs.writeFileSync(descPath, `<!-- sourceHash: ${hash} -->\n${desc}`, "utf-8");
      log.log(`[description] ${agentId}: 已更新`);
    } catch (err) {
      log.warn(`_refreshDescription(${agentId}) failed: ${err.message}`);
    }
  }

  // ── Create ──

  /**
   * Best-effort rollback of createAgent's partial state.
   * Called when any step between fs.mkdirSync and this._agents.set fails.
   * All cleanup is wrapped in try/catch so a cleanup failure doesn't mask
   * the original error.
   */
