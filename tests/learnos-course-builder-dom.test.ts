import { describe, expect, it, vi } from "vitest";
import { Hono } from "hono";
import fs from "node:fs";
import path from "node:path";
import { JSDOM } from "jsdom";
import registerEducationPage from "../plugins/education-core/routes/page.ts";

const MOJIBAKE_PATTERN =
  /[�]|涓|鍏|瀛|鏃|绗|璧|寤|鐢|鏂|鍙|浜|鏌|鏁|妯|鍒|鏇|姝|褰|璇|鍗|浣|鎶|欏|缁|閿|屾|鈧|銆|鐎|閺/;
const CONTRACT_BROWSER_SCRIPT = fs.readFileSync(
  path.resolve("plugins", "education-core", "assets", "education-contract-browser.js"),
  "utf-8",
);

function okJson(body: any) {
  return Promise.resolve({ ok: true, status: 200, json: async () => body });
}

function expectCleanChinese(text: string) {
  expect(text).not.toMatch(MOJIBAKE_PATTERN);
}

async function builderDom() {
  const app = new Hono();
  registerEducationPage(app, { pluginId: "education-core" });
  const search = "?sessionPath=%2Fsessions%2Fdemo.jsonl";
  const res = await app.request(`http://plugin/page${search}`);
  expect(res.status).toBe(200);
  const html = await res.text();
  return new JSDOM(html, {
    url: `http://localhost/api/plugins/education-core/page${search}`,
    runScripts: "dangerously",
    pretendToBeVisual: true,
  });
}

async function bootBuilder(dom: JSDOM) {
  const script = fs.readFileSync(path.resolve("plugins", "education-core", "assets", "education-page.js"), "utf-8");
  (dom.window as any).__LEARNOS_TEST_HOOKS__ = true;
  dom.window.eval(CONTRACT_BROWSER_SCRIPT);
  dom.window.eval(script);
  dom.window.dispatchEvent(new dom.window.CustomEvent("learnos:test-course-builder"));
  await vi.waitFor(() => {
    expect(dom.window.document.getElementById("learnos-course-builder-section")?.textContent)
      .not.toContain("正在加载课程列表");
  });
}

describe("LearnOS course builder page shell", () => {
  it("exposes the course builder tab and panel in the workbench shell", async () => {
    const app = new Hono();
    registerEducationPage(app, { pluginId: "education-core" });

    const res = await app.request("http://plugin/page");
    const html = await res.text();

    expect(res.status).toBe(200);
    expect(html).toContain("课程构建");
    expect(html).toContain("education-panel-course-builder");
    expect(html).toContain("learnos-course-builder-section");
    expect(html).toContain("learnos-course-builder-refresh");
    expectCleanChinese(html);
  });
});

describe("LearnOS course builder panel", () => {
  it("renders the course list with Chinese status labels only", async () => {
    const dom = await builderDom();
    (dom.window as any).fetch = vi.fn((url: string) => {
      if (url.includes("/course-workspace/courses")) {
        return okJson({
          ok: true,
          plugin: "education-core",
          stored: true,
          courses: [
            { courseId: "ai-intro", title: "人工智能导论", status: "draft", fileCount: 5, updatedAt: "2026-07-07T10:00:00Z" },
            { courseId: "ml-basics", title: "机器学习基础", status: "published", fileCount: 3, updatedAt: "2026-07-06T10:00:00Z" },
          ],
          meta: { count: 2 },
        });
      }
      return okJson({ ok: true });
    });

    await bootBuilder(dom);

    const body = dom.window.document.querySelector("main")?.textContent || "";
    expect(body).toContain("人工智能导论");
    expect(body).toContain("机器学习基础");
    expect(body).toContain("草稿");
    expect(body).toContain("已发布");
    expect(body).toContain("查看详情");
    expect(body).toContain("创建课程");
    expect(body).toContain("用示例课程快速创建");
    expect(body).not.toContain("draft");
    expect(body).not.toContain("published");
    expect(body).not.toContain("in_review");
    const cards = dom.window.document.querySelectorAll('[data-course-card="true"]');
    expect(cards.length).toBe(2);
    expectCleanChinese(body);
    dom.window.close();
  });

  it("navigates into course detail and back to the list", async () => {
    const dom = await builderDom();
    (dom.window as any).fetch = vi.fn((url: string) => {
      if (url.includes("/course-workspace/courses/ai-intro")) {
        return okJson({
          ok: true,
          plugin: "education-core",
          course: {
            courseId: "ai-intro",
            status: "in_review",
            manifest: { title: "人工智能导论" },
          },
          index: {
            coverage: { fileCount: 5, noteCount: 2, chapterCount: 2 },
            chapters: [
              { chapter: { id: "01", title: "智能体基础" }, noteSummary: "学生容易混淆边界。", files: [], topics: [] },
              { chapter: { id: "02", title: "知识表示" }, files: [], topics: [] },
            ],
          },
        });
      }
      if (url.includes("/course-workspace/courses")) {
        return okJson({
          ok: true,
          plugin: "education-core",
          stored: true,
          courses: [
            { courseId: "ai-intro", title: "人工智能导论", status: "in_review", fileCount: 5 },
          ],
          meta: { count: 1 },
        });
      }
      return okJson({ ok: true });
    });

    await bootBuilder(dom);

    const detailButton = dom.window.document.querySelector('[data-course-action="detail"]') as any;
    expect(detailButton).toBeTruthy();
    detailButton.click();
    await vi.waitFor(() => {
      expect(dom.window.document.querySelector("main")?.textContent).toContain("返回课程列表");
      expect(detailButton.disabled).toBe(false);
    });

    let body = dom.window.document.querySelector("main")?.textContent || "";
    expect(body).toContain("智能体基础");
    expect(body).toContain("知识表示");
    expect(body).toContain("审查中");
    expect(body).toContain("返回课程列表");
    expect(body).not.toContain("in_review");
    expectCleanChinese(body);

    const backButton = dom.window.document.querySelector('[data-course-action="back"]') as any;
    expect(backButton).toBeTruthy();
    backButton.click();
    await vi.waitFor(() => {
      expect(dom.window.document.querySelector("main")?.textContent).toContain("查看详情");
      expect(backButton.disabled).toBe(false);
    });

    body = dom.window.document.querySelector("main")?.textContent || "";
    expect(body).toContain("查看详情");
    expectCleanChinese(body);
    dom.window.close();
  });

  it("creates the demo course through the quick-create action", async () => {
    const posts: any[] = [];
    const dom = await builderDom();
    (dom.window as any).fetch = vi.fn((url: string, init?: any) => {
      if (init && init.method === "POST") {
        posts.push({ url, body: JSON.parse(init.body) });
        return okJson({ ok: true, stored: true, course: { courseId: "ai-intro-builder-demo", status: "draft" } });
      }
      return okJson({ ok: true, plugin: "education-core", stored: true, courses: [], meta: { count: 0 } });
    });

    await bootBuilder(dom);

    const demoButton = dom.window.document.querySelector('[data-course-action="create-demo"]') as any;
    expect(demoButton).toBeTruthy();
    demoButton.click();
    await vi.waitFor(() => {
      expect(posts).toHaveLength(1);
      expect(dom.window.document.getElementById("education-action-status")?.textContent)
        .toContain("示例课程已创建");
      expect(demoButton.disabled).toBe(false);
    });

    expect(posts.length).toBe(1);
    expect(posts[0].url).toContain("/course-workspace/courses");
    expect(posts[0].body.manifest.title).toContain("人工智能导论");
    expect(Array.isArray(posts[0].body.files)).toBe(true);
    expect(posts[0].body.files.length).toBeGreaterThan(0);
    dom.window.close();
  });

  it("renders build items with quality and teacher review in Chinese only, and reviews an item", async () => {
    const posts: any[] = [];
    const dom = await builderDom();
    let approved = false;
    const buildBody = () => ({
      ok: true,
      plugin: "education-core",
      courseId: "ai-intro",
      build: {
        buildId: "bld-1",
        courseId: "ai-intro",
        status: "in_review",
        items: [
          {
            itemId: "01--outline",
            chapterId: "01",
            title: "智能体基础 · 课程讲纲",
            objective: "理解智能体与环境的边界",
            sourceRefs: [{ kind: "note", title: "笔记", grounding: "course" }],
            draftMaterial: {
              goal: "理解智能体与环境的边界",
              sourceExcerpts: ["智能体需要感知环境并选择动作。"],
              teachingMoves: ["先用讲义回顾感知-动作循环", "再用笔记里的误区做对照讨论"],
              checkQuestion: "智能体和环境的边界由什么决定？",
            },
            qualityReview: { status: "pass", reasons: ["资源有课程来源支撑。"] },
            teacherReview: { decision: approved ? "approve" : "pending" },
          },
          {
            itemId: "02--outline",
            chapterId: "02",
            title: "知识表示 · 课程讲纲",
            objective: "比较不同知识表示方式",
            sourceRefs: [],
            draftMaterial: { goal: "比较不同知识表示方式" },
            qualityReview: { status: "revise", reasons: ["缺少课程来源。"] },
            teacherReview: { decision: "pending" },
          },
        ],
      },
    });
    (dom.window as any).fetch = vi.fn((url: string, init?: any) => {
      if (init && init.method === "POST") {
        posts.push({ url, body: JSON.parse(init.body) });
        approved = true;
        return okJson({
          ok: true,
          plugin: "education-core",
          courseId: "ai-intro",
          build: buildBody().build,
          reviewSummary: { total: 2, approved: 1, revisionRequested: 0, pending: 1 },
        });
      }
      if (url.includes("/builds/bld-1")) {
        return okJson(buildBody());
      }
      if (url.includes("/course-workspace/courses/ai-intro")) {
        return okJson({
          ok: true,
          plugin: "education-core",
          course: { courseId: "ai-intro", status: "in_review", currentBuildId: "bld-1", manifest: { title: "人工智能导论" } },
          index: {
            coverage: { fileCount: 4, noteCount: 2, chapterCount: 2 },
            chapters: [
              { chapter: { id: "01", title: "智能体基础" }, files: [], topics: [] },
              { chapter: { id: "02", title: "知识表示" }, files: [], topics: [] },
            ],
          },
        });
      }
      return okJson({
        ok: true,
        plugin: "education-core",
        stored: true,
        courses: [{ courseId: "ai-intro", title: "人工智能导论", status: "in_review", fileCount: 4 }],
        meta: { count: 1 },
      });
    });

    await bootBuilder(dom);
    (dom.window.document.querySelector('[data-course-action="detail"]') as any).click();
    await vi.waitFor(() => {
      expect(dom.window.document.querySelector("main")?.textContent).toContain("智能体基础 · 课程讲纲");
    });

    const body = dom.window.document.querySelector("main")?.textContent || "";
    expect(body).toContain("智能体基础 · 课程讲纲");
    expect(body).toContain("通过");
    expect(body).toContain("需修改");
    expect(body).toContain("待审查");
    expect(body).toContain("教学动作");
    expect(body).toContain("检查题");
    expect(body).toContain("0 / 2 项已通过");
    expect(body).not.toContain("in_review");
    expect(body).not.toContain("pending");
    expect(body).not.toContain("revise");
    expect(body).not.toContain("qualityReview");
    const qualityChips = dom.window.document.querySelectorAll('[data-course-quality="true"]');
    expect(qualityChips.length).toBe(2);
    const publishButton = dom.window.document.querySelector('[data-course-action="publish"]') as any;
    expect(publishButton).toBeTruthy();
    expect(publishButton.disabled).toBe(true);
    expectCleanChinese(body);

    const enumLeaks = ["draft", "in_review", "published", "pending", "approve", "revise", "pass", "partial"];
    dom.window.document.querySelectorAll("[title], [aria-label]").forEach((node) => {
      const visibleAttrs = (node.getAttribute("title") || "") + " " + (node.getAttribute("aria-label") || "");
      enumLeaks.forEach((leak) => expect(visibleAttrs).not.toContain(leak));
    });

    const approveButton = dom.window.document.querySelector('[data-course-action="review-approve"]') as any;
    expect(approveButton).toBeTruthy();
    approveButton.click();
    await vi.waitFor(() => {
      expect(posts).toHaveLength(1);
      expect(dom.window.document.querySelector("main")?.textContent).toContain("1 / 2 项已通过");
      expect(dom.window.document.getElementById("education-action-status")?.textContent)
        .toContain("草稿项已通过");
      expect(approveButton.disabled).toBe(false);
    });

    expect(posts.length).toBe(1);
    expect(posts[0].url).toContain("/builds/bld-1/items/01--outline/review");
    expect(posts[0].body.decision).toBe("approve");

    const rerendered = dom.window.document.querySelector("main")?.textContent || "";
    expect(rerendered).toContain("1 / 2 项已通过");
    expect(rerendered).toContain("已通过");
    dom.window.close();
  });

  it("maps stale build review 409 to Chinese guidance", async () => {
    const dom = await builderDom();
    (dom.window as any).fetch = vi.fn((url: string, init?: any) => {
      if (init && init.method === "POST" && url.includes("/review")) {
        return Promise.resolve({ ok: false, status: 409, json: async () => ({ ok: false, error: "stale_build" }) });
      }
      if (url.includes("/builds/bld-1")) {
        return okJson({
          ok: true,
          plugin: "education-core",
          courseId: "ai-intro",
          build: {
            buildId: "bld-1",
            items: [{
              itemId: "01--outline",
              chapterId: "01",
              title: "智能体基础 · 课程讲纲",
              qualityReview: { status: "pass", reasons: [] },
              teacherReview: { decision: "pending" },
            }],
          },
        });
      }
      if (url.includes("/course-workspace/courses/ai-intro")) {
        return okJson({
          ok: true,
          plugin: "education-core",
          course: { courseId: "ai-intro", status: "in_review", currentBuildId: "bld-1", manifest: { title: "人工智能导论" } },
          index: { coverage: {}, chapters: [{ chapter: { id: "01", title: "智能体基础" }, files: [], topics: [] }] },
        });
      }
      return okJson({
        ok: true,
        plugin: "education-core",
        stored: true,
        courses: [{ courseId: "ai-intro", title: "人工智能导论", status: "in_review", fileCount: 4 }],
        meta: { count: 1 },
      });
    });

    await bootBuilder(dom);
    (dom.window.document.querySelector('[data-course-action="detail"]') as any).click();
    await vi.waitFor(() => {
      expect(dom.window.document.querySelector('[data-course-action="review-approve"]')).toBeTruthy();
    });

    const approveButton = dom.window.document.querySelector('[data-course-action="review-approve"]') as any;
    approveButton.click();
    await vi.waitFor(() => {
      expect(dom.window.document.getElementById("education-action-status")?.textContent)
        .toContain("已被更新的构建取代");
      expect(approveButton.disabled).toBe(false);
    });

    const status = dom.window.document.getElementById("education-action-status");
    expect(status && status.textContent).toContain("已被更新的构建取代");
    expect(status && status.textContent).not.toContain("stale_build");
    dom.window.close();
  });

  it("maps publish 409 errors to Chinese guidance", async () => {
    const dom = await builderDom();
    (dom.window as any).fetch = vi.fn((url: string, init?: any) => {
      if (init && init.method === "POST" && url.includes("/publish")) {
        return Promise.resolve({ ok: false, status: 409, json: async () => ({ ok: false, error: "build_not_ready" }) });
      }
      if (url.includes("/builds/bld-1")) {
        return okJson({
          ok: true,
          plugin: "education-core",
          courseId: "ai-intro",
          build: {
            buildId: "bld-1",
            items: [{
              itemId: "01--outline",
              chapterId: "01",
              title: "智能体基础 · 课程讲纲",
              qualityReview: { status: "pass", reasons: [] },
              teacherReview: { decision: "approve" },
            }],
          },
        });
      }
      if (url.includes("/course-workspace/courses/ai-intro")) {
        return okJson({
          ok: true,
          plugin: "education-core",
          course: { courseId: "ai-intro", status: "in_review", currentBuildId: "bld-1", manifest: { title: "人工智能导论" } },
          index: { coverage: {}, chapters: [{ chapter: { id: "01", title: "智能体基础" }, files: [], topics: [] }] },
        });
      }
      return okJson({
        ok: true,
        plugin: "education-core",
        stored: true,
        courses: [{ courseId: "ai-intro", title: "人工智能导论", status: "in_review", fileCount: 4 }],
        meta: { count: 1 },
      });
    });

    await bootBuilder(dom);
    (dom.window.document.querySelector('[data-course-action="detail"]') as any).click();
    await vi.waitFor(() => {
      expect(dom.window.document.querySelector('[data-course-action="publish"]')).toBeTruthy();
    });

    const publishButton = dom.window.document.querySelector('[data-course-action="publish"]') as any;
    expect(publishButton).toBeTruthy();
    expect(publishButton.disabled).toBe(false);
    publishButton.click();
    await vi.waitFor(() => {
      expect(dom.window.document.getElementById("education-action-status")?.textContent)
        .toContain("还有未通过的草稿项");
      expect(publishButton.disabled).toBe(false);
    });

    const status = dom.window.document.getElementById("education-action-status");
    expect(status && status.textContent).toContain("还有未通过的草稿项");
    expect(status && status.textContent).not.toContain("build_not_ready");
    dom.window.close();
  });

  it("shows the degraded hint when no data directory is available", async () => {
    const dom = await builderDom();
    (dom.window as any).fetch = vi.fn(() => okJson({ ok: true, plugin: "education-core", stored: false, courses: [], meta: { count: 0 } }));

    await bootBuilder(dom);

    const body = dom.window.document.querySelector("main")?.textContent || "";
    expect(body).toContain("课程不会被保存");
    expect(body).toContain("还没有课程。");
    expectCleanChinese(body);
    dom.window.close();
  });
});
