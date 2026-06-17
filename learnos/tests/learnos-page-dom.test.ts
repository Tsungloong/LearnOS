import { describe, expect, it, vi } from "vitest";
import { Hono } from "hono";
import fs from "node:fs";
import path from "node:path";
import { JSDOM } from "jsdom";
import registerEducationPage from "../plugins/education-core/routes/page.ts";

const MOJIBAKE_PATTERN =
  /[�]|涓|鍏|瀛|鏃|绗|璧|寤|鐢|鏂|鍙|浜|鏌|鏁|妯|鍒|鏇|姝|褰|璇|鍗|浣|鎶|欏|缁|閿|屾|鈧|銆|鐎|閺/;

function okJson(body: any) {
  return Promise.resolve({ ok: true, status: 200, json: async () => body });
}

function expectCleanChinese(text: string) {
  expect(text).not.toMatch(MOJIBAKE_PATTERN);
}

describe("LearnOS page shell", () => {
  it("renders LearnOS as the visible product and keeps attribution out of the workbench", async () => {
    const app = new Hono();
    registerEducationPage(app, { pluginId: "education-core" });

    const res = await app.request("http://plugin/page");
    const html = await res.text();

    expect(res.status).toBe(200);
    expect(html).toContain("<title>LearnOS</title>");
    expect(html).toContain("个性化学习闭环");
    expect(html).toContain("对话旁建议");
    expect(html).toContain("教学观察");
    expect(html).toContain("资源建议");
    expect(html).toContain("审查抽屉");
    expect(html).toContain("我的学习画像");
    expect(html).toContain("笔记");
    expect(html).toContain("learnos-review-drawer");
    expect(html).not.toContain("learnos-about-title");
    expect(html).not.toContain("Apache 2.0");
    expect(html).not.toContain("HanaAgent");
    expect(html).not.toContain("Hanako");
    expect(html).not.toContain("OpenHanako");
    expect(html).not.toContain("GitHub");
    expect(html).not.toContain("github.com/liliMozi/openhanako");
    expect(html).not.toContain("jian.md");
    expect(html).not.toContain("data-education-action=\"bootstrap\"");
    expect(html).not.toContain("data-education-action=\"resource-pack\"");
    expectCleanChinese(html);
  });
});

describe("LearnOS frontend projection", () => {
  it("renders observation, resource offer choices, and review drawer without upstream brand text", async () => {
    const html = `
      <main>
        <section id="learnos-turn-observation"></section>
        <section id="learnos-resource-offer"></section>
        <section id="learnos-collaboration-summary"></section>
        <aside id="learnos-review-drawer"></aside>
      </main>
    `;
    const dom = new JSDOM(html, {
      url: "http://localhost/api/plugins/education-core/page?sessionPath=%2Fsessions%2Fdemo.jsonl",
      runScripts: "dangerously",
      pretendToBeVisual: true,
    });

    (dom.window as any).fetch = vi.fn((url: string) => {
      if (url.includes("/learnos/turn")) {
        return okJson({
          ok: true,
          result: {
            projection: {
              bubble: { text: "学生正在围绕 Transformer QKV 形成新的理解缺口。" },
              resourceOffer: {
                visible: true,
                title: "可以换一种学习动作",
                summary: "学生在同一知识点上连续卡住，可以给出克制的资源选择。",
                choices: [
                  { id: "short_explanation", label: "看短讲解", description: "用一段短讲解补齐当前概念。" },
                  { id: "micro_practice", label: "做微练习", description: "用 2-3 道小题检查是否真正理解。" },
                ],
              },
              collaboration: { text: "拆题智能体定位前置概念，对抗审查智能体检查难度。" },
            },
          },
        });
      }
      if (url.includes("/learnos/review")) {
        return okJson({
          ok: true,
          review: {
            status: "partial",
            title: "Transformer QKV 微练习",
            reasons: ["资源通过课程来源检查。"],
          },
        });
      }
      return okJson({ ok: true });
    });

    const script = fs.readFileSync(path.resolve("plugins", "education-core", "assets", "education-page.js"), "utf-8");
    (dom.window as any).__LEARNOS_TEST_HOOKS__ = true;
    dom.window.eval(script);
    dom.window.dispatchEvent(new dom.window.CustomEvent("learnos:test-render"));
    await new Promise((resolve) => setTimeout(resolve, 0));

    const body = dom.window.document.body.textContent || "";
    expect(body).toContain("Transformer QKV");
    expect(body).toContain("看短讲解");
    expect(body).toContain("做微练习");
    expect(body).toContain("拆题智能体");
    expect(body).not.toContain("HanaAgent");
    expect(body).not.toContain("Hanako");
    expect(body).not.toContain("github.com/liliMozi/openhanako");
    expectCleanChinese(body);
  });

  it("keeps runtime-rendered workbench panels free of upstream brand wording", async () => {
    const html = `
      <main>
        <article id="education-suggestion-card" data-state="ready">
          <h2 id="education-suggestion-title"></h2>
          <p id="education-suggestion-reason"></p>
          <div id="education-suggestion-action"></div>
          <div id="education-suggestion-audit"></div>
        </article>
        <div id="education-profile-section"></div>
        <div id="education-paths-section"></div>
        <div id="education-assessments-section"></div>
        <div id="education-resource-packs-section"></div>
        <div id="education-events-section"></div>
        <div id="education-reflection-section"></div>
        <div id="education-teachers-section"></div>
        <div id="education-memory-section"></div>
        <div id="education-status-line"></div>
        <div id="education-action-status"></div>
      </main>
    `;
    const dom = new JSDOM(html, {
      url: "http://localhost/api/plugins/education-core/page",
      runScripts: "dangerously",
      pretendToBeVisual: true,
    });

    (dom.window as any).fetch = vi.fn((url: string) => {
      if (url.includes("/profile")) return okJson({ profile: { current: { dimensions: [] } } });
      if (url.includes("/paths")) return okJson({ items: [] });
      if (url.includes("/assessments")) return okJson({ items: [] });
      if (url.includes("/resource-packs")) return okJson({ items: [] });
      if (url.includes("/sidecar")) return okJson({ state: { events: [] } });
      if (url.includes("/reflection")) {
        return okJson({
          reflection: {
            bubble: { text: "LearnOS 正在观察当前学习信号。" },
            abilities: [],
            reasonChain: [],
            boundary: {
              text: "不直接改写底层助手设定。",
              memoryText: "画像投影。",
              resourceText: "严格审查。",
              nextTurnAffects: "none",
            },
          },
        });
      }
      if (url.includes("/memory")) {
        return okJson({ ok: true, items: [{ kind: "profile_projection", text: "TypeScript 泛型约束" }] });
      }
      if (url.includes("/teacher-templates")) return okJson({ root: "templates", templates: [] });
      return okJson({ ok: true });
    });

    const script = fs.readFileSync(path.resolve("plugins", "education-core", "assets", "education-page.js"), "utf-8");
    dom.window.eval(script);
    await new Promise((resolve) => setTimeout(resolve, 0));
    await new Promise((resolve) => setTimeout(resolve, 0));

    const body = dom.window.document.body.textContent || "";
    expect((dom.window as any).fetch).toHaveBeenCalledWith(
      expect.stringContaining("/learnos/turn"),
      expect.objectContaining({ method: "POST" }),
    );
    expect(body).toContain("LearnOS");
    expect(body).toContain("TypeScript 泛型约束");
    expect(body).not.toContain("Hana");
    expect(body).not.toContain("HanaAgent");
    expect(body).not.toContain("Hanako");
    expect(body).not.toContain("OpenHanako");
    expect(body).not.toContain("github.com/liliMozi/openhanako");
    expectCleanChinese(body);
  });
});

describe("LearnOS course workspace wording", () => {
  it("uses 笔记 in the frontend while keeping backend jian hidden", () => {
    const html = `
      <main>
        <section id="learnos-course-workspace"></section>
      </main>
    `;
    const dom = new JSDOM(html, { runScripts: "dangerously" });
    const script = fs.readFileSync(path.resolve("plugins", "education-core", "assets", "education-page.js"), "utf-8");
    (dom.window as any).__LEARNOS_TEST_HOOKS__ = true;
    dom.window.eval(script);
    dom.window.dispatchEvent(new dom.window.CustomEvent("learnos:test-course-workspace"));

    const text = dom.window.document.body.textContent || "";
    expect(text).toContain("课程工作台");
    expect(text).toContain("笔记");
    expect(text).toContain("来源引用");
    expect(text).not.toContain("jian.md");
    expectCleanChinese(text);
  });
});
