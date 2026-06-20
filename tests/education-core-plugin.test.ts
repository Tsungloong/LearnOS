import { describe, expect, it } from "vitest";
import fs from "fs";
import os from "os";
import path from "path";
import { PluginManager } from "../core/plugin-manager.ts";
import {
  EDUCATION_ASSESSMENT_DONE,
  EDUCATION_PROFILE_UPDATED,
  EDUCATION_RESOURCE_PACK_READY,
} from "../plugins/education-core/lib/event-topics.ts";
import { SESSION_NEXT_TURN_CONTEXT_CONSUMED } from "../shared/session-turn-context-events.ts";
import {
  appendEducationSidecarEvent,
  readEducationSidecarState,
} from "../plugins/education-core/lib/sidecar-store.ts";

async function makeBus() {
  const { EventBus } = await import("../hub/event-bus.ts");
  return new EventBus();
}

describe("education-core builtin plugin", () => {
  it("keeps sidecar event evidence compact instead of storing long raw conversation text", () => {
    const dataDir = fs.mkdtempSync(path.join(os.tmpdir(), "hana-education-sidecar-"));
    const longText = "用户长对话 ".repeat(80);
    try {
      appendEducationSidecarEvent({ dataDir }, "self", {
        type: "threshold_checked",
        triggerSource: "test",
        summary: longText,
        reasons: [longText],
        threshold: {
          level: "observe",
          passed: false,
          testMode: false,
        },
      });
      const state = readEducationSidecarState({ dataDir }, "self");
      expect(state.events[0].summary.length).toBeLessThanOrEqual(180);
      expect(state.events[0].reasons[0].length).toBeLessThanOrEqual(180);
      expect(JSON.stringify(state)).not.toContain(longText);
    } finally {
      fs.rmSync(dataDir, { recursive: true, force: true });
    }
  });

  it("keeps EducationDataAccess imports type-only in runtime-loaded modules", () => {
    for (const relPath of [
      path.join("plugins", "education-core", "lib", "path-planner.ts"),
      path.join("plugins", "education-core", "lib", "assessment-engine.ts"),
    ]) {
      const source = fs.readFileSync(path.resolve(relPath), "utf-8");
      expect(source).not.toMatch(/import\s+\{\s*EducationDataAccess\s*\}\s+from\s+["']\.\/education-data-access\.ts["']/);
      expect(source).toMatch(/import\s+type\s+\{\s*EducationDataAccess\s*\}\s+from\s+["']\.\/education-data-access\.ts["']/);
    }
  });

  it("loads as a full-access builtin plugin with stable tools and a health route", async () => {
    const dataDir = fs.mkdtempSync(path.join(os.tmpdir(), "hana-education-core-data-"));
    const bus = await makeBus();
    const pm = new PluginManager({
      pluginsDirs: [path.resolve("plugins")],
      dataDir,
      bus,
      runtimeContext: {
        serverId: "server_education_test",
        serverNodeId: "node_education_test",
        userId: "user_education_test",
        studioId: "studio_education_test",
        connectionKind: "local",
        credentialKind: "loopback_token",
      },
    } as any);

    try {
      pm.scan();
      await pm.loadAll();
      bus.handle("agent:memory-write", async () => ({ ok: true, factsAdded: 1, pinsAdded: 1 }));
      const nextTurnContextRequests: any[] = [];
      bus.handle("session:set-next-turn-context", async (payload) => {
        nextTurnContextRequests.push(payload);
        return { ok: true, registered: true, sessionPath: payload.sessionPath };
      });

      const entry = pm.getPlugin("education-core");
      expect(entry).toMatchObject({
        id: "education-core",
        source: "builtin",
        trust: "full-access",
        accessLevel: "full-access",
        status: "loaded",
        error: null,
        capabilities: ["session", "agent", "model.sample", "usage.read", "bridge.send"],
      });
      expect(entry.contributions).toEqual(expect.arrayContaining(["tools", "routes", "lifecycle"]));

      const pages = pm.getPages();
      expect(pages).toEqual(expect.arrayContaining([
        expect.objectContaining({
          pluginId: "education-core",
          route: "/page",
        }),
      ]));

      const toolNames = pm.getAllTools().map((tool) => tool.name);
      expect(toolNames).toEqual(expect.arrayContaining([
        "education-core_analyze-student-profile",
        "education-core_plan-learning-path",
        "education-core_assess-learning",
        "education-core_orchestrate-learning-pack",
      ]));

      const educationTools = pm.getAllTools().filter((tool) => tool.name.startsWith("education-core_"));
      const analysisTool = educationTools.find((tool) => tool.name === "education-core_analyze-student-profile");
      if (!analysisTool) throw new Error("education-core_analyze-student-profile was not registered");
      expect(analysisTool.parameters).toMatchObject({
        type: "object",
        properties: {
          studentId: { type: "string" },
          conversationText: { type: "string" },
          summary: { type: "string" },
          assessmentResult: { type: "object" },
        },
        required: [],
      });
      await expect(
        analysisTool.execute("call-1", { studentId: "stu-001" }, {
          sessionPath: "/sessions/demo.jsonl",
          agentId: "hana",
        }),
      ).resolves.toMatchObject({
        content: [expect.objectContaining({ type: "text" })],
        details: {
          education: {
            status: "profile_analyzed",
          },
        },
      });

      const pathTool = educationTools.find((tool) => tool.name === "education-core_plan-learning-path");
      if (!pathTool) throw new Error("education-core_plan-learning-path was not registered");
      expect(pathTool.parameters).toMatchObject({
        type: "object",
        properties: {
          studentId: { type: "string" },
          courseGoal: { type: "string" },
          currentProgress: { type: "object" },
        },
        required: [],
      });
      const pathResult = await pathTool.execute("call-1", {
        studentId: "stu-001",
        courseGoal: "Master recursion",
      }, {
        sessionPath: "/sessions/demo.jsonl",
        agentId: "hana",
      }) as any;
      expect(pathResult).toMatchObject({
        content: [expect.objectContaining({ type: "text" })],
        details: {
          education: {
            status: "path_planned",
          },
        },
      });

      const assessTool = educationTools.find((tool) => tool.name === "education-core_assess-learning");
      if (!assessTool) throw new Error("education-core_assess-learning was not registered");
      expect(assessTool.parameters).toMatchObject({
        type: "object",
        properties: {
          studentId: { type: "string" },
          pathId: { type: "string" },
          evidence: { type: "array" },
        },
        required: [],
      });
      await expect(
        assessTool.execute("call-1", {
          studentId: "stu-001",
          pathId: pathResult.details.education.path.pathId,
          evidence: [{ topic: "recursion", score: 0.8, maxScore: 1 }],
        }, {
          sessionPath: "/sessions/demo.jsonl",
          agentId: "hana",
        }),
      ).resolves.toMatchObject({
        content: [expect.objectContaining({ type: "text" })],
        details: {
          education: {
            status: "learning_assessed",
          },
        },
      });

      for (const tool of educationTools.filter((tool) => ![
        "education-core_analyze-student-profile",
        "education-core_plan-learning-path",
        "education-core_assess-learning",
        "education-core_orchestrate-learning-pack",
      ].includes(tool.name))) {
        expect(tool.parameters).toEqual({
          type: "object",
          properties: {},
          required: [],
        });
        await expect(
          tool.execute("call-1", {}, {
            sessionPath: "/sessions/demo.jsonl",
            agentId: "hana",
          }),
        ).resolves.toMatchObject({
          content: [expect.objectContaining({ type: "text" })],
          details: {
            education: {
              status: "interface_ready",
            },
          },
        });
      }

      const resourcePackTool = educationTools.find((tool) => tool.name === "education-core_orchestrate-learning-pack");
      if (!resourcePackTool) throw new Error("education-core_orchestrate-learning-pack was not registered");
      expect(resourcePackTool.parameters).toMatchObject({
        type: "object",
        properties: {
          studentId: { type: "string" },
          title: { type: "string" },
        },
        required: [],
      });
      const resourcePackResult = await resourcePackTool.execute("call-1", {
        studentId: "stu-001",
        title: "Recursion pack",
      }, {
        sessionPath: "/sessions/demo.jsonl",
        agentId: "hana",
      }) as any;
      await expect(Promise.resolve(resourcePackResult)).resolves.toMatchObject({
        content: [expect.objectContaining({ type: "text" })],
        details: {
          education: {
            resourcePack: {
              studentId: "stu-001",
              title: "Recursion pack",
            },
          },
        },
      });

      const persistedPackId = resourcePackResult.details.education.resourcePack.packId;
      expect(persistedPackId).toEqual(expect.any(String));

      const routeApp = pm.routeRegistry.get("education-core");
      expect(routeApp).toBeTruthy();
      const res = await routeApp.request(new Request("http://plugin/health"));
      expect(res.status).toBe(200);
      await expect(res.json()).resolves.toMatchObject({
        ok: true,
        plugin: "education-core",
        tools: [
          "analyze-student-profile",
          "plan-learning-path",
          "assess-learning",
          "orchestrate-learning-pack",
        ],
        capabilities: ["session", "agent", "model.sample", "usage.read", "bridge.send"],
        eventTopics: [
          EDUCATION_PROFILE_UPDATED,
          EDUCATION_ASSESSMENT_DONE,
          EDUCATION_RESOURCE_PACK_READY,
        ],
      });

      const pageRes = await routeApp.request(new Request("http://plugin/page"));
      expect(pageRes.status).toBe(200);
      expect(pageRes.headers.get("content-type")).toContain("text/html");
      const pageHtml = await pageRes.text();
      expect(pageHtml).toContain("/api/plugins/education-core/assets/education-page.css");
      expect(pageHtml).toContain("/api/plugins/education-core/assets/education-page.js");
      expect(pageHtml).toContain("LearnOS");
      expect(pageHtml).toContain("个性化学习闭环");
      expect(pageHtml).toContain("对话旁建议");
      expect(pageHtml).toContain("我现在在学什么");
      expect(pageHtml).toContain("我哪里薄弱");
      expect(pageHtml).toContain("下一步怎么学");
      expect(pageHtml).toContain("系统怎样更好地辅导我");
      expect(pageHtml).toContain("学习反思镜");
      expect(pageHtml).toContain("education-reflection-section");
      expect(pageHtml).toContain("采纳建议");
      expect(pageHtml).toContain("先不使用");
      expect(pageHtml).toContain("LearnOS 控制");
      expect(pageHtml).toContain("测试模式");
      expect(pageHtml).toContain("事件流");
      expect(pageHtml).toContain("记忆管理");
      expect(pageHtml).not.toContain("角色模板");
      expect(pageHtml).toContain("学习画像");
      expect(pageHtml).toContain("学习路径");
      expect(pageHtml).toContain("资源建议");
      expect(pageHtml).not.toContain("资源中心");
      expect(pageHtml).not.toContain("资源包管理");
      expect(pageHtml).not.toContain("资源包标题");
      expect(pageHtml).not.toContain("Education Workspace");
      expect(pageHtml).not.toContain("Your learning profile");
      expect(pageHtml).not.toContain("/api/plugins/education-core/students");
      expect(pageHtml).not.toContain("education-student-select");
      expect(pageHtml).toContain("/api/plugins/education-core/profile");
      expect(pageHtml).toContain("/api/plugins/education-core/resource-packs");
      expect(pageHtml).toContain("/api/plugins/education-core/reflection");

      const tokenPageRes = await routeApp.request(new Request("http://plugin/page?token=dev-token&hana-css=http%3A%2F%2Fhana.local%2Ftheme.css%3Ftoken%3Ddev-token"));
      expect(tokenPageRes.status).toBe(200);
      const tokenPageHtml = await tokenPageRes.text();
      expect(tokenPageHtml).toContain("/api/plugins/education-core/assets/education-page.css?token=dev-token");
      expect(tokenPageHtml).toContain("/api/plugins/education-core/assets/education-page.js?token=dev-token");

      const sessionPageRes = await routeApp.request(new Request("http://plugin/page?sessionPath=%2Fsessions%2Fdemo.jsonl&pluginSurfaceSession=surface-1"));
      expect(sessionPageRes.status).toBe(200);
      const sessionPageHtml = await sessionPageRes.text();
      expect(sessionPageHtml).toContain("education-page.css?pluginSurfaceSession=surface-1&amp;sessionPath=%2Fsessions%2Fdemo.jsonl");
      expect(sessionPageHtml).toContain("education-page.js?pluginSurfaceSession=surface-1&amp;sessionPath=%2Fsessions%2Fdemo.jsonl");

      const pageJs = fs.readFileSync(path.resolve("plugins", "education-core", "assets", "education-page.js"), "utf-8");
      expect(pageJs).toContain("function apiUrl");
      expect(pageJs).toContain("function bindSuggestionActions");
      expect(pageJs).toContain("function bindControlActions");
      expect(pageJs).toContain("function renderActiveStrategy");
      expect(pageJs).toContain("function renderReflection");
      expect(pageJs).toContain("function bindStrategyActions");
      expect(pageJs).toContain("/sidecar");
      expect(pageJs).toContain("/reflection");
      expect(pageJs).toContain("/sidecar/strategy");
      expect(pageJs).not.toContain("/teacher-templates");
      expect(pageJs).toContain("education-suggestion-card");
      expect(pageJs).toContain("education-active-strategy");
      expect(pageHtml).not.toContain("education-panel-teachers");
      expect(pageHtml).not.toContain("education-open-teacher-folder");
      expect(pageJs).not.toContain("[\"\", \"澄\"");
      expect(pageJs).not.toContain("[\"\", \"棠\"");
      expect(pageJs).not.toContain("[\"\", \"泠\"");
      expect(pageJs).not.toContain("[\"\", \"元\"");
      expect(pageJs).toContain("window.location.search");
      expect(pageJs).toContain("url.searchParams.set(\"token\", token)");
      expect(pageJs).toContain("url.searchParams.set(\"sessionPath\", sessionPath)");
      expect(pageJs).toContain("...(sessionPath ? { sessionPath } : {})");

      const templateReadme = fs.readFileSync(path.resolve("plugins", "education-core", "agent-templates", "README.md"), "utf-8");
      expect(templateReadme).toContain("pinned.md");

      const studentsRes = await routeApp.request(new Request("http://plugin/students"));
      expect(studentsRes.status).toBe(404);

      const profileRes = await routeApp.request(new Request("http://plugin/profile?studentId=stu-001"));
      expect(profileRes.status).toBe(200);
      await expect(profileRes.json()).resolves.toMatchObject({
        studentId: "stu-001",
        profile: expect.objectContaining({
          current: expect.objectContaining({
            studentId: "stu-001",
          }),
        }),
      });

      const learnOSStateRes = await routeApp.request(new Request("http://plugin/learnos/state?studentId=self"));
      expect(learnOSStateRes.status).toBe(200);
      await expect(learnOSStateRes.json()).resolves.toMatchObject({
        ok: true,
        product: "LearnOS",
        p0: true,
        studentId: "self",
        stateStores: expect.arrayContaining(["profile", "paths", "assessments", "resource-packs", "sidecar-events"]),
      });

      const learnOSTurnRes = await routeApp.request(new Request("http://plugin/learnos/turn", {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({
          studentId: "self",
          message: "我还是不懂 Q、K、V。",
          topic: "Transformer QKV",
          resourceGateMode: "strict_review",
          repeatedConfusionCount: 2,
          recentOfferCount: 0,
          evidenceCount: 2,
        }),
      }));
      expect(learnOSTurnRes.status).toBe(200);
      await expect(learnOSTurnRes.json()).resolves.toMatchObject({
        ok: true,
        result: {
          offer: expect.objectContaining({
            allowed: true,
            reasonCode: "repeated_confusion",
          }),
          workflowRequest: null,
          projection: expect.objectContaining({
            resourceOffer: expect.objectContaining({
              visible: true,
            }),
          }),
        },
      });

      const pathsRes = await routeApp.request(new Request("http://plugin/paths?studentId=stu-001"));
      expect(pathsRes.status).toBe(200);
      await expect(pathsRes.json()).resolves.toMatchObject({
        studentId: "stu-001",
        items: expect.arrayContaining([
          expect.objectContaining({
            current: expect.objectContaining({
              studentId: "stu-001",
            }),
          }),
        ]),
      });

      const resourcePacksRes = await routeApp.request(new Request("http://plugin/resource-packs?studentId=stu-001"));
      expect(resourcePacksRes.status).toBe(200);
      await expect(resourcePacksRes.json()).resolves.toMatchObject({
        studentId: "stu-001",
        items: expect.arrayContaining([
          expect.objectContaining({
            current: expect.objectContaining({
              packId: persistedPackId,
              studentId: "stu-001",
              title: "Recursion pack",
              status: expect.any(String),
            }),
          }),
        ]),
      });

      const teacherTemplatesRes = await routeApp.request(new Request("http://plugin/teacher-templates"));
      expect(teacherTemplatesRes.status).toBe(200);
      await expect(teacherTemplatesRes.json()).resolves.toMatchObject({
        ok: true,
        installTargetHint: "%LEARNOS_HOME%/agents/<agentId> (legacy: %HANA_HOME%/agents/<agentId>)",
        meta: expect.objectContaining({
          avatarStatus: "pending_art_direction",
          requiredFiles: expect.arrayContaining([
            "config.yaml",
            "identity.md",
            "ishiki.md",
            "public-ishiki.md",
            "description.md",
            "pinned.md",
          ]),
        }),
        templates: expect.arrayContaining([
          expect.objectContaining({
            id: "heng",
            compatible: true,
          }),
          expect.objectContaining({
            id: "yan",
            compatible: true,
          }),
        ]),
      });

      const assessmentsRes = await routeApp.request(new Request("http://plugin/assessments?studentId=stu-001"));
      expect(assessmentsRes.status).toBe(200);
      await expect(assessmentsRes.json()).resolves.toMatchObject({
        studentId: "stu-001",
        items: expect.arrayContaining([
          expect.objectContaining({
            current: expect.objectContaining({
              studentId: "stu-001",
            }),
          }),
        ]),
        resourcePacks: expect.arrayContaining([
          expect.objectContaining({
            current: expect.objectContaining({
              packId: persistedPackId,
              title: "Recursion pack",
            }),
          }),
        ]),
      });

      const defaultStudentRes = await routeApp.request(new Request("http://plugin/profile"));
      expect(defaultStudentRes.status).toBe(200);
      await expect(defaultStudentRes.json()).resolves.toMatchObject({
        studentId: "self",
      });

      const bootstrapRes = await routeApp.request(new Request("http://plugin/actions/bootstrap", {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({
          studentId: "self",
          learningSignal: "我是一名计算机专业大学生，想入门 TypeScript，希望边做项目边学。",
          courseGoal: "TypeScript 入门",
          topic: "TypeScript 基础",
          evidence: [{ topic: "TypeScript 基础", score: 0.5, maxScore: 1 }],
          resourceTitle: "TypeScript 入门资源建议",
          resourceGateMode: "test_mode",
          thinkingIntensity: "deep",
          memoryPolicy: "confirm_long_term",
          suggestedTeacher: "衡",
        }),
      }));
      expect(bootstrapRes.status).toBe(200);
      await expect(bootstrapRes.json()).resolves.toMatchObject({
        ok: true,
        studentId: "self",
        results: {
          profile: expect.objectContaining({ status: "profile_analyzed" }),
          path: expect.objectContaining({ status: "path_planned" }),
          assessment: expect.objectContaining({ status: "learning_assessed" }),
          resourcePack: expect.objectContaining({
            status: "resource_pack_orchestrated",
            resourcePack: expect.objectContaining({
              title: "TypeScript 入门资源建议",
              status: "ready",
            }),
          }),
        },
        sidecar: expect.objectContaining({
          resourceGateMode: "test_mode",
          thinkingIntensity: "deep",
          memoryPolicy: "confirm_long_term",
          suggestedTeacher: "衡",
          events: expect.arrayContaining([
            expect.objectContaining({
              type: "observation_created",
              threshold: expect.objectContaining({
                testMode: true,
              }),
            }),
          ]),
        }),
      });

      const sidecarRes = await routeApp.request(new Request("http://plugin/sidecar?studentId=self"));
      expect(sidecarRes.status).toBe(200);
      await expect(sidecarRes.json()).resolves.toMatchObject({
        studentId: "self",
        state: expect.objectContaining({
          resourceGateMode: "test_mode",
          events: expect.arrayContaining([
            expect.objectContaining({
              reasons: expect.arrayContaining([
                expect.stringContaining("测试模式"),
              ]),
            }),
          ]),
        }),
      });

      const sidecarStateRes = await routeApp.request(new Request("http://plugin/sidecar/state", {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({
          studentId: "self",
          resourceGateMode: "strict_review",
          thinkingIntensity: "normal",
          memoryPolicy: "profile_projection",
          suggestedTeacher: "砚",
        }),
      }));
      expect(sidecarStateRes.status).toBe(200);
      await expect(sidecarStateRes.json()).resolves.toMatchObject({
        ok: true,
        state: expect.objectContaining({
          resourceGateMode: "strict_review",
          suggestedTeacher: "砚",
          events: expect.arrayContaining([
            expect.objectContaining({
              type: "threshold_checked",
            }),
          ]),
        }),
      });

      const suggestionRes = await routeApp.request(new Request("http://plugin/sidecar/suggestion", {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({
          studentId: "self",
          action: "accept",
          learningSignal: "我在 TypeScript 泛型约束上反复把 extends 当成赋值关系，需要下一轮先澄清概念。",
          topic: "TypeScript 泛型",
          goal: "理解泛型约束",
          resourceGateMode: "strict_review",
          thinkingIntensity: "deep",
          memoryPolicy: "profile_projection",
          suggestedTeacher: "衡",
          sessionPath: "/sessions/demo.jsonl",
        }),
      }));
      expect(suggestionRes.status).toBe(200);
      const suggestionBody = await suggestionRes.json();
      expect(suggestionBody).toMatchObject({
        ok: true,
        strategy: expect.objectContaining({
          status: "active",
          teacher: "衡",
          topic: "TypeScript 泛型",
          audit: expect.objectContaining({
            resourceGateMode: "strict_review",
            memoryPolicy: "profile_projection",
          }),
        }),
        state: expect.objectContaining({
          pendingAction: "ask_to_apply",
          activeStrategy: expect.objectContaining({
            text: expect.stringContaining("教育侧车下一轮策略"),
          }),
          events: expect.arrayContaining([
            expect.objectContaining({
              type: "teacher_suggested",
              threshold: expect.objectContaining({ level: "ask_to_apply" }),
            }),
          ]),
        }),
        nextTurn: expect.objectContaining({
          registered: true,
          sessionPath: "/sessions/demo.jsonl",
        }),
      });
      expect(suggestionBody.strategy.text).toContain("不改写底层助手设定");
      expect(suggestionBody.strategy.text).toContain("资源建议必须经过严格审查");
      expect(nextTurnContextRequests).toEqual([
        expect.objectContaining({
          sessionPath: "/sessions/demo.jsonl",
          ownerPluginId: "education-core",
          kind: "education-sidecar-strategy",
          context: expect.objectContaining({
            beforeUser: expect.objectContaining({
              label: "education-sidecar",
              text: expect.stringContaining("教育侧车下一轮策略"),
            }),
            metadata: expect.objectContaining({
              pluginId: "education-core",
              kind: "education-sidecar-strategy",
              studentId: "self",
              strategyId: expect.any(String),
            }),
          }),
        }),
      ]);

      const boundSuggestionRes = await routeApp.fetch(new Request("http://plugin/sidecar/suggestion", {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({
          studentId: "self",
          action: "accept",
          learningSignal: "我继续在泛型边界上混淆，需要短策略帮助下一轮对话。",
          topic: "TypeScript 泛型边界",
          sessionPath: "/sessions/body-should-not-win.jsonl",
        }),
      }), {
        pluginRouteRequest: {
          pluginId: "education-core",
          sessionPath: "/sessions/bound.jsonl",
        },
      });
      expect(boundSuggestionRes.status).toBe(200);
      const boundSuggestionBody = await boundSuggestionRes.json();
      expect(nextTurnContextRequests.at(-1)).toMatchObject({
        sessionPath: "/sessions/bound.jsonl",
      });

      bus.emit({
        type: SESSION_NEXT_TURN_CONTEXT_CONSUMED,
        ownerPluginId: "education-core",
        kind: "education-sidecar-strategy",
        metadata: {
          pluginId: "education-core",
          kind: "education-sidecar-strategy",
          studentId: "self",
          strategyId: boundSuggestionBody.strategy.id,
        },
      }, "/sessions/bound.jsonl");

      const autoConsumedRes = await routeApp.request(new Request("http://plugin/sidecar/strategy?studentId=self"));
      expect(autoConsumedRes.status).toBe(200);
      await expect(autoConsumedRes.json()).resolves.toMatchObject({
        ok: true,
        strategy: expect.objectContaining({
          status: "consumed",
          id: boundSuggestionBody.strategy.id,
        }),
        state: expect.objectContaining({
          events: expect.arrayContaining([
            expect.objectContaining({
              type: "strategy_consumed",
              triggerSource: "next_turn_context_consumed",
              threshold: expect.objectContaining({ level: "apply_once" }),
            }),
          ]),
        }),
      });

      const strategyRes = await routeApp.request(new Request("http://plugin/sidecar/strategy?studentId=self"));
      expect(strategyRes.status).toBe(200);
      await expect(strategyRes.json()).resolves.toMatchObject({
        ok: true,
        strategy: expect.objectContaining({
          status: "consumed",
          text: expect.stringContaining("一次性"),
        }),
      });

      const consumeRes = await routeApp.request(new Request("http://plugin/sidecar/strategy", {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({
          studentId: "self",
          action: "consume",
        }),
      }));
      expect(consumeRes.status).toBe(200);
      await expect(consumeRes.json()).resolves.toMatchObject({
        ok: true,
        strategy: expect.objectContaining({
          status: "consumed",
        }),
        state: expect.objectContaining({
          events: expect.arrayContaining([
            expect.objectContaining({
              type: "strategy_consumed",
              threshold: expect.objectContaining({ level: "apply_once" }),
            }),
          ]),
        }),
      });

      const bootstrappedProfileRes = await routeApp.request(new Request("http://plugin/profile?studentId=self"));
      expect(bootstrappedProfileRes.status).toBe(200);
      await expect(bootstrappedProfileRes.json()).resolves.toMatchObject({
        profile: expect.objectContaining({
          current: expect.objectContaining({
            studentId: "self",
            dimensions: expect.any(Array),
          }),
        }),
      });

      const bootstrappedPacksRes = await routeApp.request(new Request("http://plugin/resource-packs?studentId=self"));
      expect(bootstrappedPacksRes.status).toBe(200);
      await expect(bootstrappedPacksRes.json()).resolves.toMatchObject({
        items: expect.arrayContaining([
          expect.objectContaining({
            current: expect.objectContaining({
              title: "TypeScript 入门资源建议",
              status: "ready",
              delivery: expect.objectContaining({
                ready: true,
                stageFiles: expect.arrayContaining([
                  expect.objectContaining({ label: "TypeScript 入门资源建议" }),
                ]),
              }),
            }),
          }),
        ]),
      });

      const reflectionRes = await routeApp.request(new Request("http://plugin/reflection?studentId=self"));
      expect(reflectionRes.status).toBe(200);
      await expect(reflectionRes.json()).resolves.toMatchObject({
        ok: true,
        studentId: "self",
        reflection: expect.objectContaining({
          bubble: expect.objectContaining({
            stance: "third_person",
            text: expect.stringContaining("第三者视角"),
          }),
          abilities: expect.arrayContaining([
            expect.objectContaining({
              key: "understanding",
              level: expect.any(Number),
            }),
            expect.objectContaining({
              key: "stability",
              status: expect.any(String),
            }),
          ]),
          reasonChain: expect.arrayContaining([
            expect.objectContaining({ label: "当前主题" }),
            expect.objectContaining({ label: "资源机关" }),
            expect.objectContaining({ label: "对话介入" }),
          ]),
          boundary: expect.objectContaining({
            resourceGateMode: expect.any(String),
            text: expect.stringContaining("不直接改写底层助手设定"),
          }),
          meta: expect.objectContaining({
            sourceCounts: expect.objectContaining({
              profileDimensions: expect.any(Number),
              events: expect.any(Number),
            }),
          }),
        }),
      });

      await expect(bus.request("education-core:health", { pluginId: "education-core" })).resolves.toMatchObject({
        ok: true,
        plugin: "education-core",
        tools: [
          "analyze-student-profile",
          "plan-learning-path",
          "assess-learning",
          "orchestrate-learning-pack",
        ],
        eventTopics: [
          EDUCATION_PROFILE_UPDATED,
          EDUCATION_ASSESSMENT_DONE,
          EDUCATION_RESOURCE_PACK_READY,
        ],
      });
      await expect(bus.request("education-core:health", { pluginId: "other-plugin" }))
        .rejects.toMatchObject({ name: "BusNoHandlerError" });

      await expect(
        resourcePackTool.execute("call-1", {
          studentId: "stu-001",
          title: "Second pack",
        }, {
          sessionPath: "/sessions/demo.jsonl",
          agentId: "hana",
        }),
      ).resolves.toMatchObject({
        content: [expect.objectContaining({ type: "text" })],
        details: {
          education: {
            resourcePack: {
              studentId: "stu-001",
              title: "Second pack",
            },
          },
        },
      });
    } finally {
      for (const id of ["education-core", "image-gen", "beautify", "mcp", "office"]) {
        try {
          await pm.unloadPlugin(id, { source: "builtin" });
        } catch {}
      }
      fs.rmSync(dataDir, { recursive: true, force: true });
    }
  });

  it("loads as a standalone community plugin copy after formal install-style extraction", async () => {
    const rootDir = fs.mkdtempSync(path.join(os.tmpdir(), "hana-education-community-copy-"));
    const builtinDir = path.join(rootDir, "builtin");
    const communityDir = path.join(rootDir, "community");
    const pluginCopyDir = path.join(communityDir, "education-core");
    const pluginDataDir = path.join(rootDir, "plugin-data");
    fs.mkdirSync(builtinDir, { recursive: true });
    fs.mkdirSync(communityDir, { recursive: true });
    fs.mkdirSync(pluginDataDir, { recursive: true });
    fs.cpSync(path.resolve("plugins", "education-core"), pluginCopyDir, { recursive: true });

    const bus = await makeBus();
    const pm = new PluginManager({
      pluginsDirs: [builtinDir, communityDir],
      dataDir: pluginDataDir,
      bus,
      preferencesManager: {
        getAllowFullAccessPlugins: () => true,
        getDisabledPlugins: () => [],
      },
      runtimeContext: {
        serverId: "server_education_copy",
        serverNodeId: "node_education_copy",
        userId: "user_education_copy",
        studioId: "studio_education_copy",
        connectionKind: "local",
        credentialKind: "loopback_token",
      },
    } as any);

    try {
      pm.scan();
      await pm.loadAll();

      const entry = pm.getPlugin("education-core", { source: "community" });
      expect(entry).toMatchObject({
        id: "education-core",
        source: "community",
        status: "loaded",
        trust: "full-access",
      });

      const pageEntry = pm.getPages().find((page) => page.pluginId === "education-core");
      expect(pageEntry).toMatchObject({
        pluginId: "education-core",
        route: "/page",
      });

      const routeApp = pm.routeRegistry.get("education-core");
      expect(routeApp).toBeTruthy();
      const res = await routeApp.request(new Request("http://plugin/page?studentId=stu-standalone"));
      expect(res.status).toBe(200);
      expect(await res.text()).toContain("/api/plugins/education-core/resource-packs");
    } finally {
      try {
        await pm.unloadPlugin("education-core", { source: "community" });
      } catch {}
      fs.rmSync(rootDir, { recursive: true, force: true });
    }
  });
});
