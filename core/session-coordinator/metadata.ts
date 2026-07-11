/** metadata operations for SessionCoordinator. */
/** metadata operations for SessionCoordinator. */
import fs from "fs";
import fsp from "fs/promises";
import path from "path";
import { SessionManager } from "../../lib/pi-sdk/index.ts";
import { t } from "../../lib/i18n.ts";
import { SESSION_PERMISSION_MODES, legacyAccessModeFromPermissionMode } from ".././session-permission-mode.ts";
import { findModel } from "../../shared/model-ref.ts";
import { uniqueToolNames } from "../../shared/tool-categories.ts";
import { toolNamesFromObjects } from ".././tool-availability.ts";
import { normalizeSessionFolderScope, normalizeWorkspaceScope } from "../../shared/workspace-scope.ts";
import { log, SESSION_META_PAYLOAD_DIR, SESSION_META_PAYLOAD_FIELDS, SESSION_META_PAYLOAD_INLINE_LIMIT_BYTES, SESSION_META_INDEX_MAX_BYTES, isPathInsideDir } from "./helpers.ts";
/**
   * Single entry point for all session-meta.json writes. Both the memory-toggle
   * path (persistSessionMeta) and the tool-snapshot path (createSession) go
   * through this method. Writes are serialized via a promise chain to prevent
   * RMW races where two concurrent writers would each read stale meta and
   * clobber the other's fields on write-back.
   *
   * @param {string} sessionPath - absolute path to the session .jsonl file
   * @param {object} partial - fields to merge into meta[basename(sessionPath)]
   * @returns {Promise<void>} Resolves after this write (and any writes queued
   *   before it) has been attempted. I/O failures are logged and swallowed
   *   internally — the returned promise never rejects.
   */
  export function writeSessionMeta(this: any, sessionPath: any, partial: any) {
    const next = () => this._doWriteSessionMeta(sessionPath, partial);
    // Chain on both success and failure branches so a failed write does not
    // poison the queue — the next write still runs.
    this._metaWriteQueue = this._metaWriteQueue.then(next, next);
    return this._metaWriteQueue;
  }

  export async function _doWriteSessionMeta(this: any, sessionPath: any, partial: any) {
    const metaPath = this._sessionMetaPathFor(sessionPath);
    const sessKey = path.basename(sessionPath);

    for (let attempt = 0; attempt < 2; attempt++) {
      try {
        const meta = await this._readSessionMetaIndexForWrite(metaPath);
        meta[sessKey] = {
          ...meta[sessKey],
          ...partial,
        };
        // model is owned by PI SDK via session JSONL — keep session-meta clean
        delete meta[sessKey].model;
        delete meta[sessKey].modelId;
        meta[sessKey] = await this._externalizeSessionMetaPayloads(metaPath, sessKey, meta[sessKey]);
        await fsp.writeFile(metaPath, JSON.stringify(meta, null, 2));
        this.invalidateMetaCache(metaPath);
        return;
      } catch (err) {
        if (attempt === 0) {
          // 首次写失败可能因父目录缺失：best-effort 补建后由下一轮 attempt 重试 writeFile。
          // mkdir 自身失败（如目录已存在）不影响重试，吞掉即可。
          try { await fsp.mkdir(path.dirname(metaPath), { recursive: true }); } catch {}
        } else {
          log.warn(`writeSessionMeta failed for ${sessKey}: ${err.message}`);
        }
      }
    }
  }

  export function _isSessionMetaPayloadRef(this: any, value: any, field?: any) {
    if (!value || typeof value !== "object" || Array.isArray(value)) return false;
    if (value.kind !== "session-meta-payload") return false;
    if (field && value.field !== field) return false;
    return typeof value.path === "string" && value.path.length > 0;
  }

  export function _sessionMetaPayloadRelativePath(this: any, sessKey: any, field: any) {
    return path.join(SESSION_META_PAYLOAD_DIR, `${encodeURIComponent(sessKey)}.${field}.json`);
  }

  export function _sessionMetaPayloadAbsolutePath(this: any, metaPath: any, refPath: any) {
    return path.join(path.dirname(metaPath), refPath);
  }

  export async function _readSessionMetaIndexForWrite(this: any, metaPath: any) {
    try {
      const stat = await fsp.stat(metaPath);
      if (stat.size > SESSION_META_INDEX_MAX_BYTES) {
        await this._quarantineOversizedSessionMeta(metaPath);
        return {};
      }
    } catch (err) {
      if (err?.code !== "ENOENT") {
        log.warn(`session-meta stat failed for write: ${err.message}`);
      }
      return {};
    }
    try {
      return JSON.parse(await fsp.readFile(metaPath, "utf-8"));
    } catch {
      return {};
    }
  }

  export async function _quarantineOversizedSessionMeta(this: any, metaPath: any) {
    try {
      const backupPath = path.join(
        path.dirname(metaPath),
        `session-meta.oversized.${Date.now()}.json`,
      );
      await fsp.rename(metaPath, backupPath);
      this.invalidateMetaCache(metaPath);
      log.warn(`oversized session-meta quarantined: ${backupPath}`);
    } catch (err) {
      if (err?.code !== "ENOENT") {
        log.warn(`oversized session-meta quarantine failed: ${err.message}`);
      }
    }
  }

  export async function _externalizeSessionMetaPayloads(this: any, metaPath: any, sessKey: any, entry: any) {
    if (!entry || typeof entry !== "object" || Array.isArray(entry)) return entry;
    const next = { ...entry };
    for (const field of SESSION_META_PAYLOAD_FIELDS) {
      const value = next[field];
      if (value === undefined || this._isSessionMetaPayloadRef(value, field)) continue;
      let encoded = "";
      try {
        encoded = JSON.stringify(value);
      } catch {
        continue;
      }
      if (Buffer.byteLength(encoded, "utf-8") <= SESSION_META_PAYLOAD_INLINE_LIMIT_BYTES) continue;
      const relPath = this._sessionMetaPayloadRelativePath(sessKey, field);
      const absPath = this._sessionMetaPayloadAbsolutePath(metaPath, relPath);
      await fsp.mkdir(path.dirname(absPath), { recursive: true });
      await fsp.writeFile(absPath, encoded, "utf-8");
      next[field] = {
        kind: "session-meta-payload",
        version: 1,
        field,
        path: relPath,
      };
    }
    return next;
  }

  export async function _hydrateSessionMetaPayloads(this: any, metaPath: any, data: any) {
    if (!data || typeof data !== "object") return {};
    const hydrated = {};
    for (const [sessKey, entry] of Object.entries(data)) {
      if (!entry || typeof entry !== "object" || Array.isArray(entry)) {
        hydrated[sessKey] = entry;
        continue;
      }
      const next = { ...(entry as any) };
      for (const field of SESSION_META_PAYLOAD_FIELDS) {
        const ref = next[field];
        if (!this._isSessionMetaPayloadRef(ref, field)) continue;
        try {
          const raw = await fsp.readFile(this._sessionMetaPayloadAbsolutePath(metaPath, ref.path), "utf-8");
          next[field] = JSON.parse(raw);
        } catch (err) {
          log.warn(`session-meta payload read failed for ${sessKey}/${field}: ${err.message}`);
          delete next[field];
        }
      }
      hydrated[sessKey] = next;
    }
    return hydrated;
  }

  export function _sessionMetaPathFor(this: any, sessionPath: any) {
    const agentId = this._d.agentIdFromSessionPath(sessionPath);
    const sessionDir = agentId
      ? path.join(this._d.agentsDir, agentId, "sessions")
      : this._d.getAgent().sessionDir;
    return path.join(sessionDir, "session-meta.json");
  }

  export function _isPromotableActivitySession(this: any, agent: any, sessionPath: any) {
    return !!agent?.agentDir && isPathInsideDir(path.join(agent.agentDir, "activity"), sessionPath);
  }

  export async function _writePromotableActivitySessionMeta(this: any, agent: any, activitySessionPath: any, partial: any) {
    if (!agent?.sessionDir || !activitySessionPath) return;
    const promotedSessionPath = path.join(agent.sessionDir, path.basename(activitySessionPath));
    await this.writeSessionMeta(promotedSessionPath, partial);
  }

  export async function _ensurePromotedActivitySessionToolMeta(this: any, agent: any, sessionPath: any) {
    if (!agent?.sessionDir || !sessionPath) return;
    const sessionFileName = path.basename(sessionPath);
    const metaPath = path.join(agent.sessionDir, "session-meta.json");
    try {
      const meta = await this._readMetaCached(metaPath);
      if (Array.isArray(meta?.[sessionFileName]?.toolNames)) return;
    } catch (err) {
      if (err.code !== "ENOENT") {
        log.warn(`promoteActivitySession meta read failed: ${err.message}`);
      }
    }

    let cwd = this._d.getHomeCwd?.(agent.id) || process.cwd();
    try {
      const manager = SessionManager.open(sessionPath, agent.sessionDir);
      cwd = manager?.getCwd?.() || cwd;
    } catch (err) {
      log.warn(`promoteActivitySession could not open session for cwd: ${err.message}`);
    }

    const models = this._d.getModels?.() || {};
    const preferredRef = agent.config?.models?.chat;
    let model = models.defaultModel || null;
    if (preferredRef?.id && preferredRef?.provider && Array.isArray(models.availableModels)) {
      model = findModel(models.availableModels, preferredRef.id, preferredRef.provider) || model;
    }
    let execModel = model;
    if (model && typeof models.resolveExecutionModel === "function") {
      execModel = models.resolveExecutionModel(model);
    }
    const toolsSnapshot = typeof agent.getToolsSnapshot === "function"
      ? agent.getToolsSnapshot({
        forceMemoryEnabled: agent.memoryMasterEnabled !== false,
        model: execModel,
        ...(typeof agent.experienceEnabled === "boolean"
          ? { forceExperienceEnabled: agent.experienceEnabled === true }
          : {}),
      })
      : agent.tools;
    const workspaceScope = normalizeWorkspaceScope({ primaryCwd: cwd, workspaceFolders: [] });
    const folderScope = normalizeSessionFolderScope({
      primaryCwd: cwd,
      workspaceFolders: workspaceScope.workspaceFolders,
      authorizedFolders: [],
    });
    const built = this._d.buildTools?.(cwd, toolsSnapshot, {
      agentDir: agent.agentDir,
      workspace: cwd,
      workspaceFolders: workspaceScope.workspaceFolders,
      authorizedFolders: folderScope.authorizedFolders,
      getAuthorizedFolders: () => folderScope.authorizedFolders,
      getSessionPath: () => sessionPath,
      fileReadSessionPaths: [],
      getPermissionMode: () => SESSION_PERMISSION_MODES.OPERATE,
      permissionContext: { isSubagent: false },
    }) || { tools: [], customTools: [] };
    const toolNames = uniqueToolNames(toolNamesFromObjects([
      ...(built.tools || []),
      ...(built.customTools || []),
    ]));
    await this.writeSessionMeta(sessionPath, {
      memoryEnabled: agent.memoryMasterEnabled !== false,
      experienceEnabled: agent.experienceEnabled === true,
      workspaceFolders: workspaceScope.workspaceFolders,
      authorizedFolders: folderScope.authorizedFolders,
      permissionMode: SESSION_PERMISSION_MODES.OPERATE,
      accessMode: legacyAccessModeFromPermissionMode(SESSION_PERMISSION_MODES.OPERATE),
      planMode: false,
      toolNames,
    });
  }

  // ── Session Context ──

  export function createSessionContext(this: any) {
    const models = this._d.getModels();
    const skills = this._d.getSkills();
    return {
      authStorage:    models.authStorage,
      modelRegistry:  models.modelRegistry,
      resourceLoader: this._d.getResourceLoader(),
      allSkills:      skills.allSkills,
      getSkillsForAgent: (ag) => skills.getSkillsForAgent(ag),
      buildTools:     (cwd, customTools, opts) => this._d.buildTools(cwd, customTools, opts),
      resolveModel:   (agentConfig) => {
        // migration #5 后 models.chat 必为 {id, provider}；半成品或字符串视为未配置
        const chatRef = agentConfig?.models?.chat;
        const ref = (typeof chatRef === "object" && chatRef?.id && chatRef?.provider) ? chatRef : null;
        if (!ref) {
          if (models.defaultModel) {
            log.log(`[resolveModel] agentConfig 未指定完整 models.chat，回退到默认模型 ${models.defaultModel.provider}/${models.defaultModel.id}`);
            return models.defaultModel;
          }
          log.error(`[resolveModel] agentConfig 未指定 models.chat，也没有默认模型`);
          throw new Error(t("error.resolveModelNoChatModel"));
        }
        const found = findModel(models.availableModels, ref.id, ref.provider);
        if (!found) {
          // 模型在可用列表中找不到，尝试回退到默认模型
          if (models.defaultModel) {
            log.log(`[resolveModel] 模型 "${ref.provider}/${ref.id}" 不在可用列表中，回退到默认模型 ${models.defaultModel.provider}/${models.defaultModel.id}`);
            return models.defaultModel;
          }
          const available = models.availableModels.map(m => `${m.provider}/${m.id}`).join(", ");
          log.error(`[resolveModel] 找不到模型 "${ref.provider}/${ref.id}"。availableModels=[${available}]`);
          throw new Error(t("error.resolveModelNotAvailable", { id: `${ref.provider}/${ref.id}` }));
        }
        return found;
      },
    };
  }

  export async function promoteActivitySession(this: any, activitySessionFile: any, agentId: any) {
    const agent = agentId ? this._d.getAgentById(agentId) : this._d.getAgent();
    if (!agent) return null;
    const oldPath = path.join(agent.agentDir, "activity", activitySessionFile);
    if (!fs.existsSync(oldPath)) return null;

    const newPath = path.join(agent.sessionDir, activitySessionFile);
    try {
      fs.mkdirSync(agent.sessionDir, { recursive: true });
      fs.renameSync(oldPath, newPath);
      try {
        await this._ensurePromotedActivitySessionToolMeta(agent, newPath);
      } catch (err) {
        log.warn(`promoteActivitySession meta backfill failed: ${err.message}`);
      }
      agent._memoryTicker?.notifyPromoted(newPath);
      log.log(`promoted activity session: ${activitySessionFile} (agent=${agent.id})`);
      return newPath;
    } catch (err) {
      log.error(`promoteActivitySession failed: ${err.message}`);
      return null;
    }
  }
