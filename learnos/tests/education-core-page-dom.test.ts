import { describe, expect, it, vi } from "vitest";
import fs from "node:fs";
import path from "node:path";
import { JSDOM } from "jsdom";

function response(body: any) {
  return Promise.resolve({
    ok: true,
    status: 200,
    json: async () => body,
  });
}

function profileBody() {
  return {
    profile: {
      current: {
        updatedAt: "2026-06-15T00:00:00.000Z",
        dimensions: [
          { key: "subjects", values: ["TypeScript"] },
          { key: "weaknesses", values: ["泛型约束不稳"] },
        ],
      },
    },
  };
}

function pathsBody() {
  return {
    items: [{
      current: {
        courseGoal: "TypeScript 入门",
        status: "planned",
        steps: [
          { title: "练习泛型约束", topic: "泛型", status: "pending" },
        ],
      },
    }],
  };
}

function assessmentsBody() {
  return {
    items: [{
      current: {
        topic: "TypeScript 泛型",
        masteryUpdates: [{ topic: "泛型", mastery: 0.42 }],
        errorPatterns: ["把 T extends U 当成赋值关系"],
      },
    }],
  };
}

function resourcePacksBody() {
  return {
    items: [{
      current: {
        title: "泛型约束微练习",
        status: "ready",
        delivery: { ready: true, stageFiles: [] },
      },
    }],
  };
}

function memoryBody() {
  return {
    ok: true,
    studentId: "self",
    policy: "profile_projection",
    items: [
      { id: "mem-1", kind: "profile_projection", text: "用户正在学习 TypeScript 泛型。", updatedAt: "2026-06-15T08:00:00.000Z" },
    ],
  };
}

function sidecarBody(overrides: Record<string, any> = {}) {
  return {
    state: {
      thinkingIntensity: "deep",
      resourceGateMode: "strict_review",
      memoryPolicy: "profile_projection",
      suggestedTeacher: "衡",
      lastTriggerSource: "qa",
      lastTriggerReasons: ["显式测试教育联动。"],
      activeStrategy: null,
      events: [{
        type: "threshold_checked",
        triggerSource: "qa",
        summary: "严格审查通过前只展示旁路建议。",
        reasons: ["存在明确学习主题和薄弱信号。"],
        threshold: { level: "observe", passed: false, testMode: false },
      }],
      ...overrides,
    },
  };
}

function reflectionBody() {
  return {
    reflection: {
      bubble: {
        stance: "third_person",
        text: "从第三者视角看，你现在需要先确认泛型约束这个薄弱点是否持续出现。",
      },
      abilities: [
        { key: "understanding", label: "概念理解", level: 54, status: "emerging", hint: "看你能否复述概念。", evidence: ["TypeScript"] },
        { key: "stability", label: "长期稳定性", level: 46, status: "emerging", hint: "看轨迹是否稳定。", evidence: ["事件记录：1"] },
      ],
      reasonChain: [
        { label: "当前主题", value: "TypeScript 泛型" },
        { label: "资源机关", value: "严格审查：只有明确学习意图和薄弱证据同时出现时才建议资源。" },
        { label: "对话介入", value: "没有待用的一次性对话策略。" },
      ],
      boundary: {
        text: "学习反思镜只读取教育画像，不直接改写底层助手设定。",
        memoryText: "写入教育画像投影。",
        resourceText: "严格审查。",
        nextTurnAffects: "none",
      },
    },
  };
}

describe("education-core workbench DOM smoke", () => {
  it("renders the reflection mirror and posts accepted sidecar suggestions with the bound session path", async () => {
    const html = `
      <main>
        <section class="education-controls">
          <h2 id="education-controls-title">让建议保持可审查</h2>
          <select id="education-thinking-intensity"><option value="deep" selected>深入</option></select>
          <select id="education-resource-gate-mode"><option value="strict_review" selected>严格审查</option></select>
          <select id="education-memory-policy"><option value="profile_projection" selected>画像</option></select>
          <select id="education-suggested-teacher"><option value="衡" selected>衡</option></select>
          <button id="education-save-controls"></button>
        </section>
        <article id="education-suggestion-card" data-state="ready">
          <h2 id="education-suggestion-title"></h2>
          <p id="education-suggestion-reason"></p>
          <div id="education-suggestion-action"></div>
          <div id="education-suggestion-audit"></div>
          <button data-education-suggestion="accept"></button>
          <button data-education-suggestion="dismiss"></button>
        </article>
        <form id="education-action-form">
          <textarea name="learningSignal">我在 TypeScript 泛型约束上卡住了</textarea>
          <input name="courseGoal" value="TypeScript 入门">
          <input name="topic" value="TypeScript 泛型">
          <input name="evidence" value="把 T extends U 当成赋值关系">
          <input name="resourceTitle" value="泛型约束微练习">
          <input type="checkbox" name="requestedArtifacts" value="exercise_set" checked>
        </form>
        <button data-education-action="bootstrap"></button>
        <div id="education-profile-section"></div>
        <div id="education-paths-section"></div>
        <div id="education-assessments-section"></div>
        <div id="education-resource-packs-section"></div>
        <div id="education-events-section"></div>
        <div id="education-reflection-section"></div>
        <div id="education-teachers-section"></div>
        <div id="education-memory-section"></div>
        <div id="education-action-status"></div>
        <div id="education-status-line"></div>
        <div id="education-question-now"></div>
        <div id="education-question-weak"></div>
        <div id="education-question-next"></div>
        <div id="education-question-coach"></div>
        <div id="education-stat-profile"></div>
        <div id="education-stat-paths"></div>
        <div id="education-stat-assessments"></div>
        <div id="education-stat-packs"></div>
        <div id="education-summary-updated"></div>
        <div id="education-pack-state"></div>
        <button id="education-open-teacher-folder"></button>
      </main>
    `;
    const dom = new JSDOM(html, {
      url: "http://localhost/api/plugins/education-core/page?sessionPath=%2Fsessions%2Fdemo.jsonl",
      runScripts: "dangerously",
      pretendToBeVisual: true,
    });
    const posts: any[] = [];
    const fetchMock = vi.fn((url: string, init?: any) => {
      if (init?.method === "POST") {
        posts.push({ url, body: JSON.parse(init.body) });
        return response(sidecarBody({
          activeStrategy: {
            status: "active",
            text: "教育侧车下一轮策略",
            teacher: "衡",
          },
        }));
      }
      if (url.includes("/profile")) return response(profileBody());
      if (url.includes("/paths")) return response(pathsBody());
      if (url.includes("/assessments")) return response(assessmentsBody());
      if (url.includes("/resource-packs")) return response(resourcePacksBody());
      if (url.includes("/sidecar")) return response(sidecarBody());
      if (url.includes("/reflection")) return response(reflectionBody());
      if (url.includes("/memory")) return response(memoryBody());
      if (url.includes("/teacher-templates")) return response({ root: "templates", templates: [] });
      throw new Error(`unexpected fetch ${url}`);
    });
    (dom.window as any).fetch = fetchMock;
    (dom.window as any).navigator.clipboard = { writeText: vi.fn() };
    const script = fs.readFileSync(path.resolve("plugins", "education-core", "assets", "education-page.js"), "utf-8");

    dom.window.eval(script);
    await new Promise((resolve) => setTimeout(resolve, 0));
    await new Promise((resolve) => setTimeout(resolve, 0));

    expect(dom.window.document.querySelector(".education-reflection-bubble")?.textContent)
      .toContain("第三者视角");
    expect(dom.window.document.querySelector(".education-ability-board")?.textContent)
      .toContain("概念理解");
    expect(dom.window.document.querySelector(".education-reflection-boundary")?.textContent)
      .toContain("不直接改写底层助手设定");
    expect(dom.window.document.querySelector("#education-memory-section")?.textContent)
      .toContain("用户正在学习 TypeScript 泛型");

    const accept = dom.window.document.querySelector('[data-education-suggestion="accept"]') as HTMLButtonElement;
    accept.click();
    await new Promise((resolve) => setTimeout(resolve, 0));
    await new Promise((resolve) => setTimeout(resolve, 0));

    expect(posts.at(-1)).toMatchObject({
      url: expect.stringContaining("/sidecar/suggestion"),
      body: expect.objectContaining({
        action: "accept",
        sessionPath: "/sessions/demo.jsonl",
        resourceGateMode: "strict_review",
        thinkingIntensity: "deep",
      }),
    });
  });

  it("blocks empty workbench writes in the browser before posting", async () => {
    const html = `
      <main>
        <section class="education-controls">
          <h2 id="education-controls-title">让建议保持可审查</h2>
          <select id="education-thinking-intensity"><option value="normal" selected>正常</option></select>
          <select id="education-resource-gate-mode"><option value="manual" selected>手动</option></select>
          <select id="education-memory-policy"><option value="profile_projection" selected>画像</option></select>
          <select id="education-suggested-teacher"><option value="衡" selected>衡</option></select>
          <button id="education-save-controls"></button>
        </section>
        <article id="education-suggestion-card" data-state="ready">
          <h2 id="education-suggestion-title"></h2>
          <p id="education-suggestion-reason"></p>
          <div id="education-suggestion-action"></div>
          <div id="education-suggestion-audit"></div>
          <button data-education-suggestion="accept"></button>
          <button data-education-suggestion="dismiss"></button>
        </article>
        <form id="education-action-form">
          <textarea name="learningSignal"></textarea>
          <input name="courseGoal" value="">
          <input name="topic" value="">
          <input name="evidence" value="">
          <input name="resourceTitle" value="">
        </form>
        <button data-education-action="bootstrap"></button>
        <div id="education-profile-section"></div>
        <div id="education-paths-section"></div>
        <div id="education-assessments-section"></div>
        <div id="education-resource-packs-section"></div>
        <div id="education-events-section"></div>
        <div id="education-reflection-section"></div>
        <div id="education-teachers-section"></div>
        <div id="education-memory-section"></div>
        <div id="education-action-status"></div>
        <div id="education-status-line"></div>
        <div id="education-question-now"></div>
        <div id="education-question-weak"></div>
        <div id="education-question-next"></div>
        <div id="education-question-coach"></div>
        <div id="education-stat-profile"></div>
        <div id="education-stat-paths"></div>
        <div id="education-stat-assessments"></div>
        <div id="education-stat-packs"></div>
        <div id="education-summary-updated"></div>
        <div id="education-pack-state"></div>
        <button id="education-open-teacher-folder"></button>
      </main>
    `;
    const dom = new JSDOM(html, {
      url: "http://localhost/api/plugins/education-core/page",
      runScripts: "dangerously",
      pretendToBeVisual: true,
    });
    const posts: any[] = [];
    const fetchMock = vi.fn((url: string, init?: any) => {
      if (init?.method === "POST") {
        posts.push({ url, body: JSON.parse(init.body) });
        return response({ ok: true });
      }
      if (url.includes("/profile")) return response({ profile: { current: { dimensions: [] } } });
      if (url.includes("/paths")) return response({ items: [] });
      if (url.includes("/assessments")) return response({ items: [] });
      if (url.includes("/resource-packs")) return response({ items: [] });
      if (url.includes("/sidecar")) return response(sidecarBody());
      if (url.includes("/reflection")) return response({});
      if (url.includes("/memory")) return response({ ok: true, items: [] });
      if (url.includes("/teacher-templates")) return response({ root: "templates", templates: [] });
      throw new Error(`unexpected fetch ${url}`);
    });
    (dom.window as any).fetch = fetchMock;
    const script = fs.readFileSync(path.resolve("plugins", "education-core", "assets", "education-page.js"), "utf-8");

    dom.window.eval(script);
    await new Promise((resolve) => setTimeout(resolve, 0));
    await new Promise((resolve) => setTimeout(resolve, 0));

    const action = dom.window.document.querySelector('[data-education-action="bootstrap"]') as HTMLButtonElement;
    action.click();
    await new Promise((resolve) => setTimeout(resolve, 0));

    const actionPosts = posts.filter((post) => !String(post.url).includes("/learnos/turn"));
    expect(actionPosts).toHaveLength(0);
    expect(dom.window.document.querySelector("#education-action-status")?.textContent)
      .toContain("请先填写");
  });
});
