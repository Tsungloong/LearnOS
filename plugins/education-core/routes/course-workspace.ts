import fs from "node:fs";
import path from "node:path";
import { createDefaultCourseManifest, normalizeCourseManifest } from "../lib/course-knowledge/course-manifest.ts";
import { indexCourseWorkspace } from "../lib/course-knowledge/course-indexer.ts";
import type { CourseManifest, CourseWorkspaceFile } from "../lib/course-knowledge/types.ts";

const MAX_FILE_BYTES = 512 * 1024;
const MAX_FILES = 120;

function asRecord(value: unknown): Record<string, any> {
  return value && typeof value === "object" && !Array.isArray(value) ? value as Record<string, any> : {};
}

function compact(value: unknown, fallback = "") {
  const text = String(value ?? "").replace(/\s+/g, " ").trim();
  return text || fallback;
}

async function readBody(c: any) {
  try {
    return asRecord(await c.req.json());
  } catch {
    return {};
  }
}

function isSupportedCourseFile(filePath: string) {
  return /\.(md|markdown|txt)$/i.test(filePath) || /(^|[\\/])course-manifest\.json$/i.test(filePath);
}

function isIgnoredPath(filePath: string) {
  const normalized = filePath.replace(/\\/g, "/");
  return /(^|\/)(\.git|node_modules|dist|dist-server|dist-renderer|\.cache|coverage)(\/|$)/.test(normalized);
}

function validateRootPath(rootPath: unknown) {
  const text = compact(rootPath);
  if (!text || /^[a-z][a-z0-9+.-]*:\/\//i.test(text)) return null;
  const resolved = path.resolve(text);
  try {
    if (!fs.statSync(resolved).isDirectory()) return null;
  } catch {
    return null;
  }
  return resolved;
}

function readJsonFile(filePath: string) {
  try {
    return JSON.parse(fs.readFileSync(filePath, "utf8"));
  } catch {
    return null;
  }
}

function collectCourseFiles(rootPath: string) {
  const files: CourseWorkspaceFile[] = [];
  const stack = [rootPath];
  while (stack.length > 0 && files.length < MAX_FILES) {
    const dir = stack.pop();
    if (!dir) continue;
    for (const entry of fs.readdirSync(dir, { withFileTypes: true })) {
      const absolute = path.join(dir, entry.name);
      const relative = path.relative(rootPath, absolute).replace(/\\/g, "/");
      if (isIgnoredPath(relative)) continue;
      if (entry.isDirectory()) {
        stack.push(absolute);
        continue;
      }
      if (!entry.isFile() || !isSupportedCourseFile(relative) || /(^|\/)course-manifest\.json$/i.test(relative)) continue;
      const stat = fs.statSync(absolute);
      if (stat.size > MAX_FILE_BYTES) continue;
      files.push({ path: relative, content: fs.readFileSync(absolute, "utf8"), size: stat.size });
    }
  }
  return files.sort((a, b) => a.path.localeCompare(b.path));
}

function manifestFromRoot(rootPath: string): CourseManifest {
  const manifestPath = path.join(rootPath, "course-manifest.json");
  const manifestJson = fs.existsSync(manifestPath) ? readJsonFile(manifestPath) : null;
  if (manifestJson) return normalizeCourseManifest(manifestJson);
  return createDefaultCourseManifest(path.basename(rootPath));
}

function virtualFiles(value: unknown): CourseWorkspaceFile[] {
  if (!Array.isArray(value)) return [];
  return value.map((item) => {
    const record = asRecord(item);
    return {
      path: compact(record.path),
      content: typeof record.content === "string" ? record.content : "",
      size: Number(record.size || 0) || undefined,
    };
  }).filter((file) => file.path);
}

export default function registerCourseWorkspaceRoutes(app: any, ctx: any) {
  app.post("/course-workspace/index", async (c: any) => {
    const body = await readBody(c);
    let manifest: CourseManifest;
    let files: CourseWorkspaceFile[];

    if (body.rootPath) {
      const rootPath = validateRootPath(body.rootPath);
      if (!rootPath) return c.json({ ok: false, error: "invalid_root_path" }, 400);
      manifest = manifestFromRoot(rootPath);
      files = collectCourseFiles(rootPath);
    } else {
      manifest = body.manifest ? normalizeCourseManifest(body.manifest) : createDefaultCourseManifest(compact(body.title, "未命名课程"));
      files = virtualFiles(body.files);
    }

    return c.json({
      ok: true,
      plugin: ctx.pluginId,
      index: indexCourseWorkspace({ manifest, files }),
    });
  });
}
