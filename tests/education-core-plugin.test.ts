import { describe, expect, it } from "vitest";
import fs from "fs";
import os from "os";
import path from "path";
import { PluginManager } from "../core/plugin-manager.ts";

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

      for (const tool of educationTools.filter((tool) => tool.name !== "education-core_analyze-student-profile")) {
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
