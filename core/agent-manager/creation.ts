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

export async function _rollbackAgentCreation(this: any, agentDir, agentId) {
    try { fs.rmSync(agentDir, { recursive: true, force: true }); } catch {}
    try { await this._d.getChannelManager().cleanupAgentFromChannels(agentId); } catch {}
  }

export async function createAgent(this: any, { name, id, yuan, enabledSkills, initialFiles, avatarPath, initialMemory }) {
    if (!name?.trim()) throw new Error(t("error.agentNameEmpty"));

    const agentId = id?.trim() || await this._generateAgentId(name);
    if (/[\/\\]|\.\./.test(agentId)) throw new Error(t("error.agentIdInvalid"));
    const agentDir = path.join(this._d.agentsDir, agentId);

    if (fs.existsSync(agentDir)) {
      throw new Error(t("error.agentAlreadyExists", { id: agentId }));
    }

    const yuanType = assertKnownYuan(this._d.productDir, yuan || "tutor");

    // 创建目录结构
    fs.mkdirSync(agentDir, { recursive: true });
    fs.mkdirSync(path.join(agentDir, "memory"), { recursive: true });
    fs.mkdirSync(path.join(agentDir, "sessions"), { recursive: true });
    fs.mkdirSync(path.join(agentDir, "avatars"), { recursive: true });

    // 从模板复制 config.yaml
    const templateConfig = fs.readFileSync(path.join(this._d.productDir, "config.example.yaml"), "utf-8");
    const currentAgent = this.agent;
    const userName = currentAgent?.userName || "";
    const configSeed = YAML.load(templateConfig);
    if (!configSeed || typeof configSeed !== "object" || Array.isArray(configSeed)) {
      throw new Error("Invalid config.example.yaml");
    }
    const config = configSeed;
    config.agent = { ...(config.agent || {}), name: name.trim(), yuan: yuanType };
    config.memory = {
      ...(config.memory || {}),
      enabled: true,
    };
    config.desk = {
      ...(config.desk || {}),
      heartbeat_enabled: false,
      heartbeat_interval: DEFAULT_HEARTBEAT_INTERVAL_MINUTES,
    };
    if (userName) {
      config.user = { ...(config.user || {}), name: userName };
    }
    // migration #5 之后 models.chat 的唯一合法持久化格式是 {id, provider}。
    // 新建 agent 时必须直接写完整复合键，不能再把旧字符串格式重新带回磁盘。
    const chatRef = parseModelRef(currentAgent?.config?.models?.chat);
    const defaultModel = this._d.getModels().defaultModel;
    const inheritedChat = (chatRef?.id && chatRef.provider)
      ? { id: chatRef.id, provider: chatRef.provider }
      : (defaultModel?.id && defaultModel?.provider)
        ? { id: defaultModel.id, provider: defaultModel.provider }
        : null;
    if (inheritedChat) {
      config.models = { ...(config.models || {}), chat: inheritedChat };
    }
    fs.writeFileSync(
      path.join(agentDir, "config.yaml"),
      YAML.dump(config, { indent: 2, lineWidth: -1, sortKeys: false, quotingType: '"' }),
      "utf-8",
    );

    // 与 personality/buildSystemPrompt 的 fallback 链保持一致：
    // yuan 专属（locale 细分） → yuan 专属（通用语言） → 通用 example。
    // 保证选不同 yuan 时写入的是该 yuan 的默认内容，而不是通用兜底。
    const isZh = String(currentAgent?.config?.locale || "zh").startsWith("zh");
    const langDir = isZh ? "" : "en/";
    const firstExisting = (paths) => paths.find((p) => fs.existsSync(p));

    // identity.md
    const identitySrc = firstExisting([
      path.join(this._d.productDir, "identity-templates", `${langDir}${yuanType}.md`),
      path.join(this._d.productDir, "identity-templates", `${yuanType}.md`),
      path.join(this._d.productDir, "identity.example.md"),
    ]);
    if (identitySrc) {
      const tmpl = fs.readFileSync(identitySrc, "utf-8");
      fs.writeFileSync(path.join(agentDir, "identity.md"), tmpl, "utf-8");
    }

    // ishiki.md
    const ishikiSrc = firstExisting([
      path.join(this._d.productDir, "ishiki-templates", `${langDir}${yuanType}.md`),
      path.join(this._d.productDir, "ishiki-templates", `${yuanType}.md`),
      path.join(this._d.productDir, "ishiki.example.md"),
    ]);
    if (ishikiSrc) {
      fs.copyFileSync(ishikiSrc, path.join(agentDir, "ishiki.md"));
    }

    // public-ishiki.md（对外意识模板）
    const publicIshikiSrc = firstExisting([
      path.join(this._d.productDir, "public-ishiki-templates", `${langDir}${yuanType}.md`),
      path.join(this._d.productDir, "public-ishiki-templates", `${yuanType}.md`),
    ]);
    if (publicIshikiSrc) {
      fs.copyFileSync(publicIshikiSrc, path.join(agentDir, "public-ishiki.md"));
    }

    if (initialFiles && typeof initialFiles === "object") {
      const fileMap = {
        identity: "identity.md",
        ishiki: "ishiki.md",
        publicIshiki: "public-ishiki.md",
      };
      for (const [key, fileName] of Object.entries(fileMap)) {
        if (typeof initialFiles[key] === "string") {
          fs.writeFileSync(path.join(agentDir, fileName), initialFiles[key], "utf-8");
        }
      }
    }

    if (avatarPath) {
      const ext = path.extname(avatarPath).toLowerCase();
      const avatarExt = ext === ".jpeg" ? ".jpg" : ext;
      if (![".png", ".jpg", ".webp"].includes(avatarExt)) {
        await this._rollbackAgentCreation(agentDir, agentId);
        throw new Error("Unsupported avatar image type");
      }
      try {
        fs.copyFileSync(avatarPath, path.join(agentDir, "avatars", `agent${avatarExt}`));
      } catch (err) {
        await this._rollbackAgentCreation(agentDir, agentId);
        throw err;
      }
    }

    // 可选文件：确保存在（即使为空），避免运行时 ENOENT
    const touchIfMissing = (p) => { if (!fs.existsSync(p)) fs.writeFileSync(p, '', 'utf-8'); };
    touchIfMissing(path.join(agentDir, 'pinned.md'));

    if (initialMemory?.compiled && hasCompiledMemory(initialMemory.compiled)) {
      try {
        writeCompiledMemorySnapshot(path.join(agentDir, "memory"), initialMemory.compiled, {
          source: initialMemory.source || "character-card",
          sourceId: initialMemory.sourceId || `agent-create-${agentId}`,
          sourcePackage: initialMemory.sourcePackage || null,
        });
      } catch (err) {
        await this._rollbackAgentCreation(agentDir, agentId);
        throw err;
      }
    }

    // 频道系统
    try {
      await this._d.getChannelManager().setupChannelsForNewAgent(agentId);
    } catch (err) {
      await this._rollbackAgentCreation(agentDir, agentId);
      throw err;
    }

    // 初始化并加入长驻 Map
    const ag = this._createAgentInstance(agentId, () => ({}));
    ag.setGetOwnerIds(this._makeOwnerIdsFn(ag));
    const resolveModel = (bareId) =>
      this._d.getModels().resolveModelWithCredentials(bareId);
    try {
      await ag.init(() => {}, this._d.getSharedModels(), resolveModel);
    } catch (err) {
      // init 失败：回滚已创建的目录和频道状态，防止孤儿残留
      await this._rollbackAgentCreation(agentDir, agentId);
      throw err;
    }
    // #419: 普通新建 agent 继承当前已装 user/SDK skill 快照;空快照时保留 template 默认。
    // 角色卡导入会传入显式 enabledSkills,此时必须只启用包内技能。
    const hasEnabledOverride = Array.isArray(enabledSkills);
    const nextEnabled = hasEnabledOverride
      ? enabledSkills
      : this._d.getSkills().computeDefaultEnabledForNewAgent();
    if (hasEnabledOverride || nextEnabled.length > 0) {
      try {
        ag.updateConfig({ skills: { enabled: nextEnabled } });
        this._d.getSkills().syncAgentSkills(ag);
      } catch (err) {
        await this._rollbackAgentCreation(agentDir, agentId);
        throw err;
      }
    }
    this._registerAgent(agentId, ag);

    // 启动 cron + heartbeat
    const hub = this._d.getHub();
    hub?.scheduler?.startAgentCron(agentId);
    const newAgent = this._agents.get(agentId);
    if (newAgent) {
      hub?.scheduler?.startAgentHeartbeat?.(agentId, newAgent);
    }

    // 注入 DM 回调
    const dmRouter = hub?.dmRouter;
    if (dmRouter) {
      ag.setDmSentHandler((fromId, toId) => dmRouter.handleNewDm(fromId, toId));
    }

    this.invalidateAgentListCache();
    this._rebuildAllAgentSystemPrompts();
    log.log(`创建助手: ${name} (${agentId})`);
    return { id: agentId, name: name.trim() };
  }

  // ── Switch ──

  /**
   * 仅切换 agent 指针（不创建 session）。排队执行，不会并发。
   * SessionCoordinator.switchSession 跨 agent 时调用此方法。
   */
