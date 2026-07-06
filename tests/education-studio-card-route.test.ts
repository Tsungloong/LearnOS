import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { afterEach, describe, expect, it, vi } from "vitest";
import { Hono } from "hono";
import registerEducationSourcesRoutes from "../plugins/education-core/routes/sources.ts";
import registerEducationStudioCardRoutes from "../plugins/education-core/routes/studio-card.ts";

describe("education studio-card route", () => {
  let tmpDir = "";

  afterEach(() => {
    if (tmpDir) fs.rmSync(tmpDir, { recursive: true, force: true });
    tmpDir = "";
  });

  function createApp(extraCtx: Record<string, any> = {}) {
    tmpDir = fs.mkdtempSync(path.join(os.tmpdir(), "learnos-studio-card-route-"));
    const app = new Hono();
    const ctx = {
      pluginId: "education-core",
      dataDir: tmpDir,
      model: {
        sample: vi.fn().mockResolvedValue({
          text: JSON.stringify({
            title: "Attention self-check",
            content: "Explain how Query and Key decide relevance from the selected note.",
          }),
        }),
      },
      ...extraCtx,
    };
    registerEducationSourcesRoutes(app, ctx);
    registerEducationStudioCardRoutes(app, ctx);
    return { app, ctx };
  }

  async function createReadySource(app: Hono) {
    const res = await app.request("http://plugin/sources", {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify({
        studentId: "self",
        title: "Attention Notes",
        input: {
          kind: "inline_text",
          filename: "attention.md",
          mediaType: "text/markdown",
          content: "QKV attention connects tokens. Query and Key decide relevance.",
        },
      }),
    });
    return res.json() as Promise<any>;
  }

  it("generates a studio card from selected source chunks and notes", async () => {
    const { app, ctx } = createApp();
    const source = await createReadySource(app);

    const res = await app.request("http://plugin/studio-card", {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify({
        kind: "quiz",
        sourceIds: [source.source.sourceId],
        noteIds: ["note_1"],
        notes: [{ noteId: "note_1", title: "My note", content: "Focus on QK relevance." }],
      }),
    });
    const body = await res.json();

    expect(res.status).toBe(200);
    expect(ctx.model.sample).toHaveBeenCalledOnce();
    expect(ctx.model.sample.mock.calls[0][0].messages[1].content).toContain("QKV attention connects tokens");
    expect(ctx.model.sample.mock.calls[0][0].messages[1].content).toContain("Focus on QK relevance");
    expect(body).toMatchObject({
      ok: true,
      card: {
        title: "Attention self-check",
        content: "Explain how Query and Key decide relevance from the selected note.",
      },
    });
  });

  it("returns 503 without fallback content when model sampling fails", async () => {
    const { app } = createApp({ model: { sample: vi.fn().mockRejectedValue(new Error("model down")) } });
    const source = await createReadySource(app);

    const res = await app.request("http://plugin/studio-card", {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify({ kind: "analogy", sourceIds: [source.source.sourceId] }),
    });

    expect(res.status).toBe(503);
    await expect(res.json()).resolves.toMatchObject({
      ok: false,
      error: expect.stringContaining("model down"),
    });
  });
});
