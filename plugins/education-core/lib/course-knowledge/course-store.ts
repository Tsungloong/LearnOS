import fs from "node:fs";
import path from "node:path";
import { atomicWriteSync } from "../atomic-write.ts";
import { assertSafeBuildId, assertSafeCourseId } from "../education-ids.ts";
import type { CourseBuildRecord, TeacherReviewDecision } from "./course-builder.ts";
import type { CourseManifest, CourseWorkspaceFile, CourseWorkspaceIndex } from "./types.ts";

export type CourseStatus = "draft" | "in_review" | "published";

export interface PersistedCourse {
  schemaVersion: 1;
  courseId: string;
  title: string;
  status: CourseStatus;
  manifest: CourseManifest;
  indexSnapshot: CourseWorkspaceIndex;
  fileCount: number;
  currentBuildId?: string;
  revision: number;
  createdAt: string;
  updatedAt: string;
  publishedAt?: string;
}

export interface CourseFilesSnapshot {
  schemaVersion: 1;
  courseId: string;
  files: CourseWorkspaceFile[];
  savedAt: string;
}

export interface CourseSummary {
  courseId: string;
  title: string;
  status: CourseStatus;
  fileCount: number;
  updatedAt: string;
}

export interface SaveCourseInput {
  manifest: CourseManifest;
  files: CourseWorkspaceFile[];
  index: CourseWorkspaceIndex;
}

export interface ReadCourseOptions {
  includeFiles?: boolean;
}

export interface ReadCourseResult {
  course: PersistedCourse;
  index: CourseWorkspaceIndex;
  files?: CourseFilesSnapshot;
}

export interface CourseStore {
  saveCourse(input: SaveCourseInput): ReadCourseResult;
  listCourses(): CourseSummary[];
  readCourse(courseId: string, options?: ReadCourseOptions): ReadCourseResult | null;
  saveBuild(courseId: string, build: CourseBuildRecord): { course: PersistedCourse; build: CourseBuildRecord };
  readBuild(courseId: string, buildId: string): CourseBuildRecord | null;
  listBuilds(courseId: string): CourseBuildRecord[];
  applyItemReview(courseId: string, buildId: string, itemId: string, decision: Exclude<TeacherReviewDecision, "pending">, comment?: string): CourseBuildRecord;
  publishCourse(courseId: string, buildId?: string): { course: PersistedCourse; build: CourseBuildRecord };
}

export class CourseStoreError extends Error {
  code: string;
  status: number;

  constructor(code: string, status: number) {
    super(code);
    this.code = code;
    this.status = status;
  }
}

function dataDirOf(ctx: any) {
  return typeof ctx?.dataDir === "string" ? ctx.dataDir : "";
}

function nowIso() {
  return new Date().toISOString();
}

function coursesDir(dataDir: string) {
  return path.join(dataDir, "courses");
}

function courseDir(dataDir: string, courseId: string) {
  return path.join(coursesDir(dataDir), assertSafeCourseId(courseId));
}

function coursePath(dataDir: string, courseId: string) {
  return path.join(courseDir(dataDir, courseId), "course.json");
}

function filesPath(dataDir: string, courseId: string) {
  return path.join(courseDir(dataDir, courseId), "files.json");
}

function indexPath(dataDir: string, courseId: string) {
  return path.join(courseDir(dataDir, courseId), "index.json");
}

function buildsDir(dataDir: string, courseId: string) {
  return path.join(courseDir(dataDir, courseId), "builds");
}

function buildPath(dataDir: string, courseId: string, buildId: string) {
  return path.join(buildsDir(dataDir, courseId), `${assertSafeBuildId(buildId)}.json`);
}

function readJsonFile(filePath: string, fallback: any) {
  try {
    return JSON.parse(fs.readFileSync(filePath, "utf-8"));
  } catch (error: any) {
    if (error?.code === "ENOENT") return fallback;
    throw error;
  }
}

function writeJsonFile(filePath: string, value: unknown) {
  fs.mkdirSync(path.dirname(filePath), { recursive: true });
  atomicWriteSync(filePath, `${JSON.stringify(value, null, 2)}\n`);
}

function readCourseMeta(dataDir: string, courseId: string): PersistedCourse | null {
  return readJsonFile(coursePath(dataDir, courseId), null);
}

function readBuildFile(dataDir: string, courseId: string, buildId: string): CourseBuildRecord | null {
  return readJsonFile(buildPath(dataDir, courseId, buildId), null);
}

function writeCourseMeta(dataDir: string, course: PersistedCourse) {
  writeJsonFile(coursePath(dataDir, course.courseId), course);
}

function writeBuildFile(dataDir: string, build: CourseBuildRecord) {
  writeJsonFile(buildPath(dataDir, build.courseId, build.buildId), build);
}

function toSummary(course: PersistedCourse): CourseSummary {
  return {
    courseId: course.courseId,
    title: course.title,
    status: course.status,
    fileCount: course.fileCount,
    updatedAt: course.updatedAt,
  };
}

function fail(code: string, status: number): never {
  throw new CourseStoreError(code, status);
}

function requireCourse(dataDir: string, courseId: string) {
  const safeCourseId = assertSafeCourseId(courseId);
  const course = readCourseMeta(dataDir, safeCourseId);
  if (!course) fail("course_not_found", 404);
  return course;
}

function requireBuild(dataDir: string, courseId: string, buildId: string) {
  const safeBuildId = assertSafeBuildId(buildId);
  const build = readBuildFile(dataDir, courseId, safeBuildId);
  if (!build) fail("build_not_found", 404);
  return build;
}

function nextCourseRevision(course: PersistedCourse, patch: Partial<PersistedCourse>): PersistedCourse {
  return {
    ...course,
    ...patch,
    revision: course.revision + 1,
    updatedAt: nowIso(),
  };
}

function createFileCourseStore(dataDir: string): CourseStore {
  return {
    saveCourse(input: SaveCourseInput) {
      const courseId = assertSafeCourseId(input.manifest.courseId);
      const existing = readCourseMeta(dataDir, courseId);
      if (existing?.status === "published") fail("course_published", 409);
      const now = nowIso();
      const files: CourseFilesSnapshot = {
        schemaVersion: 1,
        courseId,
        files: Array.isArray(input.files) ? input.files : [],
        savedAt: now,
      };
      const course: PersistedCourse = {
        schemaVersion: 1,
        courseId,
        title: input.manifest.title,
        status: existing?.status || "draft",
        manifest: input.manifest,
        indexSnapshot: input.index,
        fileCount: input.index.coverage.fileCount,
        ...(existing?.currentBuildId ? { currentBuildId: existing.currentBuildId } : {}),
        revision: (existing?.revision || 0) + 1,
        createdAt: existing?.createdAt || now,
        updatedAt: now,
        ...(existing?.publishedAt ? { publishedAt: existing.publishedAt } : {}),
      };

      writeJsonFile(filesPath(dataDir, courseId), files);
      writeJsonFile(indexPath(dataDir, courseId), input.index);
      writeCourseMeta(dataDir, course);

      return { course, index: input.index, files };
    },

    listCourses() {
      const dir = coursesDir(dataDir);
      if (!fs.existsSync(dir)) return [];
      return fs.readdirSync(dir, { withFileTypes: true })
        .filter((entry) => entry.isDirectory())
        .map((entry) => {
          try {
            return readCourseMeta(dataDir, assertSafeCourseId(entry.name));
          } catch {
            return null;
          }
        })
        .filter((course): course is PersistedCourse => Boolean(course))
        .map(toSummary)
        .sort((left, right) => right.updatedAt.localeCompare(left.updatedAt) || left.courseId.localeCompare(right.courseId));
    },

    readCourse(courseId: string, options: ReadCourseOptions = {}) {
      const safeCourseId = assertSafeCourseId(courseId);
      const course = readCourseMeta(dataDir, safeCourseId);
      if (!course) return null;
      const index = readJsonFile(indexPath(dataDir, safeCourseId), course.indexSnapshot);
      return {
        course,
        index,
        ...(options.includeFiles ? { files: readJsonFile(filesPath(dataDir, safeCourseId), null) } : {}),
      };
    },

    saveBuild(courseId: string, build: CourseBuildRecord) {
      const safeCourseId = assertSafeCourseId(courseId);
      const safeBuildId = assertSafeBuildId(build.buildId);
      const course = requireCourse(dataDir, safeCourseId);
      if (course.status === "published") fail("course_published", 409);

      if (course.currentBuildId && course.currentBuildId !== safeBuildId) {
        const previous = readBuildFile(dataDir, safeCourseId, course.currentBuildId);
        if (previous && previous.status === "in_review") {
          writeBuildFile(dataDir, { ...previous, status: "superseded" });
        }
      }

      const nextBuild: CourseBuildRecord = {
        ...build,
        courseId: safeCourseId,
        buildId: safeBuildId,
        status: "in_review",
        indexRevision: course.revision,
      };
      const nextCourse = nextCourseRevision(course, {
        status: "in_review",
        currentBuildId: safeBuildId,
      });

      writeBuildFile(dataDir, nextBuild);
      writeCourseMeta(dataDir, nextCourse);
      return { course: nextCourse, build: nextBuild };
    },

    readBuild(courseId: string, buildId: string) {
      const safeCourseId = assertSafeCourseId(courseId);
      const safeBuildId = assertSafeBuildId(buildId);
      return readBuildFile(dataDir, safeCourseId, safeBuildId);
    },

    listBuilds(courseId: string) {
      const safeCourseId = assertSafeCourseId(courseId);
      const dir = buildsDir(dataDir, safeCourseId);
      if (!fs.existsSync(dir)) return [];
      return fs.readdirSync(dir, { withFileTypes: true })
        .filter((entry) => entry.isFile() && entry.name.endsWith(".json"))
        .map((entry) => {
          try {
            return readBuildFile(dataDir, safeCourseId, assertSafeBuildId(entry.name.slice(0, -5)));
          } catch {
            return null;
          }
        })
        .filter((build): build is CourseBuildRecord => Boolean(build))
        .sort((left, right) => right.createdAt.localeCompare(left.createdAt) || right.buildId.localeCompare(left.buildId));
    },

    applyItemReview(courseId: string, buildId: string, itemId: string, decision: Exclude<TeacherReviewDecision, "pending">, comment?: string) {
      const safeCourseId = assertSafeCourseId(courseId);
      const safeBuildId = assertSafeBuildId(buildId);
      const course = requireCourse(dataDir, safeCourseId);
      if (course.status === "published") fail("course_published", 409);
      if (course.currentBuildId !== safeBuildId) fail("stale_build", 409);
      const build = requireBuild(dataDir, safeCourseId, safeBuildId);
      const found = build.items.some((item) => item.itemId === itemId);
      if (!found) fail("item_not_found", 404);
      const decidedAt = nowIso();
      const nextBuild: CourseBuildRecord = {
        ...build,
        items: build.items.map((item) => item.itemId === itemId
          ? {
              ...item,
              teacherReview: {
                decision,
                decidedAt,
                ...(comment ? { comment } : {}),
              },
            }
          : item),
      };
      writeBuildFile(dataDir, nextBuild);
      writeCourseMeta(dataDir, nextCourseRevision(course, {}));
      return nextBuild;
    },

    publishCourse(courseId: string, buildId?: string) {
      const safeCourseId = assertSafeCourseId(courseId);
      const course = requireCourse(dataDir, safeCourseId);
      if (course.status === "published") fail("course_published", 409);
      if (!course.currentBuildId) fail("invalid_course_state", 409);
      const targetBuildId = assertSafeBuildId(String(buildId || course.currentBuildId));
      if (targetBuildId !== course.currentBuildId) fail("stale_build", 409);
      const build = requireBuild(dataDir, safeCourseId, targetBuildId);
      if (!build.items.length || build.items.some((item) => item.teacherReview.decision !== "approve")) {
        fail("build_not_ready", 409);
      }
      const now = nowIso();
      const nextBuild: CourseBuildRecord = { ...build, status: "published" };
      const nextCourse = {
        ...course,
        status: "published" as const,
        currentBuildId: targetBuildId,
        publishedAt: now,
        revision: course.revision + 1,
        updatedAt: now,
      };
      writeBuildFile(dataDir, nextBuild);
      writeCourseMeta(dataDir, nextCourse);
      return { course: nextCourse, build: nextBuild };
    },
  };
}

export function maybeCreateCourseStore(ctx: any): CourseStore | null {
  const dataDir = dataDirOf(ctx);
  if (!dataDir) return null;
  return createFileCourseStore(dataDir);
}
