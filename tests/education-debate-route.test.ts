import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { afterEach, describe, expect, it, vi } from "vitest";
import { Hono } from "hono";
import registerEducationDebateRoutes from "../plugins/education-core/routes/debate.ts";
import registerEducationSourcesRoutes from "../plugins/education-core/routes/sources.ts";
import { listArtifacts } from "../plugins/education-core/lib/artifacts/artifact-store.ts";

describe("education debate route", () => {
  let tmpDir = "";

  afterEach(() => {
    if (tmpDir) fs.rmSync(tmpDir, { recursive: true, force: true });
    tmpDir = "";
  });

  function createApp(extraCtx: Record<string, any> = {}) {
    tmpDir = fs.mkdtempSync(path.join(os.tmpdir(), "learnos-debate-route-"));
    const app = new Hono();
    const ctx = {
      pluginId: "education-core",
      pluginDir: path.resolve("plugins", "education-core"),
      dataDir: tmpDir,
      model: {
        sample: vi.fn()
          .mockResolvedValueOnce({ text: "岚认为注意力机制把 Query 与 Key 匹配，因为材料说 QKV attention connects tokens。" })
          .mockResolvedValueOnce({ text: "隅质疑：材料只说 connects tokens，未证明所有上下文都适用，应限定边界。" }),
      },
      ...extraCtx,
    };
    registerEducationSourcesRoutes(app, ctx);
    registerEducationDebateRoutes(app, ctx);
    return { app, ctx };
  }

  async function json(res: Response) {
    return res.json() as Promise<any>;
  }

  async function createReadySource(app: Hono) {
    const res = await app.request("http://plugin/sources", {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify({
        studentId: "self",
        title: "Attention basics",
        input: {
          kind: "inline_text",
          filename: "attention.md",
          mediaType: "text/markdown",
          content: "# Attention\nQKV attention connects tokens. Query and Key decide relevance.\n\n## Limit\nAttention still needs positional signals.",
        },
      }),
    });
    return json(res);
  }

  it("generates one lan-yu debate round and stores a debate artifact", async () => {
    const { app, ctx } = createApp();
    const source = await createReadySource(app);

    const res = await app.request("http://plugin/debate", {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify({
        studentId: "self",
        topic: "attention",
        sourceIds: [source.source.sourceId],
      }),
    });
    const body = await json(res);

    expect(res.status).toBe(200);
    expect(ctx.model.sample).toHaveBeenCalledTimes(2);
    expect(body).toMatchObject({
      ok: true,
      artifact: {
        kind: "debate",
        title: "attention",
        payload: {
          topic: "attention",
          rounds: [
            { role: "lan", text: expect.stringContaining("QKV attention connects tokens") },
            { role: "yu", text: expect.stringContaining("connects tokens") },
          ],
          sourceRefs: expect.any(Array),
        },
      },
    });
    expect(body.artifact.sourceIds).toEqual([source.source.sourceId]);
    expect(listArtifacts(ctx, "self")).toHaveLength(1);
  });

  it("returns 422 when selected sources have no ready chunks", async () => {
    const { app } = createApp();

    const res = await app.request("http://plugin/debate", {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify({
        sourceIds: ["src_aaaaaaaaaaaaaaaa"],
        topic: "missing",
      }),
    });

    expect(res.status).toBe(422);
    await expect(json(res)).resolves.toMatchObject({
      ok: false,
      error: "no_ready_sources",
    });
  });

  it("returns 503 and does not store an artifact when model sampling fails", async () => {
    const failingSample = vi.fn().mockRejectedValue(new Error("model unavailable"));
    const { app, ctx } = createApp({ model: { sample: failingSample } });
    const source = await createReadySource(app);

    const res = await app.request("http://plugin/debate", {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify({
        topic: "attention",
        sourceIds: [source.source.sourceId],
      }),
    });

    expect(res.status).toBe(503);
    await expect(json(res)).resolves.toMatchObject({
      ok: false,
      error: expect.stringContaining("model unavailable"),
    });
    expect(listArtifacts(ctx, "self")).toHaveLength(0);
  });
});
