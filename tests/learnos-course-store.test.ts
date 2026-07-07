import { describe, expect, it } from "vitest";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { assertSafeCourseId } from "../plugins/education-core/lib/education-ids.ts";
import { buildCourseDraft } from "../plugins/education-core/lib/course-knowledge/course-builder.ts";
import { indexCourseWorkspace } from "../plugins/education-core/lib/course-knowledge/course-indexer.ts";
import { maybeCreateCourseStore } from "../plugins/education-core/lib/course-knowledge/course-store.ts";
import type { CourseManifest, CourseWorkspaceFile } from "../plugins/education-core/lib/course-knowledge/types.ts";

function makeManifest(courseId: string, title: string): CourseManifest {
  return {
    courseId,
    title,
    discipline: "通用课程",
    level: "undergraduate",
    description: "",
    chapters: [{ id: "01-foundations", title: "基础", objectives: [], prerequisites: [] }],
    sourcePolicy: {
      requireCourseSourceForPush: true,
      allowGeneralSupplement: true,
      maxSourceRefsPerResource: 3,
    },
  };
}

function makeFiles(content: string): CourseWorkspaceFile[] {
  return [
    { path: "chapters/01-foundations/jian.md", content: `# 笔记\n${content}` },
    { path: "chapters/01-foundations/lecture.md", content: "# 讲义\n课程材料。" },
  ];
}

function saveInput(courseId: string, title: string) {
  const manifest = makeManifest(courseId, title);
  const files = makeFiles(title);
  const index = indexCourseWorkspace({ manifest, files });
  return { manifest, files, index };
}

describe("LearnOS course store", () => {
  it("returns null without a dataDir", () => {
    expect(maybeCreateCourseStore({ pluginId: "education-core" })).toBeNull();
  });

  it("rejects unsafe course ids", () => {
    expect(() => assertSafeCourseId("../bad")).toThrow(/courseId/);
  });

  it("persists course, files, and index snapshots under courses/<courseId>", () => {
    const dataDir = fs.mkdtempSync(path.join(os.tmpdir(), "learnos-course-store-"));
    const store = maybeCreateCourseStore({ dataDir });
    expect(store).toBeTruthy();

    const saved = store!.saveCourse(saveInput("ai-intro", "人工智能导论"));
    const courseDir = path.join(dataDir, "courses", "ai-intro");

    expect(saved.course).toMatchObject({
      schemaVersion: 1,
      courseId: "ai-intro",
      title: "人工智能导论",
      status: "draft",
      fileCount: 2,
      revision: 1,
    });
    expect(fs.existsSync(path.join(courseDir, "course.json"))).toBe(true);
    expect(fs.existsSync(path.join(courseDir, "files.json"))).toBe(true);
    expect(fs.existsSync(path.join(courseDir, "index.json"))).toBe(true);
    expect(fs.readdirSync(courseDir).some((name) => name.endsWith(".tmp"))).toBe(false);

    const read = store!.readCourse("ai-intro", { includeFiles: true });
    expect(read?.course.courseId).toBe("ai-intro");
    expect(read?.index.coverage).toMatchObject({ fileCount: 2, noteCount: 1, chapterCount: 1 });
    expect(read?.files?.files).toHaveLength(2);
  });

  it("lists course summaries by updatedAt descending", async () => {
    const dataDir = fs.mkdtempSync(path.join(os.tmpdir(), "learnos-course-store-list-"));
    const store = maybeCreateCourseStore({ dataDir });
    expect(store).toBeTruthy();

    store!.saveCourse(saveInput("first-course", "第一门课"));
    await new Promise((resolve) => setTimeout(resolve, 5));
    store!.saveCourse(saveInput("second-course", "第二门课"));

    expect(store!.listCourses().map((course) => course.courseId)).toEqual(["second-course", "first-course"]);
  });
});

describe("LearnOS course build store", () => {
  it("persists builds, marks the previous current build superseded, and advances course revision", () => {
    const dataDir = fs.mkdtempSync(path.join(os.tmpdir(), "learnos-course-build-store-"));
    const store = maybeCreateCourseStore({ dataDir });
    expect(store).toBeTruthy();
    const saved = store!.saveCourse(saveInput("ai-intro", "人工智能导论"));

    const firstBuild = buildCourseDraft({
      courseId: "ai-intro",
      index: saved.index,
      buildId: "build-1",
      createdAt: "2026-07-07T00:00:00.000Z",
    });
    const first = store!.saveBuild("ai-intro", firstBuild);
    const firstPath = path.join(dataDir, "courses", "ai-intro", "builds", "build-1.json");

    expect(fs.existsSync(firstPath)).toBe(true);
    expect(first.course).toMatchObject({ status: "in_review", currentBuildId: "build-1", revision: 2 });
    expect(first.build.status).toBe("in_review");

    const secondBuild = buildCourseDraft({
      courseId: "ai-intro",
      index: saved.index,
      buildId: "build-2",
      createdAt: "2026-07-07T00:01:00.000Z",
    });
    const second = store!.saveBuild("ai-intro", secondBuild);

    expect(second.course).toMatchObject({ status: "in_review", currentBuildId: "build-2", revision: 3 });
    expect(store!.readBuild("ai-intro", "build-1")?.status).toBe("superseded");
    expect(store!.listBuilds("ai-intro").map((build) => build.buildId)).toEqual(["build-2", "build-1"]);
  });

  it("applies item reviews to the current build", () => {
    const dataDir = fs.mkdtempSync(path.join(os.tmpdir(), "learnos-course-review-store-"));
    const store = maybeCreateCourseStore({ dataDir });
    expect(store).toBeTruthy();
    const saved = store!.saveCourse(saveInput("ai-intro", "人工智能导论"));
    const build = buildCourseDraft({
      courseId: "ai-intro",
      index: saved.index,
      buildId: "build-1",
      createdAt: "2026-07-07T00:00:00.000Z",
    });
    store!.saveBuild("ai-intro", build);

    const reviewed = store!.applyItemReview("ai-intro", "build-1", build.items[0].itemId, "approve", "依据充分");

    expect(reviewed.items[0].teacherReview).toMatchObject({
      decision: "approve",
      comment: "依据充分",
      decidedAt: expect.any(String),
    });
  });

  it("publishes only after every current build item is approved", () => {
    const dataDir = fs.mkdtempSync(path.join(os.tmpdir(), "learnos-course-publish-store-"));
    const store = maybeCreateCourseStore({ dataDir });
    expect(store).toBeTruthy();
    const saved = store!.saveCourse(saveInput("ai-intro", "人工智能导论"));
    const build = buildCourseDraft({
      courseId: "ai-intro",
      index: saved.index,
      buildId: "build-1",
      createdAt: "2026-07-07T00:00:00.000Z",
    });
    store!.saveBuild("ai-intro", build);

    expect(() => store!.publishCourse("ai-intro", "build-1")).toThrow(/build_not_ready/);

    for (const item of build.items) {
      store!.applyItemReview("ai-intro", "build-1", item.itemId, "approve");
    }

    const published = store!.publishCourse("ai-intro", "build-1");
    expect(published.course).toMatchObject({
      status: "published",
      currentBuildId: "build-1",
      revision: 3 + build.items.length,
      publishedAt: expect.any(String),
    });
    expect(published.build.status).toBe("published");
  });
});
