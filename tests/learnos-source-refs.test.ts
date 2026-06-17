import { describe, expect, it } from "vitest";
import { normalizeCourseManifest } from "../plugins/education-core/lib/course-knowledge/course-manifest.ts";
import { indexCourseWorkspace } from "../plugins/education-core/lib/course-knowledge/course-indexer.ts";
import { selectCourseSourceRefs } from "../plugins/education-core/lib/course-knowledge/source-refs.ts";

describe("LearnOS source references", () => {
  const manifest = normalizeCourseManifest({
    courseId: "ai-intro",
    title: "\u4eba\u5de5\u667a\u80fd\u5bfc\u8bba",
    chapters: [{ id: "01-foundations", title: "\u667a\u80fd\u4f53", objectives: [], prerequisites: [] }],
  });

  const index = indexCourseWorkspace({
    manifest,
    files: [
      {
        path: "chapters/01-foundations/jian.md",
        content: "# \u667a\u80fd\u4f53\u7b14\u8bb0\n\u5b66\u751f\u5e38\u628a\u667a\u80fd\u4f53\u7b49\u540c\u4e8e\u5355\u4e2a\u6a21\u578b\u3002",
      },
      {
        path: "chapters/01-foundations/lecture.md",
        content: "# \u667a\u80fd\u4f53\u57fa\u7840\n\u667a\u80fd\u4f53\u9700\u8981\u611f\u77e5\u73af\u5883\u5e76\u9009\u62e9\u52a8\u4f5c\u3002",
      },
    ],
  });

  it("selects course-grounded refs for matching topics and prioritizes notes", () => {
    const refs = selectCourseSourceRefs({
      index,
      topic: "\u667a\u80fd\u4f53",
      resourceType: "micro_practice",
    });

    expect(refs).toHaveLength(2);
    expect(refs[0]).toMatchObject({
      kind: "note",
      grounding: "note",
      filePath: "chapters/01-foundations/jian.md",
    });
    expect(refs[1]).toMatchObject({
      kind: "lecture",
      grounding: "course",
    });
  });

  it("marks unmatched resources as general supplements instead of fake course grounding", () => {
    const refs = selectCourseSourceRefs({
      index,
      topic: "Transformer QKV",
      resourceType: "short_explanation",
    });

    expect(refs).toEqual([
      expect.objectContaining({
        sourceId: "general-supplement",
        grounding: "general_supplement",
        confidence: 0.25,
      }),
    ]);
  });
});
