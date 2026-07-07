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

describe("LearnOS persisted course workspace routes", () => {
  it("creates, lists, and reads a persisted course", async () => {
    const dataDir = fs.mkdtempSync(path.join(os.tmpdir(), "learnos-course-r1-routes-"));
    const app = new Hono();
    registerCourseWorkspaceRoutes(app, { pluginId: "education-core", dataDir });

    const createRes = await app.request("http://plugin/course-workspace/courses", {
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
    const created = await createRes.json();

    expect(createRes.status).toBe(200);
    expect(created).toMatchObject({
      ok: true,
      plugin: "education-core",
      stored: true,
      course: {
        courseId: "ai-intro",
        title: "\u4eba\u5de5\u667a\u80fd\u5bfc\u8bba",
        status: "draft",
        fileCount: 2,
        revision: 1,
      },
      index: { coverage: { fileCount: 2, noteCount: 1, chapterCount: 1 } },
    });

    const listRes = await app.request("http://plugin/course-workspace/courses");
    const listed = await listRes.json();
    expect(listRes.status).toBe(200);
    expect(listed).toMatchObject({
      ok: true,
      stored: true,
      courses: [{ courseId: "ai-intro", status: "draft", fileCount: 2 }],
      meta: { count: 1 },
    });

    const detailRes = await app.request("http://plugin/course-workspace/courses/ai-intro");
    const detail = await detailRes.json();
    expect(detailRes.status).toBe(200);
    expect(detail).toMatchObject({
      ok: true,
      plugin: "education-core",
      course: { courseId: "ai-intro", status: "draft" },
      index: { coverage: { fileCount: 2, noteCount: 1, chapterCount: 1 } },
    });
  });

  it("degrades persisted course creation and list without dataDir", async () => {
    const app = new Hono();
    registerCourseWorkspaceRoutes(app, { pluginId: "education-core" });

    const createRes = await app.request("http://plugin/course-workspace/courses", {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify({
        manifest: {
          courseId: "ai-intro",
          title: "\u4eba\u5de5\u667a\u80fd\u5bfc\u8bba",
          chapters: [{ id: "01-foundations", title: "\u667a\u80fd\u4f53", objectives: [], prerequisites: [] }],
        },
        files: [{ path: "chapters/01-foundations/jian.md", content: "# \u7b14\u8bb0\n\u667a\u80fd\u4f53\u3002" }],
      }),
    });
    const created = await createRes.json();
    expect(createRes.status).toBe(200);
    expect(created).toMatchObject({
      ok: true,
      stored: false,
      course: { courseId: "ai-intro", status: "draft", fileCount: 1 },
      index: { coverage: { fileCount: 1, noteCount: 1, chapterCount: 1 } },
    });

    const listRes = await app.request("http://plugin/course-workspace/courses");
    const listed = await listRes.json();
    expect(listRes.status).toBe(200);
    expect(listed).toMatchObject({ ok: true, stored: false, courses: [], meta: { count: 0 } });
  });

  it("returns 400 for unsafe course ids on create", async () => {
    const dataDir = fs.mkdtempSync(path.join(os.tmpdir(), "learnos-course-r1-unsafe-"));
    const app = new Hono();
    registerCourseWorkspaceRoutes(app, { pluginId: "education-core", dataDir });

    const res = await app.request("http://plugin/course-workspace/courses", {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify({
        manifest: {
          courseId: "../bad",
          title: "Bad Course",
          chapters: [],
        },
        files: [],
      }),
    });
    const data = await res.json();

    expect(res.status).toBe(400);
    expect(data).toMatchObject({ ok: false, error: "invalid_course_id" });
  });

  it("returns 404 for course details without a dataDir", async () => {
    const app = new Hono();
    registerCourseWorkspaceRoutes(app, { pluginId: "education-core" });

    const res = await app.request("http://plugin/course-workspace/courses/ai-intro");
    const data = await res.json();

    expect(res.status).toBe(404);
    expect(data).toMatchObject({ ok: false, stored: false, error: "course_not_found" });
  });
});

function courseBuilderBody() {
  return {
    manifest: {
      courseId: "ai-intro",
      title: "\u4eba\u5de5\u667a\u80fd\u5bfc\u8bba",
      chapters: [{ id: "01-foundations", title: "\u667a\u80fd\u4f53", objectives: ["\u667a\u80fd\u4f53\u9700\u8981\u611f\u77e5\u73af\u5883"], prerequisites: [] }],
    },
    files: [
      { path: "chapters/01-foundations/jian.md", content: "# \u667a\u80fd\u4f53\u9700\u8981\u611f\u77e5\u73af\u5883\n\u667a\u80fd\u4f53\u901a\u8fc7\u4f20\u611f\u5668\u89c2\u5bdf\u73af\u5883\u3002" },
      { path: "chapters/01-foundations/lecture.md", content: "# \u667a\u80fd\u4f53\u8bb2\u4e49\n\u667a\u80fd\u4f53\u9700\u8981\u611f\u77e5\u73af\u5883\u5e76\u9009\u62e9\u52a8\u4f5c\u3002" },
    ],
  };
}

async function createPersistedCourse(app: Hono) {
  const res = await app.request("http://plugin/course-workspace/courses", {
    method: "POST",
    headers: { "content-type": "application/json" },
    body: JSON.stringify(courseBuilderBody()),
  });
  expect(res.status).toBe(200);
  return res.json();
}

describe("LearnOS course builder workflow routes", () => {
  it("builds, lists, reviews, and publishes a course", async () => {
    const dataDir = fs.mkdtempSync(path.join(os.tmpdir(), "learnos-course-r2-routes-"));
    const app = new Hono();
    registerCourseWorkspaceRoutes(app, { pluginId: "education-core", dataDir });
    await createPersistedCourse(app);

    const buildRes = await app.request("http://plugin/course-workspace/courses/ai-intro/build", { method: "POST" });
    const built = await buildRes.json();
    expect(buildRes.status).toBe(200);
    expect(built).toMatchObject({
      ok: true,
      stored: true,
      courseId: "ai-intro",
      build: { courseId: "ai-intro", status: "in_review" },
    });
    expect(built.build.items).toHaveLength(1);

    const buildsRes = await app.request("http://plugin/course-workspace/courses/ai-intro/builds");
    const builds = await buildsRes.json();
    expect(buildsRes.status).toBe(200);
    expect(builds.builds).toEqual([expect.objectContaining({ buildId: built.build.buildId })]);

    const detailRes = await app.request(`http://plugin/course-workspace/courses/ai-intro/builds/${built.build.buildId}`);
    const detail = await detailRes.json();
    expect(detailRes.status).toBe(200);
    expect(detail.build.items[0].teacherReview.decision).toBe("pending");

    const itemId = built.build.items[0].itemId;
    const reviewRes = await app.request(`http://plugin/course-workspace/courses/ai-intro/builds/${built.build.buildId}/items/${itemId}/review`, {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify({ decision: "approve", comment: "\u4f9d\u636e\u5145\u5206" }),
    });
    const reviewed = await reviewRes.json();
    expect(reviewRes.status).toBe(200);
    expect(reviewed.reviewSummary).toEqual({ total: 1, approved: 1, revisionRequested: 0, pending: 0 });

    const publishRes = await app.request("http://plugin/course-workspace/courses/ai-intro/publish", {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify({ buildId: built.build.buildId }),
    });
    const published = await publishRes.json();
    expect(publishRes.status).toBe(200);
    expect(published.course).toMatchObject({
      courseId: "ai-intro",
      status: "published",
      currentBuildId: built.build.buildId,
      publishedAt: expect.any(String),
    });
  });

  it("returns 409 for draft publish, pending publish, and stale build review", async () => {
    const dataDir = fs.mkdtempSync(path.join(os.tmpdir(), "learnos-course-r2-409-"));
    const app = new Hono();
    registerCourseWorkspaceRoutes(app, { pluginId: "education-core", dataDir });
    await createPersistedCourse(app);

    const draftPublish = await app.request("http://plugin/course-workspace/courses/ai-intro/publish", { method: "POST" });
    expect(draftPublish.status).toBe(409);
    await expect(draftPublish.json()).resolves.toMatchObject({ ok: false, error: "invalid_course_state" });

    const firstBuildRes = await app.request("http://plugin/course-workspace/courses/ai-intro/build", { method: "POST" });
    const firstBuild = await firstBuildRes.json();
    const pendingPublish = await app.request("http://plugin/course-workspace/courses/ai-intro/publish", { method: "POST" });
    expect(pendingPublish.status).toBe(409);
    await expect(pendingPublish.json()).resolves.toMatchObject({ ok: false, error: "build_not_ready" });

    const secondBuildRes = await app.request("http://plugin/course-workspace/courses/ai-intro/build", { method: "POST" });
    await secondBuildRes.json();
    const staleReview = await app.request(`http://plugin/course-workspace/courses/ai-intro/builds/${firstBuild.build.buildId}/items/${firstBuild.build.items[0].itemId}/review`, {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify({ decision: "approve" }),
    });
    expect(staleReview.status).toBe(409);
    await expect(staleReview.json()).resolves.toMatchObject({ ok: false, error: "stale_build" });
  });

  it("returns 409 for published build, published review, and repeat publish", async () => {
    const dataDir = fs.mkdtempSync(path.join(os.tmpdir(), "learnos-course-r2-published-"));
    const app = new Hono();
    registerCourseWorkspaceRoutes(app, { pluginId: "education-core", dataDir });
    await createPersistedCourse(app);

    const buildRes = await app.request("http://plugin/course-workspace/courses/ai-intro/build", { method: "POST" });
    const built = await buildRes.json();
    const itemId = built.build.items[0].itemId;
    await app.request(`http://plugin/course-workspace/courses/ai-intro/builds/${built.build.buildId}/items/${itemId}/review`, {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify({ decision: "approve" }),
    });
    const publishRes = await app.request("http://plugin/course-workspace/courses/ai-intro/publish", {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify({ buildId: built.build.buildId }),
    });
    expect(publishRes.status).toBe(200);

    const buildAgain = await app.request("http://plugin/course-workspace/courses/ai-intro/build", { method: "POST" });
    expect(buildAgain.status).toBe(409);
    await expect(buildAgain.json()).resolves.toMatchObject({ ok: false, error: "course_published" });

    const reviewAgain = await app.request(`http://plugin/course-workspace/courses/ai-intro/builds/${built.build.buildId}/items/${itemId}/review`, {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify({ decision: "approve" }),
    });
    expect(reviewAgain.status).toBe(409);
    await expect(reviewAgain.json()).resolves.toMatchObject({ ok: false, error: "course_published" });

    const repeatPublish = await app.request("http://plugin/course-workspace/courses/ai-intro/publish", { method: "POST" });
    expect(repeatPublish.status).toBe(409);
    await expect(repeatPublish.json()).resolves.toMatchObject({ ok: false, error: "course_published" });
  });

  it("returns 400 for invalid item review decisions", async () => {
    const dataDir = fs.mkdtempSync(path.join(os.tmpdir(), "learnos-course-r2-invalid-review-"));
    const app = new Hono();
    registerCourseWorkspaceRoutes(app, { pluginId: "education-core", dataDir });
    await createPersistedCourse(app);
    const buildRes = await app.request("http://plugin/course-workspace/courses/ai-intro/build", { method: "POST" });
    const built = await buildRes.json();

    const res = await app.request(`http://plugin/course-workspace/courses/ai-intro/builds/${built.build.buildId}/items/${built.build.items[0].itemId}/review`, {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify({ decision: "skip" }),
    });
    expect(res.status).toBe(400);
    await expect(res.json()).resolves.toMatchObject({ ok: false, error: "invalid_decision" });
  });

  it("builds an unstored draft without dataDir when request carries course content", async () => {
    const app = new Hono();
    registerCourseWorkspaceRoutes(app, { pluginId: "education-core" });

    const res = await app.request("http://plugin/course-workspace/courses/ai-intro/build", {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify(courseBuilderBody()),
    });
    const data = await res.json();

    expect(res.status).toBe(200);
    expect(data).toMatchObject({
      ok: true,
      stored: false,
      courseId: "ai-intro",
      build: { courseId: "ai-intro", status: "in_review" },
    });
  });
});
