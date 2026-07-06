import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { afterEach, describe, expect, it } from "vitest";
import { Hono } from "hono";
import registerEducationSourcesRoutes from "../plugins/education-core/routes/sources.ts";
import registerLearnOSRoutes from "../plugins/education-core/routes/learnos.ts";

describe("education sources e2e", () => {
  let dataDir = "";

  afterEach(() => {
    if (dataDir) fs.rmSync(dataDir, { recursive: true, force: true });
    dataDir = "";
  });

  function createApp() {
    dataDir = fs.mkdtempSync(path.join(os.tmpdir(), "learnos-sources-e2e-"));
    const requests: any[] = [];
    const app = new Hono();
    const ctx = {
      pluginId: "education-core",
      dataDir,
      bus: {
        request: async (type: string, payload: any) => {
          requests.push({ type, payload });
          return { ok: true, registered: true };
        },
      },
    };
    registerEducationSourcesRoutes(app, ctx);
    registerLearnOSRoutes(app, ctx);
    return { app, requests };
  }

  async function json(res: Response) {
    return res.json() as Promise<any>;
  }

  it("runs create, search, turn, review, delete, and reindex with source refs", async () => {
    const { app, requests } = createApp();

    const created = await json(await app.request("http://plugin/sources", {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify({
        studentId: "self",
        title: "Course Grounded Attention",
        tags: ["course", "note"],
        input: {
          kind: "inline_text",
          filename: "attention.md",
          mediaType: "text/markdown",
          content: "# Attention\nQuery key value attention uses keys to score relevant tokens.\n\n## Notes\nCourse note grounding keeps explanations tied to selected materials.",
        },
      }),
    }));

    expect(created.source.status).toBe("ready");
    const sourceId = created.source.sourceId;
    const firstIndexedAt = created.source.indexedAt;
    const firstChunkIds = created.chunks.map((chunk: any) => chunk.chunkId);

    await app.request("http://plugin/sources", {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify({
        studentId: "self",
        title: "Broken Source",
        input: {
          kind: "inline_text",
          filename: "broken.bin",
          content: "query key value should not be searchable",
        },
      }),
    });

    const search = await json(await app.request("http://plugin/sources/search", {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify({
        studentId: "self",
        query: "query key value attention",
        limit: 6,
      }),
    }));

    expect(search.results).toHaveLength(1);
    expect(search.results[0].source.sourceId).toBe(sourceId);
    expect(search.results[0].source.status).toBe("ready");
    expect(search.results[0].source.file.realPath).toBeUndefined();

    const turn = await json(await app.request("http://plugin/learnos/turn", {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify({
        studentId: "self",
        message: "Explain query key value attention from the course note.",
        topic: "Attention",
        resourceGateMode: "strict_review",
        repeatedConfusionCount: 2,
        recentOfferCount: 0,
        evidenceCount: 2,
        sessionPath: "/sessions/source-e2e.jsonl",
        sourceIds: [sourceId],
      }),
    }));

    expect(turn.result.sourceContext).toMatchObject({
      sourceIds: [sourceId],
      injected: true,
      refs: expect.arrayContaining([expect.objectContaining({ sourceId, title: "Course Grounded Attention" })]),
    });
    expect(requests).toHaveLength(1);

    const review = await json(await app.request("http://plugin/learnos/review", {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify({
        title: "Attention micro practice",
        difficulty: "fit",
        hallucinationRisk: "low",
        overloadRisk: "low",
        sourceRefs: turn.result.sourceContext.refs.map((ref: any) => ({
          ...ref,
          grounding: "course",
        })),
      }),
    }));
    expect(review.review.status).toBe("pass");

    const reindexed = await json(await app.request(`http://plugin/sources/${sourceId}/reindex`, {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify({ studentId: "self" }),
    }));
    expect(reindexed.source.sourceId).toBe(sourceId);
    expect(Date.parse(reindexed.source.indexedAt)).toBeGreaterThanOrEqual(Date.parse(firstIndexedAt));
    expect(reindexed.chunks.map((chunk: any) => chunk.chunkId)).toEqual(firstChunkIds);

    await app.request(`http://plugin/sources/${sourceId}`, { method: "DELETE" });
    const deletedSearch = await json(await app.request("http://plugin/sources/search", {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify({ studentId: "self", query: "query key value" }),
    }));
    expect(deletedSearch.results).toEqual([]);
  });
});
