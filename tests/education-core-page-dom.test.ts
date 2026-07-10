import { describe, expect, it, vi } from "vitest";
import { Hono } from "hono";
import fs from "node:fs";
import path from "node:path";
import { JSDOM } from "jsdom";
import registerEducationPage from "../plugins/education-core/routes/page.ts";

const PAGE_SCRIPT = fs.readFileSync(
  path.resolve("plugins", "education-core", "assets", "education-page.js"),
  "utf-8",
);
const CONTRACT_BROWSER_SCRIPT = fs.readFileSync(
  path.resolve("plugins", "education-core", "assets", "education-contract-browser.js"),
  "utf-8",
);

function responseMeta(count?: number) {
  return {
    pluginId: "education-core",
    schemaVersion: 1,
    ...(typeof count === "number" ? { count } : {}),
  };
}

function response(body: any) {
  return Promise.resolve({
    ok: true,
    status: 200,
    json: async () => body,
  });
}

function profileBody() {
  return {
    studentId: "self",
    profile: {
      current: {
        updatedAt: "2026-06-15T00:00:00.000Z",
        dimensions: [
          { key: "subjects", values: ["TypeScript"] },
          { key: "weaknesses", values: ["泛型约束不稳"] },
        ],
      },
    },
    meta: responseMeta(),
  };
}

function pathsBody() {
  return {
    studentId: "self",
    items: [{
      current: {
        courseGoal: "TypeScript 入门",
        status: "planned",
        steps: [
          { title: "练习泛型约束", topic: "泛型", status: "pending" },
        ],
      },
    }],
    meta: responseMeta(1),
  };
}

function assessmentsBody() {
  return {
    studentId: "self",
    items: [{
      current: {
        topic: "TypeScript 泛型",
        masteryUpdates: [{ topic: "泛型", mastery: 0.42 }],
        errorPatterns: ["把 T extends U 当成赋值关系"],
      },
    }],
    resourcePacks: [],
    meta: responseMeta(1),
  };
}

function resourcePacksBody() {
  return {
    studentId: "self",
    items: [{
      current: {
        title: "泛型约束微练习",
        status: "ready",
        delivery: { ready: true, stageFiles: [] },
      },
    }],
    meta: responseMeta(1),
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
    studentId: "self",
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
    meta: responseMeta(),
  };
}

function reflectionBody() {
  return {
    ok: true,
    studentId: "self",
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
    meta: responseMeta(),
  };
}

function traceBody() {
  return { ok: true, items: [] };
}

function courseListBody() {
  return { ok: true, plugin: "education-core", stored: true, courses: [], meta: { count: 0 } };
}

function startupResponse(url: string) {
  if (url.includes("/profile")) return response(profileBody());
  if (url.includes("/paths")) return response(pathsBody());
  if (url.includes("/assessments")) return response(assessmentsBody());
  if (url.includes("/resource-packs")) return response(resourcePacksBody());
  if (url.includes("/sidecar")) return response(sidecarBody());
  if (url.includes("/reflection")) return response(reflectionBody());
  if (url.includes("/memory")) return response(memoryBody());
  if (url.includes("/learnos/trace")) return response(traceBody());
  if (url.includes("/course-workspace/courses")) return response(courseListBody());
  throw new Error(`unexpected fetch ${url}`);
}

async function workbenchDom(search = "") {
  const app = new Hono();
  registerEducationPage(app, { pluginId: "education-core" });
  const res = await app.request(`http://plugin/page${search}`);
  expect(res.status).toBe(200);
  const html = await res.text();
  const dom = new JSDOM(html, {
    url: `http://localhost/api/plugins/education-core/page${search}`,
    runScripts: "dangerously",
    pretendToBeVisual: true,
  });
  expect(dom.window.document.querySelector('script[src*="/assets/education-page.js"]')).toBeTruthy();
  return dom;
}

async function bootWorkbench(dom: JSDOM) {
  expect("__LEARNOS_TEST_HOOKS__" in dom.window).toBe(false);
  const postMessage = vi.spyOn(dom.window, "postMessage").mockImplementation(() => {});
  dom.window.eval(CONTRACT_BROWSER_SCRIPT);
  expect((dom.window as any).LearnOSEducationContract).toBeTruthy();
  dom.window.eval(PAGE_SCRIPT);
  await vi.waitFor(() => {
    expect(postMessage).toHaveBeenCalledWith(
      expect.objectContaining({ type: "hana.ready" }),
      "*",
    );
  });
  return postMessage;
}

describe("education-core workbench DOM smoke", () => {
  it("boots the real page through main without test hooks or startup writes", async () => {
    const dom = await workbenchDom();
    try {
      const fetchMock = vi.fn((url: string, init?: any) => {
        if (init?.method === "POST") {
          throw new Error(`unexpected startup POST ${url}`);
        }
        return startupResponse(url);
      });
      (dom.window as any).fetch = fetchMock;

      await bootWorkbench(dom);

      const calls = fetchMock.mock.calls.map(([url, init]) => ({
        path: new URL(String(url), dom.window.location.origin).pathname,
        method: init?.method || "GET",
      }));
      expect(calls.filter((call) => call.method === "POST")).toEqual([]);
      expect(calls.some((call) => call.path.endsWith("/learnos/turn"))).toBe(false);
      expect(new Set(calls.map((call) => call.path))).toEqual(new Set([
        "/api/plugins/education-core/profile",
        "/api/plugins/education-core/paths",
        "/api/plugins/education-core/assessments",
        "/api/plugins/education-core/resource-packs",
        "/api/plugins/education-core/sidecar",
        "/api/plugins/education-core/reflection",
        "/api/plugins/education-core/memory",
        "/api/plugins/education-core/learnos/trace",
        "/api/plugins/education-core/course-workspace/courses",
      ]));
      expect(calls.filter((call) => call.path.endsWith("/course-workspace/courses"))).toHaveLength(2);
      expect(dom.window.document.querySelector(".education-reflection-bubble")?.textContent)
        .toContain("第三者视角");
      expect(dom.window.document.querySelector("#education-memory-section")?.textContent)
        .toContain("用户正在学习 TypeScript 泛型");
      const memoryText = dom.window.document.querySelector("#education-memory-section")?.textContent || "";
      expect(memoryText).toContain("学习画像投影");
      expect(memoryText).toContain("画像投影记忆");
      expect(memoryText).not.toContain("profile_projection");
      const mainText = dom.window.document.querySelector("main")?.textContent || "";
      expect(mainText).not.toContain("profile_projection");
      expect(mainText).not.toContain("/memory");
      expect(mainText).not.toContain("/reflection");
      expect(dom.window.document.querySelector("#learnos-course-builder-section")?.textContent)
        .toContain("还没有课程");
      expect(dom.window.document.querySelector("#education-panel-course-builder")?.getAttribute("data-learnos-bound"))
        .toBe("true");
    } finally {
      dom.window.close();
    }
  });

  it("renders the reflection mirror and posts accepted sidecar suggestions with the bound session path", async () => {
    const search = "?sessionPath=%2Fsessions%2Fdemo.jsonl";
    const dom = await workbenchDom(search);
    try {
      const posts: any[] = [];
      const fetchMock = vi.fn((url: string, init?: any) => {
        if (init?.method === "POST") {
          const post = { url, body: JSON.parse(init.body) };
          posts.push(post);
          if (url.includes("/session-sync")) return response({ ok: true, synced: true });
          if (url.includes("/sidecar/suggestion")) {
            return response(sidecarBody({
              activeStrategy: {
                status: "active",
                text: "教育侧车下一轮策略",
                teacher: "衡",
              },
            }));
          }
          throw new Error(`unexpected POST ${url}`);
        }
        return startupResponse(url);
      });
      (dom.window as any).fetch = fetchMock;
      (dom.window as any).navigator.clipboard = { writeText: vi.fn() };

      await bootWorkbench(dom);

      (dom.window.document.querySelector('[name="learningSignal"]') as HTMLTextAreaElement).value = "我在 TypeScript 泛型约束上卡住了";
      (dom.window.document.querySelector('[name="courseGoal"]') as HTMLInputElement).value = "TypeScript 入门";
      (dom.window.document.querySelector('[name="topic"]') as HTMLInputElement).value = "TypeScript 泛型";
      (dom.window.document.querySelector('[name="evidence"]') as HTMLInputElement).value = "把 T extends U 当成赋值关系";

      expect(dom.window.document.querySelector(".education-reflection-bubble")?.textContent)
        .toContain("第三者视角");
      expect(dom.window.document.querySelector(".education-ability-board")?.textContent)
        .toContain("概念理解");
      expect(dom.window.document.querySelector(".education-reflection-boundary")?.textContent)
        .toContain("不直接改写底层助手设定");
      expect(dom.window.document.querySelector("#education-memory-section")?.textContent)
        .toContain("用户正在学习 TypeScript 泛型");

      const accept = dom.window.document.querySelector('[data-education-suggestion="accept"]') as HTMLButtonElement;
      expect(accept.disabled).toBe(false);
      accept.click();
      await vi.waitFor(() => {
        expect(posts.some((post) => String(post.url).includes("/sidecar/suggestion"))).toBe(true);
        expect(dom.window.document.querySelector("#education-action-status")?.textContent)
          .toContain("已采纳");
        expect(accept.disabled).toBe(false);
      });

      expect(posts.find((post) => String(post.url).includes("/sidecar/suggestion"))).toMatchObject({
        url: expect.stringContaining("/sidecar/suggestion"),
        body: expect.objectContaining({
          action: "accept",
          sessionPath: "/sessions/demo.jsonl",
          resourceGateMode: "strict_review",
          thinkingIntensity: "deep",
        }),
      });
    } finally {
      dom.window.close();
    }
  });

  it("blocks empty workbench writes in the browser before posting", async () => {
    const dom = await workbenchDom();
    try {
      const posts: any[] = [];
      const fetchMock = vi.fn((url: string, init?: any) => {
        if (init?.method === "POST") {
          posts.push({ url, body: JSON.parse(init.body) });
          return response({ ok: true });
        }
        return startupResponse(url);
      });
      (dom.window as any).fetch = fetchMock;

      await bootWorkbench(dom);

      const action = dom.window.document.querySelector('[data-education-action="profile"]') as HTMLButtonElement;
      expect(action).toBeTruthy();
      action.click();
      await vi.waitFor(() => {
        expect(dom.window.document.querySelector("#education-action-status")?.textContent)
          .toContain("请先填写");
      });

      expect(posts).toHaveLength(0);
    } finally {
      dom.window.close();
    }
  });
});
