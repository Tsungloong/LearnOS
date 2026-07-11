/** file-routes extracted from ../desk.ts. */
/** file-routes extracted from ../desk.ts. */
import fs from "fs";
import path from "path";
import { Hono } from "hono";
import { safeJson } from "../../hono-helpers.ts";
import { t } from "../../../lib/i18n.ts";
import { isSensitivePath } from "../../utils/path-security.ts";
import { readAuthPrincipal } from "../../http/capability-guard.ts";
import { isLocalOwnerPrincipal } from "../../http/route-security.ts";
import { isInsidePath, isApprovedDir, defaultDeskDir, isPlainEntryName, deskRouteError, listWorkspaceFiles, WORKSPACE_SEARCH_LIMIT, searchWorkspaceFiles } from "./shared.ts";
import type { DeskRouteContext } from "./context.ts";

export function registerDeskFileRoutes(route: Hono, ctx: DeskRouteContext) {
  const { engine } = ctx;


  /** 工作台路径 */
  route.get("/desk/path", async (c) => {
    const agentId = c.req.query("agentId") || null;
    const dir = c.req.query("dir") ? decodeURIComponent(c.req.query("dir")) : defaultDeskDir(engine);
    if (!dir) return c.json({ path: null });
    if (c.req.query("dir") && !isApprovedDir(dir, engine, { agentId })) return c.json({ error: t("error.dirNotAllowed") });
    fs.mkdirSync(dir, { recursive: true });
    return c.json({ path: dir });
  });

  /** 列出工作台文件（支持 ?subdir=xxx 浏览子目录, ?dir=xxx 覆盖基目录） */
  route.get("/desk/files", async (c) => {
    const agentId = c.req.query("agentId") || null;
    const dir = c.req.query("dir") ? decodeURIComponent(c.req.query("dir")) : defaultDeskDir(engine);
    if (!dir) return c.json({ files: [], subdir: "", basePath: null });
    if (c.req.query("dir") && !isApprovedDir(dir, engine, { agentId })) return c.json({ error: t("error.dirNotAllowed") });
    const subdir = c.req.query("subdir") || "";
    // 安全：禁止路径穿越
    if (subdir && (subdir.includes("\\") || subdir.includes("..") || subdir.startsWith("."))) {
      return c.json({ error: "invalid subdir" });
    }
    const target = subdir ? path.join(dir, subdir) : dir;
    if (!isInsidePath(target, dir)) return c.json({ error: "invalid path" });
    return c.json({ files: await listWorkspaceFiles(target), subdir: subdir || "", basePath: dir });
  });

  /** 搜索工作台文件名（递归，默认跳过隐藏目录和常见依赖/构建目录） */
  route.get("/desk/search-files", async (c) => {
    const agentId = c.req.query("agentId") || null;
    const dir = c.req.query("dir") ? decodeURIComponent(c.req.query("dir")) : defaultDeskDir(engine);
    if (!dir) return c.json({ results: [], basePath: null, query: c.req.query("q") || "" });
    if (c.req.query("dir") && !isApprovedDir(dir, engine, { agentId })) return c.json({ error: t("error.dirNotAllowed") });
    const query = c.req.query("q") || "";
    const limitRaw = Number.parseInt(c.req.query("limit") || "", 10);
    const limit = Number.isFinite(limitRaw) && limitRaw > 0
      ? Math.min(limitRaw, WORKSPACE_SEARCH_LIMIT)
      : WORKSPACE_SEARCH_LIMIT;
    let stat = null;
    try {
      stat = await fs.promises.stat(dir);
    } catch {
      return c.json({ results: [], basePath: dir, query });
    }
    if (!stat.isDirectory()) return c.json({ error: t("error.pathNotFound") });
    return c.json({ results: await searchWorkspaceFiles(dir, query, { limit }), basePath: dir, query });
  });

  /** 读取指定目录的 jian.md */
  route.get("/desk/jian", async (c) => {
    const agentId = c.req.query("agentId") || null;
    const dir = c.req.query("dir") ? decodeURIComponent(c.req.query("dir")) : defaultDeskDir(engine);
    if (!dir) return c.json({ content: null });
    if (c.req.query("dir") && !isApprovedDir(dir, engine, { agentId })) return c.json({ error: t("error.dirNotAllowed") });
    const subdir = c.req.query("subdir") || "";
    if (subdir && (subdir.includes("\\") || subdir.includes("..") || subdir.startsWith("."))) {
      return c.json({ error: "invalid subdir" });
    }
    const target = subdir ? path.join(dir, subdir) : dir;
    if (!isInsidePath(target, dir)) return c.json({ error: "invalid path" });
    const jianPath = path.join(target, "jian.md");
    if (!fs.existsSync(jianPath)) return c.json({ content: null });
    try {
      return c.json({ content: fs.readFileSync(jianPath, "utf-8") });
    } catch {
      return c.json({ content: null });
    }
  });

  /** 保存指定目录的 jian.md（自动创建 / 内容为空时删除） */
  route.post("/desk/jian", async (c) => {
    const body = await safeJson(c);
    const agentId = body.agentId || null;
    const dir = body.dir ? body.dir : defaultDeskDir(engine);
    if (!dir) return c.json({ error: t("error.noWorkspace") });
    if (body.dir && !isApprovedDir(dir, engine, { agentId })) return c.json({ error: t("error.dirNotAllowed") });
    const { subdir, content } = body;
    const sub = subdir || "";
    if (sub && (sub.includes("\\") || sub.includes("..") || sub.startsWith("."))) {
      return c.json({ error: "invalid subdir" });
    }
    const target = sub ? path.join(dir, sub) : dir;
    if (!isInsidePath(target, dir)) return c.json({ error: "invalid path" });
    const jianPath = path.join(target, "jian.md");

    try {
      if (content === null || content === undefined || content.trim() === "") {
        // 内容为空 → 删除 jian.md
        if (fs.existsSync(jianPath)) fs.unlinkSync(jianPath);
        return c.json({ ok: true, content: null });
      }
      // 确保目录存在
      fs.mkdirSync(target, { recursive: true });
      fs.writeFileSync(jianPath, content, "utf-8");
      return c.json({ ok: true, content });
    } catch (err) {
      return c.json({ error: err.message });
    }
  });

  /** 工作台文件操作（支持 subdir + dir override） */
  route.post("/desk/files", async (c) => {
    const body = await safeJson(c);
    const agentId = body.agentId || null;
    const baseDir = body.dir || defaultDeskDir(engine);
    if (!baseDir) return c.json({ error: t("error.noWorkspace") });
    if (body.dir && !isApprovedDir(baseDir, engine, { agentId })) return c.json({ error: t("error.dirNotAllowed") });
    fs.mkdirSync(baseDir, { recursive: true });

    const { action, subdir: sub, paths, name, content, oldName, newName } = body;

    // 解析子目录
    const isValidSubdir = (value) => {
      const subdir = value || "";
      return !(subdir.includes("\\") || subdir.includes("..") || subdir.startsWith("."));
    };
    const subdirStr = sub || "";
    if (!isValidSubdir(subdirStr)) return c.json({ error: "invalid subdir" });
    const dir = subdirStr ? path.join(baseDir, subdirStr) : baseDir;
    if (!isInsidePath(dir, baseDir)) return c.json({ error: "invalid path" });

    const subdirToDir = (value) => {
      const subdir = value || "";
      if (!isValidSubdir(subdir)) return null;
      const target = subdir ? path.join(baseDir, subdir) : baseDir;
      return isInsidePath(target, baseDir) ? target : null;
    };

    switch (action) {
      case "upload": {
        // upload 接受调用方提供的绝对源路径列表，把本机文件复制进 desk。
        // 该语义只为桌面 owner 端的本机拖拽设计；远端 paired 设备不应能借此
        // 把 desk dir 之外的任意可读路径（~/Documents、Library、shell init 等）
        // 拷进工作区再读回。远端要上传文件应走 /api/workbench/upload。
        if (!isLocalOwnerPrincipal(readAuthPrincipal(c))) {
          return c.json({ error: "upload by absolute path requires local owner" }, 403);
        }
        if (!Array.isArray(paths) || paths.length === 0) {
          return deskRouteError(c, "workspace_file_validation_failed", "paths required", 400);
        }
        const results = [];
        for (const srcPath of paths) {
          try {
            if (!path.isAbsolute(srcPath) || !fs.existsSync(srcPath)) {
              results.push({ src: srcPath, error: "invalid path" });
              continue;
            }
            if (isSensitivePath(srcPath, engine.hanakoHome)) {
              results.push({ src: srcPath, error: "sensitive path blocked" });
              continue;
            }
            const fname = path.basename(srcPath);
            const dest = path.join(dir, fname);
            const stat = fs.statSync(srcPath);
            if (stat.isDirectory()) {
              fs.cpSync(srcPath, dest, { recursive: true });
            } else {
              fs.copyFileSync(srcPath, dest);
            }
            results.push({ src: srcPath, name: fname });
          } catch (err) {
            results.push({ src: srcPath, error: err.message });
          }
        }
        return c.json({ ok: true, results, files: await listWorkspaceFiles(dir) });
      }

      case "create": {
        if (!name || content === undefined) {
          return deskRouteError(c, "workspace_file_validation_failed", "name and content required", 400);
        }
        if (!isPlainEntryName(name)) return c.json({ error: "invalid name" });
        const createTarget = path.join(dir, name);
        if (!isInsidePath(createTarget, dir)) return c.json({ error: "invalid name" });
        if (fs.existsSync(createTarget)) return c.json({ error: "target already exists" });
        fs.writeFileSync(createTarget, content, "utf-8");
        return c.json({ ok: true, files: await listWorkspaceFiles(dir) });
      }

      case "mkdir": {
        if (!name) return deskRouteError(c, "workspace_file_validation_failed", "name required", 400);
        if (!isPlainEntryName(name)) return c.json({ error: "invalid name" });
        const mkTarget = path.join(dir, name);
        if (!isInsidePath(mkTarget, dir)) return c.json({ error: "invalid name" });
        if (fs.existsSync(mkTarget)) return c.json({ error: "already exists" });
        fs.mkdirSync(mkTarget, { recursive: true });
        return c.json({ ok: true, files: await listWorkspaceFiles(dir) });
      }

      case "rename": {
        if (!oldName || !newName) return deskRouteError(c, "workspace_file_validation_failed", "oldName and newName required", 400);
        if (!isPlainEntryName(oldName) || !isPlainEntryName(newName)) return c.json({ error: "invalid name" });
        const src = path.join(dir, oldName);
        const dest = path.join(dir, newName);
        if (!isInsidePath(src, dir) || !isInsidePath(dest, dir)) return c.json({ error: "invalid name" });
        if (!fs.existsSync(src)) return c.json({ error: "not found" });
        if (fs.existsSync(dest)) return c.json({ error: "target already exists" });
        fs.renameSync(src, dest);
        return c.json({ ok: true, files: await listWorkspaceFiles(dir) });
      }

      case "move": {
        const names = body.names;
        const destFolder = body.destFolder;
        if (!Array.isArray(names) || names.length === 0 || !destFolder) {
          return deskRouteError(c, "workspace_file_validation_failed", "names[] and destFolder required", 400);
        }
        if (names.includes(destFolder)) {
          return c.json({ error: "cannot move folder into itself" });
        }
        const destDir = path.join(dir, path.basename(destFolder));
        if (!isInsidePath(destDir, dir)) return c.json({ error: "invalid destFolder" });
        if (!fs.existsSync(destDir) || !fs.statSync(destDir).isDirectory()) {
          return c.json({ error: "destFolder is not a directory" });
        }
        const results = [];
        for (const n of names) {
          const src = path.join(dir, path.basename(n));
          const dest = path.join(destDir, path.basename(n));
          if (!isInsidePath(src, dir)) { results.push({ name: n, error: "invalid name" }); continue; }
          if (!fs.existsSync(src)) { results.push({ name: n, error: "not found" }); continue; }
          if (fs.existsSync(dest)) { results.push({ name: n, error: "target already exists" }); continue; }
          try {
            fs.renameSync(src, dest);
            results.push({ name: n, ok: true });
          } catch (err) {
            results.push({ name: n, error: err.message });
          }
        }
        return c.json({ ok: true, results, files: await listWorkspaceFiles(dir) });
      }

      case "movePaths": {
        const items = body.items;
        const destSubdir = body.destSubdir || "";
        const currentSubdir = body.currentSubdir || "";
        if (!Array.isArray(items) || items.length === 0) {
          return deskRouteError(c, "workspace_file_validation_failed", "items[] required", 400);
        }
        const destDir = subdirToDir(destSubdir);
        if (!destDir) return c.json({ error: "invalid destSubdir" });
        if (!fs.existsSync(destDir) || !fs.statSync(destDir).isDirectory()) {
          return c.json({ error: "destSubdir is not a directory" });
        }

        const affectedSubdirs = new Set([destSubdir, currentSubdir]);
        const results = [];
        for (const item of items) {
          const sourceSubdir = item && typeof item.sourceSubdir === "string" ? item.sourceSubdir : "";
          const itemName = item && typeof item.name === "string" ? path.basename(item.name) : "";
          if (!itemName) { results.push({ name: item?.name, error: "invalid name" }); continue; }
          const sourceDir = subdirToDir(sourceSubdir);
          if (!sourceDir) { results.push({ name: itemName, error: "invalid sourceSubdir" }); continue; }

          const src = path.join(sourceDir, itemName);
          const dest = path.join(destDir, itemName);
          if (!isInsidePath(src, sourceDir) || !isInsidePath(dest, destDir)) {
            results.push({ name: itemName, error: "invalid path" });
            continue;
          }
          if (!fs.existsSync(src)) { results.push({ name: itemName, error: "not found" }); continue; }
          if (src === dest) { results.push({ name: itemName, ok: true, skipped: true }); continue; }
          if (fs.existsSync(dest)) { results.push({ name: itemName, error: "target already exists" }); continue; }

          const sourceRel = sourceSubdir ? `${sourceSubdir}/${itemName}` : itemName;
          if (fs.statSync(src).isDirectory() && (destSubdir === sourceRel || destSubdir.startsWith(`${sourceRel}/`))) {
            results.push({ name: itemName, error: "cannot move folder into itself" });
            continue;
          }

          try {
            fs.renameSync(src, dest);
            affectedSubdirs.add(sourceSubdir);
            affectedSubdirs.add(destSubdir);
            results.push({ name: itemName, ok: true });
          } catch (err) {
            results.push({ name: itemName, error: err.message });
          }
        }

        const filesByPath = {};
        for (const subdir of affectedSubdirs) {
          if (!isValidSubdir(subdir)) continue;
          const targetDir = subdirToDir(subdir);
          if (targetDir && fs.existsSync(targetDir) && fs.statSync(targetDir).isDirectory()) {
            filesByPath[subdir] = await listWorkspaceFiles(targetDir);
          }
        }
        return c.json({ ok: true, results, filesByPath, files: await listWorkspaceFiles(dir) });
      }

      case "remove": {
        if (!name) return deskRouteError(c, "workspace_file_validation_failed", "name required", 400);
        const rmTarget = path.join(dir, path.basename(name));
        if (!isInsidePath(rmTarget, dir)) return c.json({ error: "invalid name" });
        if (!fs.existsSync(rmTarget)) return c.json({ error: "not found" });
        fs.rmSync(rmTarget, { recursive: true, force: true });
        return c.json({ ok: true, files: await listWorkspaceFiles(dir) });
      }

      default:
        return deskRouteError(c, "unknown_workspace_file_action", `unknown action: ${action}`, 400);
    }
  });
}
