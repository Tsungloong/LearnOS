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

async function makeBus() {
  const { EventBus } = await import("../hub/event-bus.ts");
  return new EventBus();
}

describe("education-core builtin plugin", () => {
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
      expect(pageHtml).toContain("教育工作台");
      expect(pageHtml).toContain("对话旁建议");
      expect(pageHtml).toContain("我现在在学什么");
      expect(pageHtml).toContain("我哪里薄弱");
      expect(pageHtml).toContain("下一步怎么学");
      expect(pageHtml).toContain("Hana 可以怎样更好地辅导我");
      expect(pageHtml).toContain("采纳建议");
      expect(pageHtml).toContain("先不使用");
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

      const tokenPageRes = await routeApp.request(new Request("http://plugin/page?token=dev-token&hana-css=http%3A%2F%2Fhana.local%2Ftheme.css%3Ftoken%3Ddev-token"));
      expect(tokenPageRes.status).toBe(200);
      const tokenPageHtml = await tokenPageRes.text();
      expect(tokenPageHtml).toContain("/api/plugins/education-core/assets/education-page.css?token=dev-token");
      expect(tokenPageHtml).toContain("/api/plugins/education-core/assets/education-page.js?token=dev-token");

      const pageJs = fs.readFileSync(path.resolve("plugins", "education-core", "assets", "education-page.js"), "utf-8");
      expect(pageJs).toContain("function apiUrl");
      expect(pageJs).toContain("function bindSuggestionActions");
      expect(pageJs).toContain("education-suggestion-card");
      expect(pageJs).toContain("window.location.search");
      expect(pageJs).toContain("url.searchParams.set(\"token\", token)");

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
