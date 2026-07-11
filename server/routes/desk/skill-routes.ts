/** skill-routes extracted from ../desk.ts. */
/** skill-routes extracted from ../desk.ts. */
import fs from "fs";
import path from "path";
import { execFileSync } from "child_process";
import { Hono } from "hono";
import { safeJson } from "../../hono-helpers.ts";
import { parseSkillMetadata } from "../../../lib/skills/skill-metadata.ts";
import { installSkillPackageFromPath } from "../../../lib/skills/skill-package-installer.ts";
import { WORKSPACE_SKILL_DIRS } from "../../../shared/workspace-skill-paths.ts";
import { MountAwareFileError } from "../../../core/mount-aware-file-service.ts";
import { materializeUploadedSkillPackage } from "../../utils/uploaded-skill-package.ts";
import { isInsidePath, isApprovedDir } from "./shared.ts";
import type { DeskRouteContext } from "./context.ts";

export function registerDeskSkillRoutes(route: Hono, ctx: DeskRouteContext) {
  const { engine, resolveWorkspaceRootFromRequest } = ctx;


  // ════════════════════════════
  //  工作台文件（直接使用 cwd）
  // ════════════════════════════

  /** 扫描工作台下的项目级技能 */
  route.get("/desk/skills", async (c) => {
    try {
      const agentId = c.req.query("agentId") || null;
      const workspace = resolveWorkspaceRootFromRequest(c);
      const dir = workspace.dir;
      if (!dir) return c.json({ skills: [] });
      if (!workspace.mountId && c.req.query("dir") && !isApprovedDir(dir, engine, { agentId })) return c.json({ skills: [] });

      const results = [];
      for (const { sub, label } of WORKSPACE_SKILL_DIRS) {
        const skillsDir = path.join(dir, sub);
        if (!fs.existsSync(skillsDir)) continue;
        try {
          for (const entry of fs.readdirSync(skillsDir, { withFileTypes: true })) {
            if (!entry.isDirectory()) continue;
            const skillFile = path.join(skillsDir, entry.name, "SKILL.md");
            if (!fs.existsSync(skillFile)) continue;
            try {
              const content = fs.readFileSync(skillFile, "utf-8");
              const meta = parseSkillMetadata(content, entry.name);
              results.push({
                name: meta.name,
                description: meta.description,
                source: label,
                dirPath: skillsDir,
                filePath: skillFile,
                baseDir: path.join(skillsDir, entry.name),
                workspaceMountId: workspace.mountId,
              });
            } catch { /* ignore malformed workspace skill entries */ }
          }
        } catch { /* ignore unreadable workspace skill roots */ }
      }
      return c.json({ skills: results });
    } catch (err) {
      if (err instanceof MountAwareFileError) return c.json({ error: err.message, code: err.code }, err.status as any);
      return c.json({ error: err?.message || String(err) }, err?.status || 500);
    }
  });

  /**
   * 拖拽安装项目技能
   * 接收文件路径，自动创建 .agents/skills/ 并安装
   * 支持文件夹（直接复制）和 .zip/.skill（解压）
   */
  route.post("/desk/install-skill", async (c) => {
    const body = await safeJson(c);
    let uploadedSource = null;
    try {
      const { filePath, dir } = body;
      const agentId = body.agentId || null;
      const workspace = resolveWorkspaceRootFromRequest(c, body);
      const cwd = workspace.dir;
      const sourcePath = filePath || (uploadedSource = materializeUploadedSkillPackage(engine, body))?.sourcePath;
      if (!sourcePath || !cwd) {
        return c.json({ error: "skill package and active workspace required" }, 400);
      }
      if (!workspace.mountId && dir && !isApprovedDir(cwd, engine, { agentId })) {
        return c.json({ error: "workspace is not approved" }, 403);
      }

      const skillsDir = path.join(cwd, ".agents", "skills");

      // 确保 .agents/skills/ 存在
      fs.mkdirSync(skillsDir, { recursive: true });

      // macOS: 隐藏 .agents 目录（chflags hidden）
      if (process.platform === "darwin") {
        const agentsDir = path.join(cwd, ".agents");
        try { execFileSync("chflags", ["hidden", agentsDir]); } catch { /* best effort macOS Finder hint */ }
      }

      const installed = await installSkillPackageFromPath({
        sourcePath,
        installDir: skillsDir,
        owner: "workspace",
      });
      if (typeof engine.syncWorkspaceSkillPaths === "function") {
        await engine.syncWorkspaceSkillPaths(cwd, { reload: true, emitEvent: true, force: true });
      }
      return c.json({
        ok: true,
        name: installed.name,
        installedSkillSource: installed.installedSkillSource,
      });
    } catch (err) {
      return c.json({ error: err.message }, err.status || 500);
    } finally {
      uploadedSource?.cleanup?.();
    }
  });

  /** 删除项目技能 */
  route.post("/desk/delete-skill", async (c) => {
    const body = await safeJson(c);
    const { skillDir } = body;
    if (!skillDir) {
      return c.json({ error: "skillDir is required" }, 400);
    }
    try {
      // 安全检查：必须在当前工作区的已知技能目录下
      const workspace = resolveWorkspaceRootFromRequest(c, body);
      const cwd = workspace.dir;
      if (!cwd) {
        return c.json({ error: "No active workspace" }, 400);
      }
      const ALLOWED_SKILL_SUBS = WORKSPACE_SKILL_DIRS.map(({ sub }) => sub);
      const allowed = ALLOWED_SKILL_SUBS.some(sub =>
        isInsidePath(skillDir, path.join(cwd, sub))
      );
      if (!allowed) {
        return c.json({ error: "Only skills in current workspace skill directories can be deleted" }, 403);
      }
      fs.rmSync(skillDir, { recursive: true, force: true });
      if (typeof engine.syncWorkspaceSkillPaths === "function") {
        await engine.syncWorkspaceSkillPaths(cwd, { reload: true, emitEvent: true, force: true });
      }
      return c.json({ ok: true });
    } catch (err) {
      return c.json({ error: err.message }, 500);
    }
  });
}
