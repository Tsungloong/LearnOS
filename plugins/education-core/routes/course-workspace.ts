import fs from "node:fs";
import path from "node:path";
import {
  EDUCATION_ERROR_CODE,
  type EducationCourseBuildResponse,
  type EducationCourseDetailResponse,
  type EducationCourseListResponse,
} from "../../../shared/education-contract.ts";
import { buildCourseDraft } from "../lib/course-knowledge/course-builder.ts";
import { createDefaultCourseManifest, normalizeCourseManifest } from "../lib/course-knowledge/course-manifest.ts";
import { indexCourseWorkspace } from "../lib/course-knowledge/course-indexer.ts";
import {
  CourseStoreError,
  maybeCreateCourseStore,
  type CourseSummary,
  type PersistedCourse,
} from "../lib/course-knowledge/course-store.ts";
import type { CourseManifest, CourseWorkspaceFile, CourseWorkspaceIndex } from "../lib/course-knowledge/types.ts";
import { assertSafeBuildId, assertSafeCourseId } from "../lib/education-ids.ts";

const MAX_FILE_BYTES = 512 * 1024;
const MAX_FILES = 120;
const COURSE_STORE_ERROR_CODES = new Set<string>([
  EDUCATION_ERROR_CODE.COURSE_NOT_FOUND,
  EDUCATION_ERROR_CODE.BUILD_NOT_FOUND,
  EDUCATION_ERROR_CODE.COURSE_PUBLISHED,
  EDUCATION_ERROR_CODE.STALE_BUILD,
  EDUCATION_ERROR_CODE.ITEM_NOT_FOUND,
  EDUCATION_ERROR_CODE.INVALID_COURSE_STATE,
  EDUCATION_ERROR_CODE.BUILD_NOT_READY,
]);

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
  return c.json({ ok: false, error: EDUCATION_ERROR_CODE.INVALID_COURSE_ID }, 400);
}

function invalidBuildId(c: any) {
  return c.json({ ok: false, error: EDUCATION_ERROR_CODE.INVALID_BUILD_ID }, 400);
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
  if (error instanceof CourseStoreError && COURSE_STORE_ERROR_CODES.has(error.code)) {
    return c.json({ ok: false, error: error.code }, error.status);
  }
  return c.json({ ok: false, error: EDUCATION_ERROR_CODE.COURSE_STORE_UNAVAILABLE }, 503);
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
      if (!rootPath) return c.json({ ok: false, error: EDUCATION_ERROR_CODE.INVALID_ROOT_PATH }, 400);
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
      if (!rootPath) return c.json({ ok: false, error: EDUCATION_ERROR_CODE.INVALID_ROOT_PATH }, 400);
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
      return c.json({ ok: false, error: EDUCATION_ERROR_CODE.COURSE_EXISTS, courseId: manifest.courseId }, 409);
    }
    if (!store) {
      const response = {
        ok: true,
        plugin: ctx.pluginId,
        stored: false,
        course: volatileCourse(manifest, index),
        index,
      } satisfies EducationCourseDetailResponse<PersistedCourse, CourseWorkspaceIndex> & { stored: boolean };
      return c.json(response);
    }

    try {
      const saved = store.saveCourse({ manifest, files, index });
      const response = {
        ok: true,
        plugin: ctx.pluginId,
        stored: true,
        course: saved.course,
        index: saved.index,
      } satisfies EducationCourseDetailResponse<typeof saved.course, typeof saved.index> & { stored: boolean };
      return c.json(response);
    } catch {
      return c.json({ ok: false, error: EDUCATION_ERROR_CODE.COURSE_STORE_UNAVAILABLE }, 503);
    }
  });

  app.get("/course-workspace/courses", (c: any) => {
    const store = maybeCreateCourseStore(ctx);
    if (!store) {
      const response = {
        ok: true,
        plugin: ctx.pluginId,
        stored: false,
        courses: [],
        meta: { count: 0 },
      } satisfies EducationCourseListResponse<CourseSummary>;
      return c.json(response);
    }
    const courses = store.listCourses();
    const response = {
      ok: true,
      plugin: ctx.pluginId,
      stored: true,
      courses,
      meta: { count: courses.length },
    } satisfies EducationCourseListResponse<CourseSummary>;
    return c.json(response);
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
      return c.json({ ok: false, plugin: ctx.pluginId, stored: false, error: EDUCATION_ERROR_CODE.COURSE_NOT_FOUND }, 404);
    }

    const found = store.readCourse(courseId);
    if (!found) {
      return c.json({ ok: false, plugin: ctx.pluginId, error: EDUCATION_ERROR_CODE.COURSE_NOT_FOUND }, 404);
    }
    const response = {
      ok: true,
      plugin: ctx.pluginId,
      course: found.course,
      index: found.index,
    } satisfies EducationCourseDetailResponse<typeof found.course, typeof found.index>;
    return c.json(response);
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
      if (!workspace) return c.json({ ok: false, error: EDUCATION_ERROR_CODE.INVALID_ROOT_PATH }, 400);
      const manifest = { ...workspace.manifest, courseId };
      const index = workspace.manifest.courseId === courseId ? workspace.index : indexCourseWorkspace({ manifest, files: workspace.files });
      const build = buildCourseDraft({
        courseId,
        index,
        buildId,
        createdAt: nowIso(),
        chapterIds: parseChapterIds(body.chapterIds),
      });
      const response = {
        ok: true,
        plugin: ctx.pluginId,
        stored: false,
        courseId,
        build,
      } satisfies EducationCourseBuildResponse<typeof build>;
      return c.json(response);
    }

    const found = store.readCourse(courseId);
    if (!found) return c.json({ ok: false, error: EDUCATION_ERROR_CODE.COURSE_NOT_FOUND }, 404);
    if (found.course.status === "published") return c.json({ ok: false, error: EDUCATION_ERROR_CODE.COURSE_PUBLISHED }, 409);
    const build = buildCourseDraft({
      courseId,
      index: found.index,
      buildId,
      createdAt: nowIso(),
      chapterIds: parseChapterIds(body.chapterIds),
    });
    try {
      const saved = store.saveBuild(courseId, build);
      const response = {
        ok: true,
        plugin: ctx.pluginId,
        stored: true,
        courseId,
        build: saved.build,
      } satisfies EducationCourseBuildResponse<typeof saved.build>;
      return c.json(response);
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
    if (!store) return c.json({ ok: false, plugin: ctx.pluginId, stored: false, error: EDUCATION_ERROR_CODE.COURSE_NOT_FOUND }, 404);
    if (!store.readCourse(courseId)) return c.json({ ok: false, error: EDUCATION_ERROR_CODE.COURSE_NOT_FOUND }, 404);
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
    if (!store) return c.json({ ok: false, plugin: ctx.pluginId, stored: false, error: EDUCATION_ERROR_CODE.BUILD_NOT_FOUND }, 404);
    const build = store.readBuild(courseId, buildId);
    if (!build) return c.json({ ok: false, error: EDUCATION_ERROR_CODE.BUILD_NOT_FOUND }, 404);
    const response = {
      ok: true,
      plugin: ctx.pluginId,
      stored: true,
      courseId,
      build,
    } satisfies EducationCourseBuildResponse<typeof build>;
    return c.json(response);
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
      return c.json({ ok: false, error: EDUCATION_ERROR_CODE.INVALID_DECISION }, 400);
    }
    const store = maybeCreateCourseStore(ctx);
    if (!store) return c.json({ ok: false, plugin: ctx.pluginId, stored: false, error: EDUCATION_ERROR_CODE.BUILD_NOT_FOUND }, 404);
    try {
      const build = store.applyItemReview(courseId, buildId, compact(c.req.param("itemId")), decision, compact(body.comment));
      const response = {
        ok: true,
        plugin: ctx.pluginId,
        courseId,
        build,
        reviewSummary: reviewSummary(build),
      } satisfies EducationCourseBuildResponse<typeof build> & { reviewSummary: ReturnType<typeof reviewSummary> };
      return c.json(response);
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
    if (!store) return c.json({ ok: false, plugin: ctx.pluginId, stored: false, error: EDUCATION_ERROR_CODE.COURSE_NOT_FOUND }, 404);
    try {
      const published = store.publishCourse(courseId, buildId);
      return c.json({ ok: true, plugin: ctx.pluginId, course: published.course });
    } catch (error) {
      return storeError(c, error);
    }
  });
}
