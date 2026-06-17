import { describe, expect, it } from "vitest";
import {
  createDefaultCourseManifest,
  normalizeCourseManifest,
} from "../plugins/education-core/lib/course-knowledge/course-manifest.ts";

describe("LearnOS course manifest", () => {
  it("normalizes a competition course manifest with conservative source policy defaults", () => {
    const manifest = normalizeCourseManifest({
      courseId: "ai-intro",
      title: "\u4eba\u5de5\u667a\u80fd\u5bfc\u8bba",
      discipline: "\u8ba1\u7b97\u673a\u4e0e\u4eba\u5de5\u667a\u80fd",
      level: "undergraduate",
      description: "\u9762\u5411\u672c\u79d1\u4f4e\u5e74\u7ea7\u7684\u4eba\u5de5\u667a\u80fd\u57fa\u7840\u8bfe\u7a0b\u3002",
      chapters: [
        {
          id: "01-foundations",
          title: "\u4eba\u5de5\u667a\u80fd\u57fa\u7840",
          objectives: ["\u7406\u89e3\u667a\u80fd\u4f53\u3001\u641c\u7d22\u3001\u8868\u793a\u5b66\u4e60\u7684\u57fa\u7840\u5173\u7cfb"],
          prerequisites: ["\u79bb\u6563\u6570\u5b66\u57fa\u7840"],
        },
      ],
    });

    expect(manifest).toMatchObject({
      courseId: "ai-intro",
      title: "\u4eba\u5de5\u667a\u80fd\u5bfc\u8bba",
      discipline: "\u8ba1\u7b97\u673a\u4e0e\u4eba\u5de5\u667a\u80fd",
      level: "undergraduate",
      sourcePolicy: {
        requireCourseSourceForPush: true,
        allowGeneralSupplement: true,
        maxSourceRefsPerResource: 3,
      },
    });
    expect(manifest.chapters[0]).toMatchObject({
      id: "01-foundations",
      title: "\u4eba\u5de5\u667a\u80fd\u57fa\u7840",
    });
  });

  it("creates a conservative default manifest when metadata is missing", () => {
    const manifest = createDefaultCourseManifest("\u673a\u5668\u5b66\u4e60\u57fa\u7840");

    expect(manifest).toMatchObject({
      courseId: "ji-qi-xue-xi-ji-chu",
      title: "\u673a\u5668\u5b66\u4e60\u57fa\u7840",
      discipline: "\u901a\u7528\u8bfe\u7a0b",
      level: "undergraduate",
      chapters: [],
      sourcePolicy: {
        requireCourseSourceForPush: true,
        allowGeneralSupplement: true,
      },
    });
  });
});
