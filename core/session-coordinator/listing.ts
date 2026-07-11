/** listing operations for SessionCoordinator. */
import fsp from "fs/promises";
import path from "path";
import { normalizeSessionPermissionMode } from ".././session-permission-mode.ts";
import { isActiveSessionPath } from ".././message-utils.ts";
import { log, normalizePluginSessionMeta, sessionMatchesListOptions, hasSessionPermissionModeFields, normalizeSessionWorkspaceMount } from "./helpers.ts";
export async function abortSessionByPath(this: any, sessionPath: any) {
    return this.abortSession(sessionPath);
  }

  export async function listSessions(this: any, options: any = {}) {
    const activeAgents = this._d.listAgents({
      includePluginPrivate: options.includePluginPrivate === true,
      ...(options.ownerPluginId ? { ownerPluginId: options.ownerPluginId } : {}),
    });
    const deletedAgents = this._d.listDeletedAgents?.() || [];
    const agents = [
      ...activeAgents.map(agent => ({ ...agent, agentDeleted: false })),
      ...deletedAgents.map(agent => ({ ...agent, agentDeleted: true })),
    ];

    // 并行处理每个 agent，避免串行同步 I/O 阻塞事件循环
    const perAgent = await Promise.all(agents.map(async (agent) => {
      const sessionDir = path.join(this._d.agentsDir, agent.id, "sessions");
      try { await fsp.access(sessionDir); } catch { return []; }
      try {
        const [sessions, titles, meta] = await Promise.all([
          this._sessionListProjectionCache.list(sessionDir),
          this._loadSessionTitlesFor(sessionDir),
          this._readMetaCached(path.join(sessionDir, "session-meta.json")),
        ]);
        const visibleSessions = [];
        for (const s of sessions) {
          if (titles[s.path]) s.title = titles[s.path];
          s.agentId = agent.id;
          s.agentName = agent.name;
          if (agent.agentDeleted) {
            s.agentDeleted = true;
            s.readOnlyReason = "agent_deleted";
            s.continuationAvailable = true;
            s.deletedAt = agent.deletedAt || null;
          }
          const sessKey = path.basename(s.path);
          const metaEntry = meta[sessKey];
          const runtimeEntry = this._sessions.get(s.path) || this._hibernatedSessionMeta.get(s.path);
          if (hasSessionPermissionModeFields(runtimeEntry)) {
            s.permissionMode = normalizeSessionPermissionMode(runtimeEntry);
          } else if (hasSessionPermissionModeFields(metaEntry)) {
            s.permissionMode = normalizeSessionPermissionMode(metaEntry);
          }
          s.pinnedAt = typeof metaEntry?.pinnedAt === "string" ? metaEntry.pinnedAt : null;
          s.projectId = typeof metaEntry?.projectId === "string" && metaEntry.projectId.trim()
            ? metaEntry.projectId.trim()
            : null;
          const workspaceMount = normalizeSessionWorkspaceMount(metaEntry);
          s.workspaceMountId = workspaceMount?.mountId || null;
          s.workspaceLabel = workspaceMount?.label || null;
          const pluginMeta = metaEntry?.plugin && typeof metaEntry.plugin === "object"
            ? metaEntry.plugin
            : null;
          s.ownerPluginId = typeof pluginMeta?.ownerPluginId === "string" ? pluginMeta.ownerPluginId : null;
          s.sessionKind = typeof pluginMeta?.kind === "string" ? pluginMeta.kind : null;
          s.visibility = typeof pluginMeta?.visibility === "string" ? pluginMeta.visibility : "public";
          // 读取新格式 model:{id,provider}；老格式（只有 modelId）视为无 provider，
          // 调用方必须接受 modelProvider 可能为 null。
          if (metaEntry?.model && typeof metaEntry.model === "object") {
            s.modelId = metaEntry.model.id || null;
            s.modelProvider = metaEntry.model.provider || null;
          } else {
            s.modelId = metaEntry?.modelId || null;
            s.modelProvider = null;
          }
          if (!sessionMatchesListOptions(s, options)) continue;
          visibleSessions.push(s);
        }
        return visibleSessions;
      } catch (err) {
        // 显式日志：之前静默吞错会让用户看到「对话框列表为空」却没有任何线索 (#414)
        log.warn(`listSessions: agent="${agent.id}" sessionDir="${sessionDir}" failed: ${err?.message || err}`);
        return [];
      }
    }));
    const allSessions = perAgent.flat();

    const currentPath = this.currentSessionPath;
    const projectedPaths = new Set(allSessions.map((s) => s.path));
    for (const [sessionPath, entry] of this._sessions) {
      if (projectedPaths.has(sessionPath)) continue;
      if (!isActiveSessionPath(sessionPath, this._d.agentsDir)) continue;
      const shouldExpose =
        entry.visibleInSessionList === true
        || entry.session?.isStreaming === true
        || this._prePromptAbortControllers.has(sessionPath)
        || (sessionPath === currentPath && this._sessionStarted);
      if (!shouldExpose) continue;

      const deletedInfo = this._d.getDeletedAgentInfo?.(entry.agentId);
      const isDeleted = !!deletedInfo || this._d.isAgentDeleted?.(entry.agentId);
      const agent = isDeleted ? deletedInfo : (this._d.getAgentById?.(entry.agentId) || this._d.getAgent());
      const projected = {
        path: sessionPath,
        title: null,
        firstMessage: "",
        modified: new Date(entry.lastTouchedAt || Date.now()),
        // 内存占位投影没有磁盘修订点；revision=null 表示「未知」，
        // 前端 reconcile 对 null 不做盲目重拉。
        revision: null,
        messageCount: 0,
        cwd: entry.session?.sessionManager?.getCwd?.() || "",
        agentId: entry.agentId || this._d.getActiveAgentId(),
        agentName: agent?.agentName || agent?.name || entry.agentId || null,
        modelId: entry.modelId || null,
        modelProvider: entry.modelProvider || null,
        ownerPluginId: entry.ownerPluginId || null,
        sessionKind: entry.sessionKind || null,
        visibility: entry.sessionVisibility || "public",
        workspaceMountId: entry.workspaceMountId || null,
        workspaceLabel: entry.workspaceLabel || null,
        pinnedAt: null,
        projectId: null,
        ...(isDeleted ? {
          agentDeleted: true,
          readOnlyReason: "agent_deleted",
          continuationAvailable: true,
          deletedAt: deletedInfo?.deletedAt || null,
        } : {}),
      };
      if (!sessionMatchesListOptions(projected, options)) continue;
      allSessions.push(projected);
      projectedPaths.add(sessionPath);
    }

    allSessions.sort((a, b) => b.modified - a.modified);
    return allSessions;
  }

  export async function saveSessionTitle(this: any, sessionPath: any, title: any) {
    const agentId = this._d.agentIdFromSessionPath(sessionPath);
    const sessionDir = agentId
      ? path.join(this._d.agentsDir, agentId, "sessions")
      : this._d.getAgent().sessionDir;
    const titlePath = path.join(sessionDir, "session-titles.json");
    const titles = await this._loadSessionTitlesFor(sessionDir);
    titles[sessionPath] = title;
    await fsp.writeFile(titlePath, JSON.stringify(titles, null, 2), "utf-8");
    // 更新缓存
    this._titlesCache.set(sessionDir, { titles: { ...titles }, ts: Date.now() });
  }

  export async function setSessionPinned(this: any, sessionPath: any, pinned: any) {
    const pinnedAt = pinned ? new Date().toISOString() : null;
    await this.writeSessionMeta(sessionPath, { pinnedAt });
    await this._verifySessionPinnedState(sessionPath, pinnedAt);
    this._emitSessionMetadataUpdated(sessionPath, { pinnedAt });
    return pinnedAt;
  }

  export async function setSessionPluginMeta(this: any, sessionPath: any, patch: any = {}) {
    if (!sessionPath) throw new Error("sessionPath is required");
    const entry = this._sessions.get(sessionPath) || null;
    let current: any = {
      ownerPluginId: entry?.ownerPluginId || null,
      kind: entry?.sessionKind || null,
      visibility: entry?.sessionVisibility || "public",
    };
    try {
      const metaPath = this._sessionMetaPathFor(sessionPath);
      const meta = await this._readMetaCached(metaPath);
      const metaEntry = meta[path.basename(sessionPath)];
      if (metaEntry?.plugin && typeof metaEntry.plugin === "object") {
        current = {
          ownerPluginId: metaEntry.plugin.ownerPluginId || current.ownerPluginId || null,
          kind: metaEntry.plugin.kind || current.kind || null,
          visibility: metaEntry.plugin.visibility || current.visibility || "public",
        };
      }
    } catch (err) {
      if (err.code !== "ENOENT") {
        log.warn(`setSessionPluginMeta: meta read failed for ${path.basename(sessionPath)}: ${err.message}`);
      }
    }
    const plugin = normalizePluginSessionMeta({
      ownerPluginId: patch.ownerPluginId ?? current.ownerPluginId,
      sessionKind: patch.kind ?? patch.sessionKind ?? current.kind,
      sessionVisibility: patch.visibility ?? patch.sessionVisibility ?? current.visibility,
    }) || { ownerPluginId: null, kind: null, visibility: "public" };
    await this.writeSessionMeta(sessionPath, { plugin });
    if (entry) {
      entry.ownerPluginId = plugin.ownerPluginId || null;
      entry.sessionKind = plugin.kind || null;
      entry.sessionVisibility = plugin.visibility || "public";
    }
    this._emitSessionMetadataUpdated(sessionPath, { plugin });
    return plugin;
  }

  export async function _verifySessionPinnedState(this: any, sessionPath: any, expectedPinnedAt: any) {
    const metaPath = this._sessionMetaPathFor(sessionPath);
    const sessKey = path.basename(sessionPath);
    let meta = {};
    try {
      meta = await this._readMetaCached(metaPath);
    } catch (err) {
      if (expectedPinnedAt === null && err.code === "ENOENT") return;
      throw new Error(`setSessionPinned: verify failed for ${sessKey}: ${err.message}`);
    }
    const actual = meta[sessKey]?.pinnedAt ?? null;
    if (actual !== expectedPinnedAt) {
      throw new Error(`setSessionPinned: expected pinnedAt=${expectedPinnedAt ?? "null"} for ${sessKey}, got ${actual ?? "null"}`);
    }
  }

  /**
   * 清除指定 session 在 session-titles.json 的标题条目。
   * 供归档永久删除 / cleanup 使用，避免 titles.json 孤儿残留。
   * 文件不存在或 key 不在时为 no-op。
   */
  export async function clearSessionTitle(this: any, sessionPath: any) {
    const agentId = this._d.agentIdFromSessionPath(sessionPath);
    const sessionDir = agentId
      ? path.join(this._d.agentsDir, agentId, "sessions")
      : this._d.getAgent().sessionDir;
    const titlePath = path.join(sessionDir, "session-titles.json");
    let raw;
    try {
      raw = await fsp.readFile(titlePath, "utf-8");
    } catch {
      return; // titles.json 不存在
    }
    let titles;
    try { titles = JSON.parse(raw); } catch { return; }
    if (!(sessionPath in titles)) return;
    delete titles[sessionPath];
    await fsp.writeFile(titlePath, JSON.stringify(titles, null, 2), "utf-8");
    this._titlesCache.set(sessionDir, { titles: { ...titles }, ts: Date.now() });
  }

  /**
   * 列出所有 agent 的已归档 session（`<agentDir>/sessions/archived/*.jsonl`）。
   * title 的存储 key 仍是活跃路径——从 archived 路径反推活跃路径再查 titles.json。
   */
  export async function listArchivedSessions(this: any) {
    const agents = this._d.listAgents();
    const perAgent = await Promise.all(agents.map(async (agent) => {
      const sessionDir = path.join(this._d.agentsDir, agent.id, "sessions");
      const archDir = path.join(sessionDir, "archived");
      let files;
      try { files = await fsp.readdir(archDir); } catch { return []; }
      const titles = await this._loadSessionTitlesFor(sessionDir).catch(() => ({}));
      const rows = await Promise.all(files
        .filter((f) => f.endsWith(".jsonl"))
        .map(async (f) => {
          const full = path.join(archDir, f);
          try {
            const stat = await fsp.stat(full);
            const activeKey = path.join(sessionDir, f);
            return {
              path: full,
              title: titles[activeKey] || null,
              archivedAt: stat.mtime.toISOString(),
              sizeBytes: stat.size,
              agentId: agent.id,
              agentName: agent.name,
            };
          } catch {
            return null;
          }
        }));
      return rows.filter(Boolean);
    }));
    const all = perAgent.flat();
    all.sort((a, b) => new Date(b.archivedAt).getTime() - new Date(a.archivedAt).getTime());
    return all;
  }

  export async function getTitlesForPaths(this: any, paths: any[]) {
    const titles = {};
    for (const p of paths) titles[p] = null;

    const byDir = new Map();
    for (const p of paths) {
      const dir = path.dirname(p);
      if (!byDir.has(dir)) byDir.set(dir, []);
      byDir.get(dir).push(p);
    }

    for (const [dir, sessionPaths] of byDir) {
      try {
        const dirTitles = await this._loadSessionTitlesFor(dir);
        for (const sp of sessionPaths) {
          if (dirTitles[sp]) titles[sp] = dirTitles[sp];
        }
      } catch {
        // titles 可选：某个目录的 session-titles.json 缺失/损坏时，该目录下路径保持预设的 null。
      }
    }

    return titles;
  }
