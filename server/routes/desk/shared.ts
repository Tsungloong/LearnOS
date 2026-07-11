/** Shared validation and filesystem helpers for desk routes. */
/** Shared validation and filesystem helpers for desk routes. */
import fs from "fs";
import path from "path";
import { realPath } from "../../utils/path-security.ts";
import { jsonRouteError } from "../../http/route-errors.ts";
import { createModuleLogger } from "../../../lib/debug-log.ts";
export const log = createModuleLogger("desk");

/** 安全路径校验：target 必须在 baseDir 内部（解析 symlink 后比较） */
export function isInsidePath(target, baseDir) {
  const base = realPath(baseDir);
  if (!base) return false;
  const resolved = realPath(target);
  if (resolved) return resolved === base || resolved.startsWith(base + path.sep);
  // 路径不存在（mkdir / rename 目标）：解析父目录 + 保留 basename
  const parentResolved = realPath(path.dirname(target));
  if (!parentResolved) return false;
  const full = path.join(parentResolved, path.basename(target));
  return full === base || full.startsWith(base + path.sep);
}

export function isInsideAnyRoot(dir, roots) {
  const resolved = realPath(dir);
  if (!resolved) return false;
  return roots.filter(Boolean).some(root => {
    const r = realPath(root);
    if (!r) return false;
    return resolved === r || resolved.startsWith(r + path.sep);
  });
}

export function selectedAgentDeskRoots(engine, agentId) {
  if (!agentId || typeof agentId !== "string") return [];
  return [
    typeof engine.getExplicitHomeCwd === "function" ? engine.getExplicitHomeCwd(agentId) : null,
    typeof engine.getHomeCwd === "function" ? engine.getHomeCwd(agentId) : null,
  ].filter(Boolean);
}

/** 校验 dir 覆盖：仅允许 engine 已知的根目录（解析 symlink 后比较） */
export function isApprovedDir(dir, engine, { agentId = null } = {}) {
  if (isInsideAnyRoot(dir, selectedAgentDeskRoots(engine, agentId))) {
    return true;
  }
  if (typeof engine.isApprovedDeskDir === "function") {
    return engine.isApprovedDeskDir(dir, { agentId });
  }
  const approved = [
    engine.deskCwd,
    engine.homeCwd,
    ...(Array.isArray(engine.config?.cwd_history) ? engine.config.cwd_history : []),
  ].filter(Boolean);
  if (typeof engine.isApprovedWorkspaceDir === "function" && engine.isApprovedWorkspaceDir(dir, { agentId })) {
    return true;
  }
  return isInsideAnyRoot(dir, approved);
}

export function defaultDeskDir(engine) {
  return engine.defaultDeskCwd || engine.homeCwd || engine.deskCwd;
}

export function isPlainEntryName(value) {
  return typeof value === "string"
    && value.length > 0
    && value.trim() === value
    && value !== "."
    && value !== ".."
    && !value.includes("/")
    && !value.includes("\\");
}

export function normalizeMountId(value) {
  return typeof value === "string" && value.trim() ? value.trim() : null;
}

export function deskRouteError(c, code, message, status) {
  return jsonRouteError(c, { code, message, status });
}

export function getStudioCronStore(engine) {
  return engine.getStudioCronStore?.() || null;
}

export function normalizeRouteExecutionContext(value, actorAgentId) {
  if (!value || typeof value !== "object" || Array.isArray(value)) return null;
  return {
    kind: typeof value.kind === "string" && value.kind.trim() ? value.kind.trim() : "api_request",
    cwd: typeof value.cwd === "string" && value.cwd.trim() ? value.cwd : null,
    workspaceFolders: Array.isArray(value.workspaceFolders)
      ? value.workspaceFolders.filter(p => typeof p === "string" && p.trim())
      : [],
    sourceSessionPath: typeof value.sourceSessionPath === "string" && value.sourceSessionPath.trim()
      ? value.sourceSessionPath
      : null,
    createdByAgentId: typeof value.createdByAgentId === "string" && value.createdByAgentId.trim()
      ? value.createdByAgentId
      : actorAgentId,
  };
}

export function normalizeRouteCreatedBy(value) {
  if (value && typeof value === "object" && !Array.isArray(value) && typeof value.kind === "string") {
    return JSON.parse(JSON.stringify(value));
  }
  return { kind: "user" };
}

export function normalizeRouteExecutor(value) {
  if (!value || typeof value !== "object" || Array.isArray(value) || typeof value.kind !== "string") {
    return null;
  }
  return JSON.parse(JSON.stringify(value));
}

export function validateRouteExecutor(executor) {
  if (!executor) return null;
  if (executor.kind === "agent_session") return null;
  return `unsupported automation executor: ${executor.kind}`;
}

/** 列出工作台目录下的文件（异步） */
export async function listWorkspaceFiles(dir) {
  let entries;
  try {
    entries = await fs.promises.readdir(dir, { withFileTypes: true });
  } catch (err) {
    // 目录不存在 → 空列表；权限错误等真实异常 → 向上抛
    if (err.code === "ENOENT") return [];
    throw err;
  }
  const items = await Promise.all(
    entries
      .filter(e => !e.name.startsWith("."))
      .map(async (e) => {
        const fullPath = path.join(dir, e.name);
        try {
          const stat = await fs.promises.stat(fullPath);
          return {
            name: e.name,
            size: stat.size,
            mtime: stat.mtime.toISOString(),
            isDir: e.isDirectory(),
          };
        } catch (err) {
          // ENOENT = 文件在 readdir 后被删除，正常跳过；其他错误也跳过单项不影响整体
          if (err.code !== "ENOENT") log.warn(`stat failed for ${e.name}: ${err.message}`);
          return null;
        }
      })
  );
  return items.filter(Boolean).sort((a, b) => new Date(b.mtime).getTime() - new Date(a.mtime).getTime());
}

export const WORKSPACE_SEARCH_SKIP_DIRS = new Set([
  ".git",
  ".hg",
  ".svn",
  "node_modules",
  ".next",
  ".turbo",
  "dist",
  "build",
  "coverage",
]);
export const WORKSPACE_SEARCH_LIMIT = 80;
export const BEAUTIFY_OPTIONAL_TOOL_NAME = "beautify";
export const MAX_COVER_UPLOAD_BYTES = 25 * 1024 * 1024;

export function toRelativeSubdir(root, target) {
  const rel = path.relative(root, target);
  return rel.split(path.sep).filter(Boolean).join("/");
}

export async function searchWorkspaceFiles(root, query, {
  limit = WORKSPACE_SEARCH_LIMIT,
} = {}) {
  const needle = String(query || "").trim().toLowerCase();
  if (!needle) return [];
  const results = [];

  async function walk(dir) {
    if (results.length >= limit) return;
    let entries;
    try {
      entries = await fs.promises.readdir(dir, { withFileTypes: true });
    } catch (err) {
      if (err.code !== "ENOENT" && err.code !== "EACCES") {
        log.warn(`search readdir failed for ${dir}: ${err.message}`);
      }
      return;
    }

    entries.sort((a, b) => a.name.localeCompare(b.name, "zh"));
    for (const entry of entries) {
      if (results.length >= limit) break;
      if (entry.name.startsWith(".")) continue;
      const fullPath = path.join(dir, entry.name);
      const isDir = entry.isDirectory();
      if (isDir && WORKSPACE_SEARCH_SKIP_DIRS.has(entry.name)) continue;
      const relativePath = toRelativeSubdir(root, fullPath);
      const parentSubdir = toRelativeSubdir(root, path.dirname(fullPath));

      if (entry.name.toLowerCase().includes(needle)) {
        try {
          const stat = await fs.promises.stat(fullPath);
          results.push({
            name: entry.name,
            relativePath,
            parentSubdir,
            isDir,
            size: isDir ? null : stat.size,
            mtime: stat.mtime.toISOString(),
          });
        } catch (err) {
          if (err.code !== "ENOENT") log.warn(`search stat failed for ${entry.name}: ${err.message}`);
        }
      }

      if (isDir) await walk(fullPath);
    }
  }

  await walk(root);
  return results.sort((a, b) => a.relativePath.localeCompare(b.relativePath, "zh")).slice(0, limit);
}
