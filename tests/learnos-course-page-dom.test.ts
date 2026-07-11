import { describe, expect, it, vi } from "vitest";
import fs from "node:fs";
import path from "node:path";
import { JSDOM } from "jsdom";
import { Hono } from "hono";
import registerEducationPage from "../plugins/education-core/routes/page.ts";
import { EDUCATION_BROWSER_CONTRACT } from "../shared/education-contract.ts";

const CONTRACT_BROWSER_SCRIPT = fs.readFileSync(
  path.resolve("plugins", "education-core", "assets", "education-contract-browser.js"),
  "utf-8",
);

function evalEducationPage(dom: JSDOM, script: string) {
  if (!dom.window.document.getElementById("learnos-education-contract")) {
    const element = dom.window.document.createElement("script");
    element.id = "learnos-education-contract";
    element.type = "application/json";
    element.textContent = JSON.stringify(EDUCATION_BROWSER_CONTRACT);
    dom.window.document.head.appendChild(element);
  }
  dom.window.eval(CONTRACT_BROWSER_SCRIPT);
  dom.window.eval(script);
}

function okJson(body: any) {
  return Promise.resolve({ ok: true, status: 200, json: async () => body });
}

describe("LearnOS course knowledge page", () => {
  const courseListJson = {
    ok: true,
    plugin: "education-core",
    stored: true,
    courses: [{ courseId: "ai-intro", title: "人工智能导论", status: "draft", fileCount: 2, updatedAt: "2026-07-08T00:00:00.000Z" }],
    meta: { count: 1 },
  };

  it("wires the real page shell to the stored course detail route", async () => {
    const app = new Hono();
    registerEducationPage(app, { pluginId: "education-core" });
    const res = await app.request("http://plugin/page");
    const html = await res.text();
    const dom = new JSDOM(html, {
      url: "http://localhost/api/plugins/education-core/page",
      runScripts: "dangerously",
      pretendToBeVisual: true,
    });

    (dom.window as any).fetch = vi.fn((url: string) => {
      if (url.includes("/course-workspace/courses/ai-intro")) {
        return okJson({
          ok: true,
          plugin: "education-core",
          course: courseListJson.courses[0],
          index: {
            course: { title: "\u4eba\u5de5\u667a\u80fd\u5bfc\u8bba" },
            coverage: { fileCount: 2, noteCount: 1, chapterCount: 1 },
            chapters: [
              {
                chapter: { title: "\u667a\u80fd\u4f53\u57fa\u7840" },
                noteSummary: "\u7b14\u8bb0\uff1a\u5b66\u751f\u5e38\u6df7\u6dc6\u667a\u80fd\u4f53\u548c\u5355\u4e2a\u6a21\u578b\u3002",
                topics: ["\u667a\u80fd\u4f53"],
                files: [{ path: "chapters/01-foundations/jian.md", title: "\u7b14\u8bb0", kind: "note" }],
              },
            ],
          },
        });
      }
      if (url.includes("/course-workspace/courses")) {
        return okJson(courseListJson);
      }
      if (url.includes("/learnos/turn")) {
        return okJson({ ok: true, result: { projection: null } });
      }
      if (url.includes("/profile")) return okJson({ profile: { current: { dimensions: [] } } });
      if (url.includes("/paths")) return okJson({ items: [] });
      if (url.includes("/assessments")) return okJson({ items: [] });
      if (url.includes("/resource-packs")) return okJson({ items: [] });
      if (url.includes("/sidecar")) return okJson({ state: { events: [] } });
      if (url.includes("/reflection")) return okJson({ reflection: { abilities: [], reasonChain: [], boundary: {} } });
      if (url.includes("/memory")) return okJson({ ok: true, items: [] });
      return okJson({ ok: true });
    });

    const script = fs.readFileSync(path.resolve("plugins", "education-core", "assets", "education-page.js"), "utf-8");
    evalEducationPage(dom, script);
    await new Promise((resolve) => setTimeout(resolve, 0));
    await new Promise((resolve) => setTimeout(resolve, 0));

    expect((dom.window as any).fetch).toHaveBeenCalledWith(
      expect.stringContaining("/course-workspace/courses/ai-intro"),
      expect.anything(),
    );
    expect((dom.window as any).fetch).not.toHaveBeenCalledWith(
      expect.stringContaining("/course-workspace/index"),
      expect.anything(),
    );
    expect((dom.window as any).fetch).not.toHaveBeenCalledWith(
      expect.stringContaining("/learnos/turn"),
      expect.anything(),
    );
    const text = dom.window.document.body.textContent || "";
    expect(text).toContain("\u8bfe\u7a0b\u77e5\u8bc6\u7a7a\u95f4");
    expect(text).toContain("\u4eba\u5de5\u667a\u80fd\u5bfc\u8bba");
    expect(text).toContain("\u7b14\u8bb0");
    expect(dom.window.document.querySelector(".learnos-source-title")?.textContent).toBe("\u8bfe\u7a0b\u7b14\u8bb0");
    expect(text).not.toContain("jian.md");
  });

  it("loads stored course coverage with the second chapter while hiding jian.md", async () => {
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
      if (url.includes("/course-workspace/courses/ai-intro")) {
        return okJson({
          ok: true,
          plugin: "education-core",
          course: courseListJson.courses[0],
          index: {
            course: { title: "\u4eba\u5de5\u667a\u80fd\u5bfc\u8bba" },
            coverage: { fileCount: 7, noteCount: 2, chapterCount: 2 },
            chapters: [
              {
                chapter: { id: "01-foundations", title: "\u667a\u80fd\u4f53\u57fa\u7840" },
                noteSummary: "\u7b14\u8bb0\uff1a\u5b66\u751f\u5e38\u6df7\u6dc6\u667a\u80fd\u4f53\u548c\u5355\u4e2a\u6a21\u578b\u3002",
                topics: ["\u667a\u80fd\u4f53"],
                files: [
                  { path: "chapters/01-foundations/jian.md", title: "\u7b14\u8bb0", kind: "note" },
                  { path: "chapters/01-foundations/lecture.md", title: "\u667a\u80fd\u4f53\u8bb2\u4e49", kind: "lecture" },
                ],
              },
              {
                chapter: { id: "02-representation", title: "\u77e5\u8bc6\u8868\u793a\u4e0e\u7279\u5f81" },
                noteSummary: "\u7b14\u8bb0\uff1a\u77e5\u8bc6\u8868\u793a\u4f1a\u5f71\u54cd\u63a8\u7406\u548c\u5b66\u4e60\u6548\u679c\u3002",
                topics: ["\u77e5\u8bc6\u8868\u793a", "\u7279\u5f81\u5de5\u7a0b"],
                files: [
                  { path: "chapters/02-representation/jian.md", title: "\u7b14\u8bb0", kind: "note" },
                  { path: "chapters/02-representation/lecture.md", title: "\u77e5\u8bc6\u8868\u793a\u8bb2\u4e49", kind: "lecture" },
                  { path: "chapters/02-representation/exercises.md", title: "\u8868\u793a\u7ec3\u4e60", kind: "exercise" },
                ],
              },
            ],
          },
        });
      }
      if (url.includes("/course-workspace/courses")) {
        return okJson(courseListJson);
      }
      return okJson({ ok: true });
    });

    const script = fs.readFileSync(path.resolve("plugins", "education-core", "assets", "education-page.js"), "utf-8");
    (dom.window as any).__LEARNOS_TEST_HOOKS__ = true;
    evalEducationPage(dom, script);
    dom.window.dispatchEvent(new dom.window.CustomEvent("learnos:test-course-knowledge"));
    await new Promise((resolve) => setTimeout(resolve, 0));
    await new Promise((resolve) => setTimeout(resolve, 0));

    expect((dom.window as any).fetch).toHaveBeenCalledWith(
      expect.stringContaining("/course-workspace/courses/ai-intro"),
      expect.anything(),
    );
    const text = dom.window.document.body.textContent || "";
    expect(text).toContain("\u77e5\u8bc6\u8868\u793a");
    expect(text).not.toContain("jian.md");
  });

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
      if (url.includes("/course-workspace/courses/ai-intro")) {
        return okJson({
          ok: true,
          plugin: "education-core",
          course: courseListJson.courses[0],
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
      if (url.includes("/course-workspace/courses")) {
        return okJson(courseListJson);
      }
      return okJson({ ok: true });
    });

    const script = fs.readFileSync(path.resolve("plugins", "education-core", "assets", "education-page.js"), "utf-8");
    (dom.window as any).__LEARNOS_TEST_HOOKS__ = true;
    evalEducationPage(dom, script);
    dom.window.dispatchEvent(new dom.window.CustomEvent("learnos:test-course-knowledge"));
    await new Promise((resolve) => setTimeout(resolve, 0));
    await new Promise((resolve) => setTimeout(resolve, 0));

    const text = dom.window.document.body.textContent || "";
    expect(text).toContain("\u8bfe\u7a0b\u77e5\u8bc6\u7a7a\u95f4");
    expect(text).toContain("\u4eba\u5de5\u667a\u80fd\u5bfc\u8bba");
    expect(text).toContain("\u7b14\u8bb0");
    expect(text).toContain("\u6765\u6e90\u5f15\u7528");
    expect(text).toContain("\u667a\u80fd\u4f53\u8bb2\u4e49");
    const sourceTitles = Array.from(dom.window.document.querySelectorAll(".learnos-source-title") as NodeListOf<Element>)
      .map((node) => node.textContent);
    expect(sourceTitles).toEqual([
      "\u8bfe\u7a0b\u7b14\u8bb0",
      "\u667a\u80fd\u4f53\u8bb2\u4e49",
    ]);
    expect(text).not.toContain("jian.md");
    expect(text).not.toContain("HanaAgent");
  });

  it("sends course source refs when the learner chooses a generated resource", async () => {
    const html = `
      <main>
        <section id="learnos-resource-offer"></section>
        <section id="learnos-review-drawer"></section>
        <section id="learnos-course-workspace"></section>
      </main>
    `;
    const dom = new JSDOM(html, {
      url: "http://localhost/api/plugins/education-core/page",
      runScripts: "dangerously",
      pretendToBeVisual: true,
    });

    const sourceRef = {
      sourceId: "chapters/01-foundations/jian.md",
      filePath: "chapters/01-foundations/jian.md",
      title: "\u7b14\u8bb0",
      chapterId: "01-foundations",
      kind: "note",
      grounding: "note",
      excerpt: "\u5b66\u751f\u5e38\u6df7\u6dc6\u667a\u80fd\u4f53\u548c\u5355\u4e2a\u6a21\u578b\u3002",
      confidence: 0.94,
    };
    const choiceBodies: any[] = [];

    (dom.window as any).fetch = vi.fn((url: string, init?: RequestInit) => {
      if (url.includes("/course-workspace/courses/ai-intro")) {
        return okJson({
          ok: true,
          plugin: "education-core",
          course: courseListJson.courses[0],
          index: {
            course: { title: "\u4eba\u5de5\u667a\u80fd\u5bfc\u8bba" },
            coverage: { fileCount: 1, noteCount: 1, chapterCount: 1 },
            chapters: [
              {
                chapter: { id: "01-foundations", title: "\u667a\u80fd\u4f53\u57fa\u7840" },
                noteSummary: "\u7b14\u8bb0\uff1a\u5b66\u751f\u5e38\u6df7\u6dc6\u667a\u80fd\u4f53\u548c\u5355\u4e2a\u6a21\u578b\u3002",
                topics: ["\u667a\u80fd\u4f53"],
                files: [{ ...sourceRef, path: sourceRef.filePath }],
              },
            ],
            sourceRefs: [sourceRef],
          },
        });
      }
      if (url.includes("/course-workspace/courses")) {
        return okJson(courseListJson);
      }
      if (url.includes("/learnos/turn")) {
        return okJson({
          ok: true,
          result: {
            projection: {
              bubble: { text: "\u89c2\u5bdf\u5230\u91cd\u590d\u56f0\u60d1\u3002" },
              resourceOffer: {
                visible: true,
                title: "\u751f\u6210\u5fae\u7ec3\u4e60",
                summary: "\u5efa\u8bae\u57fa\u4e8e\u8bfe\u7a0b\u7b14\u8bb0\u751f\u6210\u3002",
                choices: [{ id: "micro_practice", label: "\u5fae\u7ec3\u4e60", description: "\u4e09\u9053\u9898" }],
              },
              collaboration: { text: "\u672c\u8f6e\u6682\u672a\u8c03\u7528\u591a\u667a\u80fd\u4f53\u3002" },
            },
          },
        });
      }
      if (url.includes("/learnos/resource-choice")) {
        choiceBodies.push(JSON.parse(String(init?.body || "{}")));
        return okJson({
          ok: true,
          result: {
            review: { decision: "approve", reasons: ["\u8bfe\u7a0b\u6765\u6e90\u5145\u8db3"] },
            resource: { title: "\u667a\u80fd\u4f53\u5fae\u7ec3\u4e60", sourceRefs: [sourceRef] },
          },
        });
      }
      if (url.includes("/profile")) return okJson({ profile: { current: { dimensions: [] } } });
      if (url.includes("/paths")) return okJson({ items: [] });
      if (url.includes("/assessments")) return okJson({ items: [] });
      if (url.includes("/resource-packs")) return okJson({ items: [] });
      if (url.includes("/sidecar")) return okJson({ state: { events: [] } });
      if (url.includes("/reflection")) return okJson({ reflection: { abilities: [], reasonChain: [], boundary: {} } });
      if (url.includes("/memory")) return okJson({ ok: true, items: [] });
      return okJson({ ok: true });
    });

    const script = fs.readFileSync(path.resolve("plugins", "education-core", "assets", "education-page.js"), "utf-8");
    (dom.window as any).__LEARNOS_TEST_HOOKS__ = true;
    evalEducationPage(dom, script);
    dom.window.dispatchEvent(new dom.window.CustomEvent("learnos:test-course-knowledge"));
    await new Promise((resolve) => setTimeout(resolve, 0));
    await new Promise((resolve) => setTimeout(resolve, 0));
    dom.window.dispatchEvent(new dom.window.CustomEvent("learnos:test-render"));
    await new Promise((resolve) => setTimeout(resolve, 0));
    await new Promise((resolve) => setTimeout(resolve, 0));

    const choice = dom.window.document.querySelector("[data-learnos-choice='micro_practice']") as HTMLButtonElement | null;
    expect(choice).toBeTruthy();
    choice?.click();
    await new Promise((resolve) => setTimeout(resolve, 0));

    expect(choiceBodies).toHaveLength(1);
    expect(choiceBodies[0]).toMatchObject({
      choiceId: "micro_practice",
      sourceRefs: [sourceRef],
    });
    const drawerText = dom.window.document.querySelector("#learnos-review-drawer")?.textContent || "";
    expect(drawerText).toContain("\u8bfe\u7a0b\u6765\u6e90\u5145\u8db3");
    expect(drawerText).toContain("\u667a\u80fd\u4f53\u5fae\u7ec3\u4e60");
    expect(drawerText).not.toContain("jian.md");
  });

  it("sends only second-chapter source refs when the chosen resource topic matches representation", async () => {
    const html = `
      <main>
        <form id="education-action-form">
          <input name="courseGoal" value="\u4eba\u5de5\u667a\u80fd\u5bfc\u8bba">
          <input name="topic" value="\u77e5\u8bc6\u8868\u793a">
        </form>
        <section id="learnos-resource-offer"></section>
        <section id="learnos-review-drawer"></section>
        <section id="learnos-course-workspace"></section>
      </main>
    `;
    const dom = new JSDOM(html, {
      url: "http://localhost/api/plugins/education-core/page",
      runScripts: "dangerously",
      pretendToBeVisual: true,
    });
    const choiceBodies: any[] = [];

    (dom.window as any).fetch = vi.fn((url: string, init?: RequestInit) => {
      if (url.includes("/course-workspace/courses/ai-intro")) {
        return okJson({
          ok: true,
          plugin: "education-core",
          course: courseListJson.courses[0],
          index: {
            course: {
              title: "\u4eba\u5de5\u667a\u80fd\u5bfc\u8bba",
              sourcePolicy: { maxSourceRefsPerResource: 3, allowGeneralSupplement: true },
            },
            coverage: { fileCount: 4, noteCount: 2, chapterCount: 2 },
            chapters: [
              {
                chapter: { id: "01-foundations", title: "\u667a\u80fd\u4f53\u57fa\u7840" },
                noteSummary: "\u7b14\u8bb0\uff1a\u667a\u80fd\u4f53\u548c\u73af\u5883\u8fb9\u754c\u3002",
                topics: ["\u667a\u80fd\u4f53"],
                files: [
                  {
                    path: "chapters/01-foundations/jian.md",
                    title: "\u7b14\u8bb0",
                    kind: "note",
                    chapterId: "01-foundations",
                    topics: ["\u667a\u80fd\u4f53"],
                    excerpt: "\u667a\u80fd\u4f53\u9700\u8981\u611f\u77e5\u73af\u5883\u5e76\u91c7\u53d6\u52a8\u4f5c\u3002",
                  },
                  {
                    path: "chapters/01-foundations/lecture.md",
                    title: "\u667a\u80fd\u4f53\u8bb2\u4e49",
                    kind: "lecture",
                    chapterId: "01-foundations",
                    topics: ["\u667a\u80fd\u4f53"],
                    excerpt: "\u667a\u80fd\u4f53\u5b9a\u4e49\u4e0e\u4efb\u52a1\u8fb9\u754c\u3002",
                  },
                ],
              },
              {
                chapter: { id: "02-representation", title: "\u77e5\u8bc6\u8868\u793a\u4e0e\u7279\u5f81" },
                noteSummary: "\u7b14\u8bb0\uff1a\u77e5\u8bc6\u8868\u793a\u4f1a\u6539\u53d8\u63a8\u7406\u7a7a\u95f4\u3002",
                topics: ["\u77e5\u8bc6\u8868\u793a", "\u7279\u5f81\u5de5\u7a0b"],
                files: [
                  {
                    path: "chapters/02-representation/jian.md",
                    title: "\u7b14\u8bb0",
                    kind: "note",
                    chapterId: "02-representation",
                    topics: ["\u77e5\u8bc6\u8868\u793a"],
                    excerpt: "\u77e5\u8bc6\u8868\u793a\u5305\u542b\u7b26\u53f7\u3001\u5411\u91cf\u548c\u7279\u5f81\u5de5\u7a0b\u3002",
                  },
                  {
                    path: "chapters/02-representation/lecture.md",
                    title: "\u77e5\u8bc6\u8868\u793a\u8bb2\u4e49",
                    kind: "lecture",
                    chapterId: "02-representation",
                    topics: ["\u77e5\u8bc6\u8868\u793a"],
                    excerpt: "\u77e5\u8bc6\u8868\u793a\u51b3\u5b9a\u6a21\u578b\u53ef\u89c1\u7684\u7279\u5f81\u3002",
                  },
                ],
              },
            ],
          },
        });
      }
      if (url.includes("/course-workspace/courses")) {
        return okJson(courseListJson);
      }
      if (url.includes("/learnos/turn")) {
        return okJson({
          ok: true,
          result: {
            projection: {
              bubble: { text: "\u89c2\u5bdf\u5230\u77e5\u8bc6\u8868\u793a\u5361\u70b9\u3002" },
              resourceOffer: {
                visible: true,
                title: "\u751f\u6210\u5fae\u7ec3\u4e60",
                summary: "\u5efa\u8bae\u57fa\u4e8e\u5f53\u524d\u4e3b\u9898\u751f\u6210\u3002",
                choices: [{ id: "micro_practice", label: "\u5fae\u7ec3\u4e60", description: "\u4e09\u9053\u9898" }],
              },
              collaboration: { text: "\u672c\u8f6e\u6682\u672a\u8c03\u7528\u591a\u667a\u80fd\u4f53\u3002" },
            },
          },
        });
      }
      if (url.includes("/learnos/resource-choice")) {
        choiceBodies.push(JSON.parse(String(init?.body || "{}")));
        return okJson({
          ok: true,
          result: {
            review: { decision: "approve", reasons: ["\u4e8c\u7ae0\u6765\u6e90\u5339\u914d"] },
            resource: { title: "\u77e5\u8bc6\u8868\u793a\u5fae\u7ec3\u4e60" },
          },
        });
      }
      return okJson({ ok: true });
    });

    const script = fs.readFileSync(path.resolve("plugins", "education-core", "assets", "education-page.js"), "utf-8");
    (dom.window as any).__LEARNOS_TEST_HOOKS__ = true;
    evalEducationPage(dom, script);
    dom.window.dispatchEvent(new dom.window.CustomEvent("learnos:test-course-knowledge"));
    await new Promise((resolve) => setTimeout(resolve, 0));
    await new Promise((resolve) => setTimeout(resolve, 0));
    dom.window.dispatchEvent(new dom.window.CustomEvent("learnos:test-render"));
    await new Promise((resolve) => setTimeout(resolve, 0));
    await new Promise((resolve) => setTimeout(resolve, 0));

    const choice = dom.window.document.querySelector("[data-learnos-choice='micro_practice']") as HTMLButtonElement | null;
    expect(choice).toBeTruthy();
    choice?.click();
    await new Promise((resolve) => setTimeout(resolve, 0));

    expect(choiceBodies).toHaveLength(1);
    expect(choiceBodies[0].sourceRefs).toEqual(
      expect.arrayContaining([
        expect.objectContaining({
          filePath: expect.stringContaining("chapters/02-representation/"),
          chapterId: "02-representation",
          verified: true,
        }),
      ]),
    );
    expect(choiceBodies[0].sourceRefs).not.toEqual(
      expect.arrayContaining([
        expect.objectContaining({ filePath: expect.stringContaining("chapters/01-foundations/") }),
      ]),
    );
  });

  it("sends a general supplement ref instead of stale course refs for unmatched resource topics", async () => {
    const html = `
      <main>
        <form id="education-action-form">
          <input name="courseGoal" value="\u4eba\u5de5\u667a\u80fd\u5bfc\u8bba">
          <input name="topic" value="Transformer QKV">
        </form>
        <section id="learnos-resource-offer"></section>
        <section id="learnos-review-drawer"></section>
        <section id="learnos-course-workspace"></section>
      </main>
    `;
    const dom = new JSDOM(html, {
      url: "http://localhost/api/plugins/education-core/page",
      runScripts: "dangerously",
      pretendToBeVisual: true,
    });
    const choiceBodies: any[] = [];

    (dom.window as any).fetch = vi.fn((url: string, init?: RequestInit) => {
      if (url.includes("/course-workspace/courses/ai-intro")) {
        return okJson({
          ok: true,
          plugin: "education-core",
          course: courseListJson.courses[0],
          index: {
            course: { title: "\u4eba\u5de5\u667a\u80fd\u5bfc\u8bba" },
            coverage: { fileCount: 2, noteCount: 1, chapterCount: 1 },
            chapters: [
              {
                chapter: { id: "01-foundations", title: "\u667a\u80fd\u4f53\u57fa\u7840" },
                noteSummary: "\u7b14\u8bb0\uff1a\u667a\u80fd\u4f53\u548c\u73af\u5883\u8fb9\u754c\u3002",
                topics: ["\u667a\u80fd\u4f53"],
                files: [
                  {
                    path: "chapters/01-foundations/jian.md",
                    title: "\u7b14\u8bb0",
                    kind: "note",
                    chapterId: "01-foundations",
                    topics: ["\u667a\u80fd\u4f53"],
                    excerpt: "\u667a\u80fd\u4f53\u9700\u8981\u611f\u77e5\u73af\u5883\u5e76\u91c7\u53d6\u52a8\u4f5c\u3002",
                  },
                  {
                    path: "chapters/01-foundations/lecture.md",
                    title: "\u667a\u80fd\u4f53\u8bb2\u4e49",
                    kind: "lecture",
                    chapterId: "01-foundations",
                    topics: ["\u667a\u80fd\u4f53"],
                    excerpt: "\u667a\u80fd\u4f53\u5b9a\u4e49\u4e0e\u4efb\u52a1\u8fb9\u754c\u3002",
                  },
                ],
              },
            ],
          },
        });
      }
      if (url.includes("/course-workspace/courses")) {
        return okJson(courseListJson);
      }
      if (url.includes("/learnos/turn")) {
        return okJson({
          ok: true,
          result: {
            projection: {
              bubble: { text: "\u89c2\u5bdf\u5230 QKV \u5361\u70b9\u3002" },
              resourceOffer: {
                visible: true,
                title: "\u751f\u6210\u5fae\u7ec3\u4e60",
                summary: "\u5efa\u8bae\u57fa\u4e8e\u5f53\u524d\u4e3b\u9898\u751f\u6210\u3002",
                choices: [{ id: "micro_practice", label: "\u5fae\u7ec3\u4e60", description: "\u4e09\u9053\u9898" }],
              },
              collaboration: { text: "\u672c\u8f6e\u6682\u672a\u8c03\u7528\u591a\u667a\u80fd\u4f53\u3002" },
            },
          },
        });
      }
      if (url.includes("/learnos/resource-choice")) {
        choiceBodies.push(JSON.parse(String(init?.body || "{}")));
        return okJson({
          ok: true,
          result: {
            review: { decision: "approve", reasons: ["\u901a\u7528\u8865\u5145\u5df2\u6807\u6ce8"] },
            resource: { title: "Transformer QKV \u5fae\u7ec3\u4e60" },
          },
        });
      }
      return okJson({ ok: true });
    });

    const script = fs.readFileSync(path.resolve("plugins", "education-core", "assets", "education-page.js"), "utf-8");
    (dom.window as any).__LEARNOS_TEST_HOOKS__ = true;
    evalEducationPage(dom, script);
    dom.window.dispatchEvent(new dom.window.CustomEvent("learnos:test-course-knowledge"));
    await new Promise((resolve) => setTimeout(resolve, 0));
    await new Promise((resolve) => setTimeout(resolve, 0));
    dom.window.dispatchEvent(new dom.window.CustomEvent("learnos:test-render"));
    await new Promise((resolve) => setTimeout(resolve, 0));
    await new Promise((resolve) => setTimeout(resolve, 0));

    const choice = dom.window.document.querySelector("[data-learnos-choice='micro_practice']") as HTMLButtonElement | null;
    expect(choice).toBeTruthy();
    choice?.click();
    await new Promise((resolve) => setTimeout(resolve, 0));

    expect(choiceBodies).toHaveLength(1);
    expect(choiceBodies[0].sourceRefs).toEqual([
      expect.objectContaining({
        sourceId: "general-supplement",
        grounding: "general_supplement",
        filePath: "",
      }),
    ]);
    expect(choiceBodies[0].sourceRefs).not.toEqual(
      expect.arrayContaining([
        expect.objectContaining({ filePath: expect.stringContaining("chapters/01-foundations/") }),
      ]),
    );
  });
});
