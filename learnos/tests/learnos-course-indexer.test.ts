import { describe, expect, it } from "vitest";
import { normalizeCourseManifest } from "../plugins/education-core/lib/course-knowledge/course-manifest.ts";
import { indexCourseWorkspace } from "../plugins/education-core/lib/course-knowledge/course-indexer.ts";

describe("LearnOS course workspace indexer", () => {
  const manifest = normalizeCourseManifest({
    courseId: "ai-intro",
    title: "\u4eba\u5de5\u667a\u80fd\u5bfc\u8bba",
    discipline: "\u8ba1\u7b97\u673a\u4e0e\u4eba\u5de5\u667a\u80fd",
    chapters: [
      {
        id: "01-foundations",
        title: "\u4eba\u5de5\u667a\u80fd\u57fa\u7840",
        objectives: ["\u89e3\u91ca\u667a\u80fd\u4f53\u548c\u5b66\u4e60\u4efb\u52a1"],
        prerequisites: [],
      },
      {
        id: "02-representation",
        title: "\u77e5\u8bc6\u8868\u793a\u4e0e\u7279\u5f81",
        objectives: ["\u7406\u89e3\u8868\u793a\u5bf9\u6a21\u578b\u6548\u679c\u7684\u5f71\u54cd"],
        prerequisites: ["\u4eba\u5de5\u667a\u80fd\u57fa\u7840"],
      },
    ],
  });

  it("indexes course files, chapters, topics, and internal jian notes", () => {
    const index = indexCourseWorkspace({
      manifest,
      files: [
        {
          path: "chapters/01-foundations/jian.md",
          content: "# \u7b2c\u4e00\u7ae0\u7b14\u8bb0\n\u5b66\u751f\u5bb9\u6613\u6df7\u6dc6\u667a\u80fd\u4f53\u3001\u73af\u5883\u548c\u4efb\u52a1\u8fb9\u754c\u3002",
        },
        {
          path: "chapters/01-foundations/lecture.md",
          content: "# \u667a\u80fd\u4f53\u57fa\u7840\n## \u667a\u80fd\u4f53\n## \u641c\u7d22",
        },
        {
          path: "chapters/01-foundations/exercises.md",
          content: "# \u7ec3\u4e60\n1. \u533a\u5206\u667a\u80fd\u4f53\u548c\u7a0b\u5e8f\u3002",
        },
        {
          path: "chapters/02-representation/readings.md",
          content: "# \u62d3\u5c55\u9605\u8bfb\n\u8868\u793a\u5b66\u4e60\u4e0e\u7279\u5f81\u5de5\u7a0b\u3002",
        },
      ],
    });

    expect(index.coverage).toMatchObject({
      fileCount: 4,
      noteCount: 1,
      chapterCount: 2,
      groundedFileCount: 4,
    });
    expect(index.files.find((file) => file.path.endsWith("jian.md"))).toMatchObject({
      kind: "note",
      title: "\u7b2c\u4e00\u7ae0\u7b14\u8bb0",
      noteSummary: "\u7b2c\u4e00\u7ae0\u7b14\u8bb0 \u5b66\u751f\u5bb9\u6613\u6df7\u6dc6\u667a\u80fd\u4f53\u3001\u73af\u5883\u548c\u4efb\u52a1\u8fb9\u754c\u3002",
    });
    expect(index.chapters[0].topics).toContain("\u667a\u80fd\u4f53\u57fa\u7840");
    expect(index.chapters[1].files[0].kind).toBe("reading");
  });

  it("filters hidden and heavyweight workspace files", () => {
    const index = indexCourseWorkspace({
      manifest,
      files: [
        { path: ".git/config", content: "ignored" },
        { path: "node_modules/pkg/index.js", content: "ignored" },
        { path: "chapters/01-foundations/lecture.md", content: "# \u53ef\u7528\u8bb2\u4e49" },
      ],
    });

    expect(index.files.map((file) => file.path)).toEqual(["chapters/01-foundations/lecture.md"]);
  });
});
