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
        required: ["studentId"],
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
        required: ["studentId"],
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
        required: ["studentId"],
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
      await expect(
        resourcePackTool.execute("call-1", {
          studentId: "stu-001",
          title: "Recursion pack",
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
              title: "Recursion pack",
            },
          },
        },
      });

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
    } finally {
      for (const id of ["education-core", "image-gen", "beautify", "mcp", "office"]) {
        try {
          await pm.unloadPlugin(id, { source: "builtin" });
        } catch {}
      }
      fs.rmSync(dataDir, { recursive: true, force: true });
    }
  });
});
