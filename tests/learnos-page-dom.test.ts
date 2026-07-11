import { describe, expect, it, vi } from "vitest";
import { Hono } from "hono";
import fs from "node:fs";
import path from "node:path";
import { JSDOM } from "jsdom";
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
    evalEducationPage(dom, script);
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

    const meta = { pluginId: "education-core", schemaVersion: 1 };
    (dom.window as any).fetch = vi.fn((url: string) => {
      if (url.includes("/profile")) return okJson({ studentId: "self", profile: { current: { dimensions: [] } }, meta });
      if (url.includes("/paths")) return okJson({ studentId: "self", items: [], meta });
      if (url.includes("/assessments")) return okJson({ studentId: "self", items: [], resourcePacks: [], meta });
      if (url.includes("/resource-packs")) return okJson({ studentId: "self", items: [], meta });
      if (url.includes("/sidecar")) return okJson({ studentId: "self", state: { events: [] }, meta });
      if (url.includes("/reflection")) {
        return okJson({
          ok: true,
          studentId: "self",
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
          meta,
        });
      }
      if (url.includes("/memory")) {
        return okJson({ ok: true, items: [{ kind: "profile_projection", text: "TypeScript 泛型约束" }] });
      }
      return okJson({ ok: true });
    });

    const script = fs.readFileSync(path.resolve("plugins", "education-core", "assets", "education-page.js"), "utf-8");
    evalEducationPage(dom, script);
    await new Promise((resolve) => setTimeout(resolve, 0));
    await new Promise((resolve) => setTimeout(resolve, 0));

    const body = dom.window.document.body.textContent || "";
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
    evalEducationPage(dom, script);
    dom.window.dispatchEvent(new dom.window.CustomEvent("learnos:test-course-workspace"));

    const text = dom.window.document.body.textContent || "";
    expect(text).toContain("课程工作台");
    expect(text).toContain("笔记");
    expect(text).toContain("来源引用");
    expect(text).not.toContain("jian.md");
    expectCleanChinese(text);
  });
});

describe("LearnOS teaching trace panel", () => {
  it("exposes the teaching trace tab and replay control in the page shell", async () => {
    const app = new Hono();
    registerEducationPage(app, { pluginId: "education-core" });

    const res = await app.request("http://plugin/page");
    const html = await res.text();

    expect(res.status).toBe(200);
    expect(html).toContain("教学轨迹");
    expect(html).toContain("education-panel-trace");
    expect(html).toContain("learnos-teaching-trace-section");
    expect(html).toContain("learnos-replay-trace");
    expect(html).toContain("重放检查");
    expectCleanChinese(html);
  });

  it("renders trace entries with reason chains and replay drift highlights", async () => {
    const html = `
      <main>
        <button id="learnos-replay-trace"></button>
        <div id="learnos-replay-summary"></div>
        <div id="learnos-teaching-trace-section"></div>
        <div id="education-action-status"></div>
      </main>
    `;
    const dom = new JSDOM(html, {
      url: "http://localhost/api/plugins/education-core/page",
      runScripts: "dangerously",
      pretendToBeVisual: true,
    });

    (dom.window as any).fetch = vi.fn((url: string, init?: any) => {
      if (url.includes("/learnos/replay")) {
        return okJson({
          ok: true,
          studentId: "self",
          summary: {
            total: 2,
            drifted: 1,
            driftRate: 0.5,
            gateDistribution: { repeated_confusion: 1, insufficient_signal: 1 },
          },
          rounds: [
            { traceId: "ltr-1", route: "turn", diff: { changed: false, fields: [] } },
            {
              traceId: "ltr-2",
              route: "turn",
              diff: { changed: true, fields: [{ field: "offer.reasonCode", recorded: "insufficient_signal", replayed: "repeated_confusion" }] },
            },
          ],
        });
      }
      if (url.includes("/learnos/trace")) {
        return okJson({
          ok: true,
          studentId: "self",
          total: 2,
          entries: [
            {
              traceId: "ltr-1",
              createdAt: "2026-07-07T10:00:00.000Z",
              route: "turn",
              primarySpecId: "resource_offer",
              reasonChain: ["offer.reasonCode=repeated_confusion"],
              decisionSnapshot: {
                stateEvent: { level: "suggest", summary: "学生在同一知识点上连续卡住，可以给出克制资源选择。" },
              },
            },
            {
              traceId: "ltr-2",
              createdAt: "2026-07-07T10:05:00.000Z",
              route: "turn",
              primarySpecId: "turn_observation",
              reasonChain: ["本轮只做旁路教学观察，不打断学习过程。"],
              decisionSnapshot: {
                stateEvent: { level: "observe", summary: "学生给出了新的学习信号，先观察是否会持续出现。" },
              },
            },
          ],
        });
      }
      return okJson({ ok: true });
    });

    const script = fs.readFileSync(path.resolve("plugins", "education-core", "assets", "education-page.js"), "utf-8");
    (dom.window as any).__LEARNOS_TEST_HOOKS__ = true;
    evalEducationPage(dom, script);
    dom.window.dispatchEvent(new dom.window.CustomEvent("learnos:test-teaching-trace"));
    await new Promise((resolve) => setTimeout(resolve, 0));
    await new Promise((resolve) => setTimeout(resolve, 0));

    const body = dom.window.document.body.textContent || "";
    expect(body).toContain("教学观察");
    expect(body).toContain("资源建议");
    expect(body).toContain("查看决策依据");
    expect(body).toContain("触发原因：反复困惑");
    expectCleanChinese(body);

    const replayButton = dom.window.document.getElementById("learnos-replay-trace") as any;
    replayButton.click();
    await new Promise((resolve) => setTimeout(resolve, 0));
    await new Promise((resolve) => setTimeout(resolve, 0));

    const afterReplay = dom.window.document.body.textContent || "";
    expect(afterReplay).toContain("检查轮次");
    expect(afterReplay).toContain("与当前策略不同");
    expect(afterReplay).toContain("触发原因");
    expect(afterReplay).toContain("信号不足");
    expect(afterReplay).toContain("反复困惑");
    expect(afterReplay).not.toContain("offer.reasonCode");
    expect(afterReplay).not.toContain("repeated_confusion");
    const drifted = dom.window.document.querySelectorAll('[data-trace-drifted="true"]');
    expect(drifted.length).toBe(1);
    expectCleanChinese(afterReplay);
  });

  it("surfaces skipped replay rounds and escapes malicious trace content", async () => {
    const html = `
      <main>
        <button id="learnos-replay-trace"></button>
        <div id="learnos-replay-summary"></div>
        <div id="learnos-teaching-trace-section"></div>
        <div id="education-action-status"></div>
      </main>
    `;
    const dom = new JSDOM(html, {
      url: "http://localhost/api/plugins/education-core/page",
      runScripts: "dangerously",
      pretendToBeVisual: true,
    });

    (dom.window as any).fetch = vi.fn((url: string) => {
      if (url.includes("/learnos/replay")) {
        return okJson({
          ok: true,
          studentId: "self",
          summary: { total: 2, drifted: 0, driftRate: 0, gateDistribution: {} },
          rounds: [
            { traceId: "ltr-old", route: "turn", skipped: true, reason: "unsupported_schema" },
            { traceId: "ltr-new", route: "turn", diff: { changed: false, fields: [] } },
          ],
        });
      }
      if (url.includes("/learnos/trace")) {
        return okJson({
          ok: true,
          studentId: "self",
          total: 1,
          entries: [
            {
              traceId: "ltr-new",
              createdAt: "2026-07-07T10:00:00.000Z",
              route: "turn",
              primarySpecId: "turn_observation",
              reasonChain: ['<img src=x onerror="window.__xss=1">'],
              decisionSnapshot: {
                stateEvent: { level: "observe", summary: "<script>window.__xss=2</script>观察摘要" },
              },
            },
          ],
        });
      }
      return okJson({ ok: true });
    });

    const script = fs.readFileSync(path.resolve("plugins", "education-core", "assets", "education-page.js"), "utf-8");
    (dom.window as any).__LEARNOS_TEST_HOOKS__ = true;
    evalEducationPage(dom, script);
    dom.window.dispatchEvent(new dom.window.CustomEvent("learnos:test-teaching-trace"));
    await new Promise((resolve) => setTimeout(resolve, 0));
    await new Promise((resolve) => setTimeout(resolve, 0));

    const replayButton = dom.window.document.getElementById("learnos-replay-trace") as any;
    replayButton.click();
    await new Promise((resolve) => setTimeout(resolve, 0));
    await new Promise((resolve) => setTimeout(resolve, 0));

    const body = dom.window.document.body.textContent || "";
    expect(body).toContain("1 轮记录格式过旧，未参与检查");
    expect(body).toContain("与录制时一致");
    expect((dom.window as any).__xss).toBeUndefined();
    expect(dom.window.document.querySelector("#learnos-teaching-trace-section img")).toBeNull();
    expect(dom.window.document.querySelector("#learnos-teaching-trace-section script")).toBeNull();
    expect(body).toContain("观察摘要");
  });

  it("renders misconception probe and handoff edges with Chinese labels only", async () => {
    const html = `
      <main>
        <button id="learnos-replay-trace"></button>
        <div id="learnos-replay-summary"></div>
        <div id="learnos-teaching-trace-section"></div>
        <div id="education-action-status"></div>
      </main>
    `;
    const dom = new JSDOM(html, {
      url: "http://localhost/api/plugins/education-core/page",
      runScripts: "dangerously",
      pretendToBeVisual: true,
    });

    (dom.window as any).fetch = vi.fn((url: string) => {
      if (url.includes("/learnos/trace")) {
        return okJson({
          ok: true,
          studentId: "self",
          total: 1,
          entries: [
            {
              traceId: "ltr-probe",
              createdAt: "2026-07-07T11:00:00.000Z",
              route: "turn",
              primarySpecId: "turn_observation",
              involvedSpecIds: ["turn_observation", "misconception_probe"],
              reasonChain: ["offer.reasonCode=insufficient_signal"],
              handoff: [
                { from: "assessment", to: "misconception_probe", reason: "练习失败进入错因探测" },
                { from: "profile_candidate", to: "profile", reason: "证据充分，画像候选升级" },
              ],
              decisionSnapshot: {
                stateEvent: { level: "observe", summary: "练习失败，先探测错误原因。" },
                probe: {
                  specId: "misconception_probe",
                  prompt: "请回看刚才的解题过程，指出你认为哪一步开始偏离；只描述判断依据，不需要马上修正。",
                  confidence: 0.66,
                },
              },
            },
          ],
        });
      }
      return okJson({ ok: true });
    });

    const script = fs.readFileSync(path.resolve("plugins", "education-core", "assets", "education-page.js"), "utf-8");
    (dom.window as any).__LEARNOS_TEST_HOOKS__ = true;
    evalEducationPage(dom, script);
    dom.window.dispatchEvent(new dom.window.CustomEvent("learnos:test-teaching-trace"));
    await new Promise((resolve) => setTimeout(resolve, 0));
    await new Promise((resolve) => setTimeout(resolve, 0));

    const section = dom.window.document.getElementById("learnos-teaching-trace-section")!;
    const body = section.textContent || "";
    expect(body).toContain("错因探测");
    expect(body).toContain("请回看刚才的解题过程");
    expect(body).toContain("学习评估 → 错因探测（练习失败进入错因探测）");
    expect(body).toContain("画像候选 → 学习画像（证据充分，画像候选升级）");
    expect(body).not.toContain("misconception_probe");
    expect(body).not.toContain("profile_candidate");
    expect(section.querySelectorAll('[data-trace-handoff="true"]').length).toBe(2);
    expect(section.querySelectorAll('[data-trace-probe="true"]').length).toBe(1);
    expectCleanChinese(body);
  });
});
