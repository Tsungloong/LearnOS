import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { afterEach, describe, expect, it, vi } from "vitest";
import { Hono } from "hono";
import registerEducationSourcesRoutes from "../plugins/education-core/routes/sources.ts";
import registerEducationNotesRoutes from "../plugins/education-core/routes/notes.ts";
import registerEducationArtifactsRoutes from "../plugins/education-core/routes/artifacts.ts";

describe("education sources security boundaries", () => {
  let tmpDir = "";

  afterEach(() => {
    if (tmpDir) fs.rmSync(tmpDir, { recursive: true, force: true });
    tmpDir = "";
  });

  function createApp(extraCtx: Record<string, any> = {}) {
    tmpDir = fs.mkdtempSync(path.join(os.tmpdir(), "learnos-sources-security-"));
    const app = new Hono();
    const ctx = { pluginId: "education-core", dataDir: tmpDir, ...extraCtx };
    registerEducationSourcesRoutes(app, ctx);
    registerEducationNotesRoutes(app, ctx);
    registerEducationArtifactsRoutes(app, ctx);
    return app;
  }

  async function json(res: Response) {
    return res.json() as Promise<any>;
  }

  it("rejects oversized inline text, title, tags, query, and unsafe paths", async () => {
    const app = createApp();
    const oversizeInline = await app.request("http://plugin/sources", {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify({
        input: {
          kind: "inline_text",
          filename: "large.txt",
          content: "x".repeat(200001),
        },
      }),
    });
    expect(oversizeInline.status).toBe(422);

    const oversizeTitle = await app.request("http://plugin/sources", {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify({
        title: "t".repeat(161),
        input: { kind: "inline_text", content: "small" },
      }),
    });
    expect(oversizeTitle.status).toBe(422);

    const oversizeTags = await app.request("http://plugin/sources", {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify({
        tags: Array.from({ length: 21 }, (_, index) => `tag-${index}`),
        input: { kind: "inline_text", content: "small" },
      }),
    });
    expect(oversizeTags.status).toBe(422);

    const oversizeTag = await app.request("http://plugin/sources", {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify({
        tags: ["x".repeat(41)],
        input: { kind: "inline_text", content: "small" },
      }),
    });
    expect(oversizeTag.status).toBe(422);

    const query = await app.request("http://plugin/sources/search", {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify({ query: "q".repeat(501) }),
    });
    expect(query.status).toBe(422);

    const unsafeRes = await app.request("http://plugin/sources", {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify({
        input: {
          kind: "inline_text",
          filePath: path.join(tmpDir, "secret.txt"),
          content: "do not read arbitrary paths",
        },
      }),
    });
    expect(unsafeRes.status).toBe(400);
  });

  it("keeps real paths out of API responses and maps parser failures to 422", async () => {
    const app = createApp();
    const unsupported = await app.request("http://plugin/sources", {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify({
        input: {
          kind: "inline_text",
          filename: "payload.exe",
          content: "not supported",
        },
      }),
    });
    const unsupportedBody = await json(unsupported);
    expect(unsupported.status).toBe(422);
    expect(unsupportedBody.source.status).toBe("error");
    expect(unsupportedBody.error.code).toBe("unsupported_format");

    const source = await json(await app.request("http://plugin/sources", {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify({
        title: "Visible file metadata",
        input: {
          kind: "inline_text",
          filename: "visible.txt",
          content: "visible text",
        },
      }),
    }));
    expect(JSON.stringify(source)).not.toContain("realPath");
    expect(JSON.stringify(source)).not.toContain("filePath");
  });

  it("requires session file sessionPath to match returned registry context", async () => {
    const uploadedPath = path.join(os.tmpdir(), `learnos-upload-${process.pid}.txt`);
    fs.writeFileSync(uploadedPath, "session text", "utf-8");
    const getSessionFile = vi.fn(() => ({
      fileId: "sf_1",
      sessionPath: "/sessions/actual.jsonl",
      filePath: uploadedPath,
      filename: "uploaded.txt",
      mime: "text/plain",
      size: 12,
    }));
    const app = createApp({ getSessionFile });

    try {
      const mismatch = await app.request("http://plugin/sources", {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({
          input: {
            kind: "session_file",
            sessionFileId: "sf_1",
            sessionPath: "/sessions/requested.jsonl",
          },
        }),
      });
      expect(mismatch.status).toBe(422);
    } finally {
      fs.rmSync(uploadedPath, { force: true });
    }
  });

  it("enforces notes and artifacts boundary contracts on existing routes", async () => {
    const app = createApp();
    const note = await app.request("http://plugin/notes", {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify({
        title: "n".repeat(161),
        content: "short",
      }),
    });
    expect(note.status).toBe(422);

    const artifact = await app.request("http://plugin/artifacts", {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify({
        kind: "summary",
        title: "a".repeat(161),
        payload: { text: "short" },
      }),
    });
    expect(artifact.status).toBe(422);
  });
});
