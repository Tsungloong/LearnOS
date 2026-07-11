import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { afterEach, describe, expect, it, vi } from "vitest";
import { Hono } from "hono";
import registerEducationSourcesRoutes from "../plugins/education-core/routes/sources.ts";

describe("education sources routes", () => {
  let tmpDir = "";

  afterEach(() => {
    if (tmpDir) fs.rmSync(tmpDir, { recursive: true, force: true });
    tmpDir = "";
  });

  function createApp(extraCtx: Record<string, any> = {}) {
    tmpDir = fs.mkdtempSync(path.join(os.tmpdir(), "learnos-sources-route-"));
    const app = new Hono();
    registerEducationSourcesRoutes(app, {
      pluginId: "education-core",
      dataDir: tmpDir,
      ...extraCtx,
    });
    return app;
  }

  async function json(res: Response) {
    return res.json() as Promise<any>;
  }

  it("creates, lists, searches, and deletes parsed inline sources", async () => {
    const app = createApp();
    const createRes = await app.request("http://plugin/sources", {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify({
        studentId: "self",
        title: "Attention basics",
        tags: ["ai"],
        input: {
          kind: "inline_text",
          filename: "attention.md",
          mediaType: "text/markdown",
          content: "# Attention\nQuery key value attention connects tokens.\n\n## Practice\nExplain QKV.",
        },
      }),
    });
    const created = await json(createRes);

    expect(createRes.status).toBe(200);
    expect(created).toMatchObject({
      ok: true,
      studentId: "self",
      source: {
        title: "Attention basics",
        status: "ready",
        kind: "markdown",
      },
      chunks: expect.any(Array),
    });
    expect(created.chunks.length).toBeGreaterThan(0);

    const listRes = await app.request("http://plugin/sources?studentId=self");
    expect(listRes.status).toBe(200);
    await expect(json(listRes)).resolves.toMatchObject({
      ok: true,
      items: [expect.objectContaining({ sourceId: created.source.sourceId })],
    });

    const searchRes = await app.request("http://plugin/sources/search", {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify({
        studentId: "self",
        query: "query key value",
        sourceIds: [created.source.sourceId],
        limit: 4,
      }),
    });
    const search = await json(searchRes);

    expect(searchRes.status).toBe(200);
    expect(search.results).toHaveLength(1);
    expect(search.results[0]).toMatchObject({
      source: { sourceId: created.source.sourceId },
      chunk: { sourceId: created.source.sourceId },
      ref: {
        sourceId: created.source.sourceId,
        title: "Attention basics",
        locator: "# Attention",
      },
    });
    expect(search.results[0].ref.chunkId).toBe(search.results[0].chunk.chunkId);
    expect(search.results[0].ref.anchor).toEqual(search.results[0].chunk.anchor);

    const wrongChunkSearch = await app.request("http://plugin/sources/search", {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify({
        studentId: "self",
        query: "query key value",
        sourceIds: [created.source.sourceId],
        chunkIds: ["chk_not_the_cited_chunk_0"],
        limit: 1,
        minScore: 0,
      }),
    });
    expect(wrongChunkSearch.status).toBe(200);
    expect((await json(wrongChunkSearch)).results).toEqual([]);

    const deleteRes = await app.request(`http://plugin/sources/${created.source.sourceId}`, { method: "DELETE" });
    expect(deleteRes.status).toBe(200);
    await expect(json(deleteRes)).resolves.toMatchObject({
      ok: true,
      deleted: true,
    });

    const emptySearch = await app.request("http://plugin/sources/search", {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify({ studentId: "self", query: "attention" }),
    });
    expect((await json(emptySearch)).results).toEqual([]);
  });

  it("reindexes an existing source and skips pending sources in search", async () => {
    const app = createApp();
    const ready = await json(await app.request("http://plugin/sources", {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify({
        input: {
          kind: "inline_text",
          filename: "ready.txt",
          content: "ready source has search tokens",
        },
      }),
    }));
    await app.request("http://plugin/sources", {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify({
        parseNow: false,
        input: {
          kind: "inline_text",
          filename: "pending.txt",
          content: "pending source has search tokens",
        },
      }),
    });

    const reindexRes = await app.request(`http://plugin/sources/${ready.source.sourceId}/reindex`, {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify({ studentId: "self" }),
    });
    const reindexed = await json(reindexRes);
    expect(reindexRes.status).toBe(200);
    expect(reindexed).toMatchObject({
      ok: true,
      source: {
        sourceId: ready.source.sourceId,
        status: "ready",
      },
      chunks: expect.any(Array),
    });

    const search = await json(await app.request("http://plugin/sources/search", {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify({ query: "search tokens", limit: 12 }),
    }));
    expect(search.results).toHaveLength(1);
    expect(search.results[0].source.sourceId).toBe(ready.source.sourceId);
  });

  it("parses session files through ctx.getSessionFile and rejects arbitrary file paths", async () => {
    tmpDir = fs.mkdtempSync(path.join(os.tmpdir(), "learnos-sources-session-file-"));
    const uploadedPath = path.join(tmpDir, "uploaded.txt");
    fs.writeFileSync(uploadedPath, "session file source text", "utf-8");
    const getSessionFile = vi.fn(() => ({
      id: "sf_uploaded",
      fileId: "sf_uploaded",
      sessionPath: "/sessions/upload.jsonl",
      filePath: uploadedPath,
      filename: "uploaded.txt",
      mime: "text/plain",
      size: 24,
      status: "available",
    }));
    const app = new Hono();
    registerEducationSourcesRoutes(app, {
      pluginId: "education-core",
      dataDir: path.join(tmpDir, "plugin-data"),
      getSessionFile,
    });

    const sourceRes = await app.request("http://plugin/sources", {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify({
        input: {
          kind: "session_file",
          sessionFileId: "sf_uploaded",
          sessionPath: "/sessions/upload.jsonl",
        },
      }),
    });
    const source = await json(sourceRes);

    expect(sourceRes.status).toBe(200);
    expect(getSessionFile).toHaveBeenCalledWith("sf_uploaded", { sessionPath: "/sessions/upload.jsonl" });
    expect(source.source.file).toMatchObject({
      sessionFileId: "sf_uploaded",
      sessionPath: "/sessions/upload.jsonl",
      filename: "uploaded.txt",
      mime: "text/plain",
    });
    expect(source.source.file.realPath).toBeUndefined();

    const unsafeRes = await app.request("http://plugin/sources", {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify({
        input: {
          kind: "inline_text",
          filePath: uploadedPath,
          content: "do not read this path",
        },
      }),
    });
    expect(unsafeRes.status).toBe(400);
    await expect(json(unsafeRes)).resolves.toMatchObject({
      ok: false,
      error: "invalid_source",
    });
  });
});
