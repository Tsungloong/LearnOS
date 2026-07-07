import fs from "node:fs";
import path from "node:path";
import { buildCourseDraft } from "../lib/course-knowledge/course-builder.ts";
import { createDefaultCourseManifest, normalizeCourseManifest } from "../lib/course-knowledge/course-manifest.ts";
import { indexCourseWorkspace } from "../lib/course-knowledge/course-indexer.ts";
import { CourseStoreError, maybeCreateCourseStore, type PersistedCourse } from "../lib/course-knowledge/course-store.ts";
import type { CourseManifest, CourseWorkspaceFile, CourseWorkspaceIndex } from "../lib/course-knowledge/types.ts";
import { assertSafeBuildId, assertSafeCourseId } from "../lib/education-ids.ts";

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

function nowIso() {
  return new Date().toISOString();
}

function volatileCourse(manifest: CourseManifest, index: CourseWorkspaceIndex): PersistedCourse {
  const now = nowIso();
  return {
    schemaVersion: 1,
    courseId: manifest.courseId,
    title: manifest.title,
    status: "draft",
    manifest,
    indexSnapshot: index,
    fileCount: index.coverage.fileCount,
    revision: 1,
    createdAt: now,
    updatedAt: now,
  };
}

function invalidCourseId(c: any) {
  return c.json({ ok: false, error: "invalid_course_id" }, 400);
}

function invalidBuildId(c: any) {
  return c.json({ ok: false, error: "invalid_build_id" }, 400);
}

function makeBuildId() {
  return `build-${Date.now()}-${Math.random().toString(36).slice(2, 8)}`;
}

function reviewSummary(build: any) {
  const items = Array.isArray(build?.items) ? build.items : [];
  return {
    total: items.length,
    approved: items.filter((item: any) => item?.teacherReview?.decision === "approve").length,
    revisionRequested: items.filter((item: any) => item?.teacherReview?.decision === "revise").length,
    pending: items.filter((item: any) => item?.teacherReview?.decision === "pending").length,
  };
}

function parseChapterIds(value: unknown) {
  if (!Array.isArray(value)) return undefined;
  return value.map((item) => compact(item)).filter(Boolean);
}

function storeError(c: any, error: any) {
  if (error instanceof CourseStoreError) {
    return c.json({ ok: false, error: error.code }, error.status);
  }
  return c.json({ ok: false, error: "course_store_unavailable" }, 503);
}

function workspaceFromBody(body: Record<string, any>, fallbackTitle: string) {
  let manifest: CourseManifest;
  let files: CourseWorkspaceFile[];
  if (body.rootPath) {
    const rootPath = validateRootPath(body.rootPath);
    if (!rootPath) return null;
    manifest = manifestFromRoot(rootPath);
    files = collectCourseFiles(rootPath);
  } else {
    manifest = body.manifest ? normalizeCourseManifest(body.manifest) : createDefaultCourseManifest(fallbackTitle);
    files = virtualFiles(body.files);
  }
  return { manifest, files, index: indexCourseWorkspace({ manifest, files }) };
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

  app.post("/course-workspace/courses", async (c: any) => {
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

    try {
      assertSafeCourseId(manifest.courseId);
    } catch {
      return invalidCourseId(c);
    }

    const index = indexCourseWorkspace({ manifest, files });
    const store = maybeCreateCourseStore(ctx);
    if (store && body.overwrite !== true && store.readCourse(manifest.courseId)) {
      return c.json({ ok: false, error: "course_exists", courseId: manifest.courseId }, 409);
    }
    if (!store) {
      return c.json({
        ok: true,
        plugin: ctx.pluginId,
        stored: false,
        course: volatileCourse(manifest, index),
        index,
      });
    }

    try {
      const saved = store.saveCourse({ manifest, files, index });
      return c.json({
        ok: true,
        plugin: ctx.pluginId,
        stored: true,
        course: saved.course,
        index: saved.index,
      });
    } catch {
      return c.json({ ok: false, error: "course_store_unavailable" }, 503);
    }
  });

  app.get("/course-workspace/courses", (c: any) => {
    const store = maybeCreateCourseStore(ctx);
    if (!store) {
      return c.json({
        ok: true,
        plugin: ctx.pluginId,
        stored: false,
        courses: [],
        meta: { count: 0 },
      });
    }
    const courses = store.listCourses();
    return c.json({
      ok: true,
      plugin: ctx.pluginId,
      stored: true,
      courses,
      meta: { count: courses.length },
    });
  });

  app.get("/course-workspace/courses/:courseId", (c: any) => {
    let courseId: string;
    try {
      courseId = assertSafeCourseId(compact(c.req.param("courseId")));
    } catch {
      return invalidCourseId(c);
    }

    const store = maybeCreateCourseStore(ctx);
    if (!store) {
      return c.json({ ok: false, plugin: ctx.pluginId, stored: false, error: "course_not_found" }, 404);
    }

    const found = store.readCourse(courseId);
    if (!found) {
      return c.json({ ok: false, plugin: ctx.pluginId, error: "course_not_found" }, 404);
    }
    return c.json({
      ok: true,
      plugin: ctx.pluginId,
      course: found.course,
      index: found.index,
    });
  });

  app.post("/course-workspace/courses/:courseId/build", async (c: any) => {
    let courseId: string;
    try {
      courseId = assertSafeCourseId(compact(c.req.param("courseId")));
    } catch {
      return invalidCourseId(c);
    }
    const body = await readBody(c);
    const buildIdInput = compact(body.buildId, makeBuildId());
    let buildId: string;
    try {
      buildId = assertSafeBuildId(buildIdInput);
    } catch {
      return invalidBuildId(c);
    }

    const store = maybeCreateCourseStore(ctx);
    if (!store) {
      const workspace = workspaceFromBody(body, courseId);
      if (!workspace) return c.json({ ok: false, error: "invalid_root_path" }, 400);
      const manifest = { ...workspace.manifest, courseId };
      const index = workspace.manifest.courseId === courseId ? workspace.index : indexCourseWorkspace({ manifest, files: workspace.files });
      const build = buildCourseDraft({
        courseId,
        index,
        buildId,
        createdAt: nowIso(),
        chapterIds: parseChapterIds(body.chapterIds),
      });
      return c.json({ ok: true, plugin: ctx.pluginId, stored: false, courseId, build });
    }

    const found = store.readCourse(courseId);
    if (!found) return c.json({ ok: false, error: "course_not_found" }, 404);
    if (found.course.status === "published") return c.json({ ok: false, error: "course_published" }, 409);
    const build = buildCourseDraft({
      courseId,
      index: found.index,
      buildId,
      createdAt: nowIso(),
      chapterIds: parseChapterIds(body.chapterIds),
    });
    try {
      const saved = store.saveBuild(courseId, build);
      return c.json({ ok: true, plugin: ctx.pluginId, stored: true, courseId, build: saved.build });
    } catch (error) {
      return storeError(c, error);
    }
  });

  app.get("/course-workspace/courses/:courseId/builds", (c: any) => {
    let courseId: string;
    try {
      courseId = assertSafeCourseId(compact(c.req.param("courseId")));
    } catch {
      return invalidCourseId(c);
    }
    const store = maybeCreateCourseStore(ctx);
    if (!store) return c.json({ ok: false, plugin: ctx.pluginId, stored: false, error: "course_not_found" }, 404);
    if (!store.readCourse(courseId)) return c.json({ ok: false, error: "course_not_found" }, 404);
    const builds = store.listBuilds(courseId);
    return c.json({ ok: true, plugin: ctx.pluginId, stored: true, courseId, builds, meta: { count: builds.length } });
  });

  app.get("/course-workspace/courses/:courseId/builds/:buildId", (c: any) => {
    let courseId: string;
    let buildId: string;
    try {
      courseId = assertSafeCourseId(compact(c.req.param("courseId")));
    } catch {
      return invalidCourseId(c);
    }
    try {
      buildId = assertSafeBuildId(compact(c.req.param("buildId")));
    } catch {
      return invalidBuildId(c);
    }
    const store = maybeCreateCourseStore(ctx);
    if (!store) return c.json({ ok: false, plugin: ctx.pluginId, stored: false, error: "build_not_found" }, 404);
    const build = store.readBuild(courseId, buildId);
    if (!build) return c.json({ ok: false, error: "build_not_found" }, 404);
    return c.json({ ok: true, plugin: ctx.pluginId, stored: true, courseId, build });
  });

  app.post("/course-workspace/courses/:courseId/builds/:buildId/items/:itemId/review", async (c: any) => {
    let courseId: string;
    let buildId: string;
    try {
      courseId = assertSafeCourseId(compact(c.req.param("courseId")));
    } catch {
      return invalidCourseId(c);
    }
    try {
      buildId = assertSafeBuildId(compact(c.req.param("buildId")));
    } catch {
      return invalidBuildId(c);
    }
    const body = await readBody(c);
    const decision = compact(body.decision);
    if (decision !== "approve" && decision !== "revise") {
      return c.json({ ok: false, error: "invalid_decision" }, 400);
    }
    const store = maybeCreateCourseStore(ctx);
    if (!store) return c.json({ ok: false, plugin: ctx.pluginId, stored: false, error: "build_not_found" }, 404);
    try {
      const build = store.applyItemReview(courseId, buildId, compact(c.req.param("itemId")), decision, compact(body.comment));
      return c.json({ ok: true, plugin: ctx.pluginId, build, reviewSummary: reviewSummary(build) });
    } catch (error) {
      return storeError(c, error);
    }
  });

  app.post("/course-workspace/courses/:courseId/publish", async (c: any) => {
    let courseId: string;
    try {
      courseId = assertSafeCourseId(compact(c.req.param("courseId")));
    } catch {
      return invalidCourseId(c);
    }
    const body = await readBody(c);
    let buildId: string | undefined;
    if (compact(body.buildId)) {
      try {
        buildId = assertSafeBuildId(compact(body.buildId));
      } catch {
        return invalidBuildId(c);
      }
    }
    const store = maybeCreateCourseStore(ctx);
    if (!store) return c.json({ ok: false, plugin: ctx.pluginId, stored: false, error: "course_not_found" }, 404);
    try {
      const published = store.publishCourse(courseId, buildId);
      return c.json({ ok: true, plugin: ctx.pluginId, course: published.course });
    } catch (error) {
      return storeError(c, error);
    }
  });
}
