import { describe, expect, it } from "vitest";
import { buildCourseDraft, reviewCourseDraftItem } from "../plugins/education-core/lib/course-knowledge/course-builder.ts";
import { indexCourseWorkspace } from "../plugins/education-core/lib/course-knowledge/course-indexer.ts";
import type { CourseManifest, CourseSourceRef, CourseWorkspaceFile } from "../plugins/education-core/lib/course-knowledge/types.ts";

function manifest(chapters: CourseManifest["chapters"]): CourseManifest {
  return {
    courseId: "ai-intro",
    title: "人工智能导论",
    discipline: "人工智能",
    level: "undergraduate",
    description: "",
    chapters,
    sourcePolicy: {
      requireCourseSourceForPush: true,
      allowGeneralSupplement: true,
      maxSourceRefsPerResource: 3,
    },
  };
}

function indexFor(chapters: CourseManifest["chapters"], files: CourseWorkspaceFile[]) {
  const course = manifest(chapters);
  return indexCourseWorkspace({ manifest: course, files });
}

describe("LearnOS course draft builder", () => {
  it("builds deterministic items from chapter objectives", () => {
    const index = indexFor(
      [{ id: "01-foundations", title: "智能体基础", objectives: ["智能体需要感知环境", "智能体需要选择动作"], prerequisites: [] }],
      [
        { path: "chapters/01-foundations/jian.md", content: "# 智能体需要感知环境\n智能体通过传感器观察环境状态。" },
        { path: "chapters/01-foundations/lecture.md", content: "# 智能体需要选择动作\n智能体根据目标选择下一步动作。" },
      ],
    );

    const input = { courseId: "ai-intro", index, buildId: "build-1", createdAt: "2026-07-07T00:00:00.000Z" };
    const first = buildCourseDraft(input);
    const second = buildCourseDraft(input);

    expect(first).toEqual(second);
    expect(first).toMatchObject({
      schemaVersion: 1,
      buildId: "build-1",
      courseId: "ai-intro",
      status: "in_review",
      createdAt: "2026-07-07T00:00:00.000Z",
    });
    expect(first.items.map((item) => item.itemId)).toEqual([
      "01-foundations--01",
      "01-foundations--02",
    ]);
    expect(first.items[0].draftMaterial).toMatchObject({
      goal: "智能体需要感知环境",
      teachingMoves: expect.any(Array),
      checkQuestion: expect.stringContaining("智能体需要感知环境"),
    });
    expect(first.items[0].qualityReview.status).toBe("pass");
  });

  it("creates one fallback item when a chapter has no objectives", () => {
    const index = indexFor(
      [{ id: "01-foundations", title: "智能体基础", objectives: [], prerequisites: [] }],
      [{ path: "chapters/01-foundations/lecture.md", content: "# 智能体基础\n智能体基础材料。" }],
    );

    const build = buildCourseDraft({ courseId: "ai-intro", index, buildId: "build-1", createdAt: "2026-07-07T00:00:00.000Z" });

    expect(build.items).toHaveLength(1);
    expect(build.items[0]).toMatchObject({
      itemId: "01-foundations--01",
      objective: "智能体基础",
      title: "智能体基础 教学草稿",
    });
  });

  it("marks general supplement only drafts as revise", () => {
    const index = indexFor(
      [{ id: "01-foundations", title: "智能体基础", objectives: ["完全不存在的主题"], prerequisites: [] }],
      [{ path: "chapters/01-foundations/lecture.md", content: "# 智能体基础\n课程材料只讲智能体。" }],
    );

    const build = buildCourseDraft({ courseId: "ai-intro", index, buildId: "build-1", createdAt: "2026-07-07T00:00:00.000Z" });

    expect(build.items[0].sourceRefs).toEqual([expect.objectContaining({ grounding: "general_supplement" })]);
    expect(build.items[0].qualityReview.status).toBe("revise");
  });

  it("allows course-grounded drafts to pass or partially pass", () => {
    const sourceRefs: CourseSourceRef[] = [{
      sourceId: "lecture",
      filePath: "chapters/01-foundations/lecture.md",
      title: "智能体讲义",
      chapterId: "01-foundations",
      kind: "lecture",
      grounding: "course",
      excerpt: "智能体需要感知环境并选择动作。",
      confidence: 0.9,
    }];

    const review = reviewCourseDraftItem({
      title: "智能体教学草稿",
      draftMaterial: {
        goal: "智能体需要感知环境",
        sourceExcerpts: ["智能体需要感知环境并选择动作。"],
        teachingMoves: ["先定位概念边界。"],
        checkQuestion: "请说明智能体如何感知环境。",
      },
      sourceRefs,
    });

    expect(["pass", "partial"]).toContain(review.status);
  });

  it("filters chapters by chapterIds", () => {
    const index = indexFor(
      [
        { id: "01-foundations", title: "智能体基础", objectives: ["智能体需要感知环境"], prerequisites: [] },
        { id: "02-search", title: "搜索基础", objectives: ["搜索需要状态空间"], prerequisites: [] },
      ],
      [
        { path: "chapters/01-foundations/lecture.md", content: "# 智能体需要感知环境\n智能体材料。" },
        { path: "chapters/02-search/lecture.md", content: "# 搜索需要状态空间\n搜索材料。" },
      ],
    );

    const build = buildCourseDraft({
      courseId: "ai-intro",
      index,
      buildId: "build-1",
      createdAt: "2026-07-07T00:00:00.000Z",
      chapterIds: ["02-search"],
    });

    expect(build.items.map((item) => item.chapterId)).toEqual(["02-search"]);
  });
});
