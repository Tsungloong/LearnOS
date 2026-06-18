import { describe, expect, it } from "vitest";
import fs from "fs";
import os from "os";
import path from "path";
import { PluginManager } from "../core/plugin-manager.ts";
import { EventBus } from "../hub/event-bus.ts";

describe("LearnOS core plugin compatibility aliases", () => {
  it("resolves learnos-core to education-core while preserving legacy ids and tool names", async () => {
    const rootDir = fs.mkdtempSync(path.join(os.tmpdir(), "learnos-plugin-compat-"));
    const pluginsDir = path.join(rootDir, "plugins");
    const dataDir = path.join(rootDir, "plugin-data");
    fs.mkdirSync(pluginsDir, { recursive: true });
    fs.mkdirSync(dataDir, { recursive: true });
    fs.cpSync(path.resolve("plugins", "education-core"), path.join(pluginsDir, "education-core"), { recursive: true });

    const pm = new PluginManager({
      pluginsDirs: [pluginsDir],
      dataDir,
      bus: new EventBus(),
      runtimeContext: {
        serverId: "server_learnos_alias_test",
        serverNodeId: "node_learnos_alias_test",
        userId: "user_learnos_alias_test",
        studioId: "studio_learnos_alias_test",
        connectionKind: "local",
        credentialKind: "loopback_token",
      },
    } as any);

    try {
      pm.scan();
      await pm.loadAll();

      const educationEntry = pm.getPlugin("education-core");
      const learnOSEntry = pm.getPlugin("learnos-core");
      expect(learnOSEntry).toBe(educationEntry);
      expect(learnOSEntry).toMatchObject({
        id: "education-core",
        status: "loaded",
      });

      expect(pm.routeRegistry.get("education-core")).toBeTruthy();
      expect(pm.routeRegistry.get("learnos-core")).toBe(pm.routeRegistry.get("education-core"));

      const toolNames = pm.getAllTools().map((tool) => tool.name);
      expect(toolNames).toEqual(expect.arrayContaining([
        "education-core_analyze-student-profile",
        "education-core_plan-learning-path",
        "education-core_assess-learning",
        "education-core_orchestrate-learning-pack",
        "learnos-core_analyze-student-profile",
        "learnos-core_plan-learning-path",
        "learnos-core_assess-learning",
        "learnos-core_orchestrate-learning-pack",
      ]));
    } finally {
      try {
        await pm.unloadPlugin("education-core", { source: "builtin" });
      } catch {}
      fs.rmSync(rootDir, { recursive: true, force: true });
    }
  });
});
