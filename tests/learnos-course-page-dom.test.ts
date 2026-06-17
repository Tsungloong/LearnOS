import { describe, expect, it, vi } from "vitest";
import fs from "node:fs";
import path from "node:path";
import { JSDOM } from "jsdom";

function okJson(body: any) {
  return Promise.resolve({ ok: true, status: 200, json: async () => body });
}

describe("LearnOS course knowledge page", () => {
  it("renders course knowledge, notes wording, and source references without exposing jian.md", async () => {
    const html = `
      <main>
        <section id="learnos-course-workspace"></section>
      </main>
    `;
    const dom = new JSDOM(html, {
      url: "http://localhost/api/plugins/education-core/page",
      runScripts: "dangerously",
      pretendToBeVisual: true,
    });

    (dom.window as any).fetch = vi.fn((url: string) => {
      if (url.includes("/course-workspace/index")) {
        return okJson({
          ok: true,
          index: {
            course: { title: "\u4eba\u5de5\u667a\u80fd\u5bfc\u8bba" },
            coverage: { fileCount: 2, noteCount: 1, chapterCount: 1 },
            chapters: [
              {
                chapter: { title: "\u667a\u80fd\u4f53\u57fa\u7840" },
                noteSummary: "\u7b14\u8bb0\uff1a\u5b66\u751f\u5e38\u6df7\u6dc6\u667a\u80fd\u4f53\u548c\u5355\u4e2a\u6a21\u578b\u3002",
                topics: ["\u667a\u80fd\u4f53", "\u641c\u7d22"],
                files: [
                  { path: "chapters/01-foundations/jian.md", title: "\u7b14\u8bb0", kind: "note" },
                  { path: "chapters/01-foundations/lecture.md", title: "\u667a\u80fd\u4f53\u8bb2\u4e49", kind: "lecture" },
                ],
              },
            ],
          },
        });
      }
      return okJson({ ok: true });
    });

    const script = fs.readFileSync(path.resolve("plugins", "education-core", "assets", "education-page.js"), "utf-8");
    (dom.window as any).__LEARNOS_TEST_HOOKS__ = true;
    dom.window.eval(script);
    dom.window.dispatchEvent(new dom.window.CustomEvent("learnos:test-course-knowledge"));
    await new Promise((resolve) => setTimeout(resolve, 0));

    const text = dom.window.document.body.textContent || "";
    expect(text).toContain("\u8bfe\u7a0b\u77e5\u8bc6\u7a7a\u95f4");
    expect(text).toContain("\u4eba\u5de5\u667a\u80fd\u5bfc\u8bba");
    expect(text).toContain("\u7b14\u8bb0");
    expect(text).toContain("\u6765\u6e90\u5f15\u7528");
    expect(text).toContain("\u667a\u80fd\u4f53\u8bb2\u4e49");
    expect(text).not.toContain("jian.md");
    expect(text).not.toContain("HanaAgent");
  });
});
