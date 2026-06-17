import { describe, expect, it } from "vitest";
import { Hono } from "hono";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { PluginManager } from "../core/plugin-manager.ts";
import registerCourseWorkspaceRoutes from "../plugins/education-core/routes/course-workspace.ts";

describe("LearnOS course workspace routes", () => {
  it("is reachable from the education-core plugin route app loaded by PluginManager", async () => {
    const { EventBus } = await import("../hub/event-bus.ts");
    const dataDir = fs.mkdtempSync(path.join(os.tmpdir(), "hana-education-course-route-"));
    const pm = new PluginManager({
      pluginsDirs: [path.resolve("plugins")],
      dataDir,
      bus: new EventBus(),
      runtimeContext: {
        serverId: "server_course_route_test",
        serverNodeId: "node_course_route_test",
        userId: "user_course_route_test",
        studioId: "studio_course_route_test",
        connectionKind: "local",
        credentialKind: "loopback_token",
      },
    } as any);

    try {
      pm.scan();
      await pm.loadAll();
      const routeApp = pm.routeRegistry.get("education-core");
      expect(routeApp).toBeTruthy();

      const res = await routeApp.request("http://plugin/course-workspace/index", {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({
          manifest: {
            courseId: "ai-intro",
            title: "\u4eba\u5de5\u667a\u80fd\u5bfc\u8bba",
            chapters: [{ id: "01-foundations", title: "\u667a\u80fd\u4f53\u57fa\u7840", objectives: [], prerequisites: [] }],
          },
          files: [
            { path: "chapters/01-foundations/jian.md", content: "# \u7b14\u8bb0\n\u5b66\u751f\u5e38\u6df7\u6dc6\u667a\u80fd\u4f53\u548c\u5355\u4e2a\u6a21\u578b\u3002" },
            { path: "chapters/01-foundations/lecture.md", content: "# \u667a\u80fd\u4f53\u8bb2\u4e49\n\u667a\u80fd\u4f53\u9700\u8981\u611f\u77e5\u73af\u5883\u5e76\u9009\u62e9\u52a8\u4f5c\u3002" },
          ],
        }),
      });

      expect(res.status).toBe(200);
      await expect(res.json()).resolves.toMatchObject({
        ok: true,
        index: {
          course: { courseId: "ai-intro", title: "\u4eba\u5de5\u667a\u80fd\u5bfc\u8bba" },
          coverage: { fileCount: 2, noteCount: 1, chapterCount: 1 },
        },
      });
    } finally {
      await pm.unloadPlugin("education-core", { source: "builtin" }).catch(() => {});
      fs.rmSync(dataDir, { recursive: true, force: true });
    }
  });

  it("indexes a provided virtual course file list", async () => {
    const app = new Hono();
    registerCourseWorkspaceRoutes(app, { pluginId: "education-core" });

    const res = await app.request("http://plugin/course-workspace/index", {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify({
        manifest: {
          courseId: "ai-intro",
          title: "\u4eba\u5de5\u667a\u80fd\u5bfc\u8bba",
          chapters: [{ id: "01-foundations", title: "\u667a\u80fd\u4f53", objectives: [], prerequisites: [] }],
        },
        files: [
          { path: "chapters/01-foundations/jian.md", content: "# \u7b14\u8bb0\n\u667a\u80fd\u4f53\u8fb9\u754c\u3002" },
          { path: "chapters/01-foundations/lecture.md", content: "# \u8bb2\u4e49\n\u667a\u80fd\u4f53\u611f\u77e5\u73af\u5883\u3002" },
        ],
      }),
    });

    const data = await res.json();
    expect(res.status).toBe(200);
    expect(data).toMatchObject({
      ok: true,
      plugin: "education-core",
      index: {
        course: { courseId: "ai-intro" },
        coverage: { fileCount: 2, noteCount: 1, chapterCount: 1 },
      },
    });
  });

  it("indexes a safe local course root with course-manifest.json", async () => {
    const root = fs.mkdtempSync(path.join(os.tmpdir(), "learnos-course-"));
    fs.mkdirSync(path.join(root, "chapters", "01-foundations"), { recursive: true });
    fs.writeFileSync(path.join(root, "course-manifest.json"), JSON.stringify({
      courseId: "ai-intro",
      title: "\u4eba\u5de5\u667a\u80fd\u5bfc\u8bba",
      chapters: [{ id: "01-foundations", title: "\u667a\u80fd\u4f53", objectives: [], prerequisites: [] }],
    }), "utf8");
    fs.writeFileSync(path.join(root, "chapters", "01-foundations", "jian.md"), "# \u7b14\u8bb0\n\u5bb9\u6613\u6df7\u6dc6\u3002", "utf8");
    fs.writeFileSync(path.join(root, "chapters", "01-foundations", "lecture.md"), "# \u8bb2\u4e49\n\u611f\u77e5\u4e0e\u52a8\u4f5c\u3002", "utf8");

    const app = new Hono();
    registerCourseWorkspaceRoutes(app, { pluginId: "education-core" });

    const res = await app.request("http://plugin/course-workspace/index", {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify({ rootPath: root }),
    });

    const data = await res.json();
    expect(res.status).toBe(200);
    expect(data.index.course.title).toBe("\u4eba\u5de5\u667a\u80fd\u5bfc\u8bba");
    expect(data.index.coverage).toMatchObject({
      fileCount: 2,
      noteCount: 1,
      chapterCount: 1,
    });
  });

  it("rejects non-local roots", async () => {
    const app = new Hono();
    registerCourseWorkspaceRoutes(app, { pluginId: "education-core" });

    const res = await app.request("http://plugin/course-workspace/index", {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify({ rootPath: "https://example.com/course" }),
    });
    const data = await res.json();

    expect(res.status).toBe(400);
    expect(data).toMatchObject({ ok: false, error: "invalid_root_path" });
  });

  it("indexes the bundled AI introduction demo course", async () => {
    const app = new Hono();
    registerCourseWorkspaceRoutes(app, { pluginId: "education-core" });

    const demoRoot = path.resolve("docs", "learnos", "demo-course", "ai-intro");
    const res = await app.request("http://plugin/course-workspace/index", {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify({ rootPath: demoRoot }),
    });

    const data = await res.json();
    expect(res.status).toBe(200);
    expect(data.index.course.title).toBe("\u4eba\u5de5\u667a\u80fd\u5bfc\u8bba");
    expect(data.index.coverage.chapterCount).toBe(2);
    expect(data.index.coverage.noteCount).toBe(2);
    expect(data.index.coverage.fileCount).toBeGreaterThanOrEqual(8);
  });
});
