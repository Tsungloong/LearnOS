import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { afterEach, describe, expect, it } from "vitest";
import { Hono } from "hono";
import registerEducationArtifactsRoutes from "../plugins/education-core/routes/artifacts.ts";

describe("education artifacts routes", () => {
  let tmpDir = "";

  afterEach(() => {
    if (tmpDir) fs.rmSync(tmpDir, { recursive: true, force: true });
    tmpDir = "";
  });

  function createApp() {
    tmpDir = fs.mkdtempSync(path.join(os.tmpdir(), "learnos-artifacts-route-"));
    const app = new Hono();
    registerEducationArtifactsRoutes(app, {
      pluginId: "education-core",
      dataDir: tmpDir,
    });
    return app;
  }

  async function json(res: Response) {
    return res.json() as Promise<any>;
  }

  it("creates, lists, and deletes artifacts without leaking real paths", async () => {
    const app = createApp();

    const createRes = await app.request("http://plugin/artifacts", {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify({
        studentId: "self",
        kind: "summary",
        title: "Attention summary",
        payload: { text: "QKV summary" },
        sourceIds: ["src_aaaaaaaaaaaaaaaa"],
      }),
    });
    const created = await json(createRes);

    expect(createRes.status).toBe(200);
    expect(created).toMatchObject({
      ok: true,
      studentId: "self",
      artifact: {
        kind: "summary",
        title: "Attention summary",
        payload: { text: "QKV summary" },
      },
    });
    expect(created.artifact.artifactId).toMatch(/^art_[a-f0-9]{16,32}$/);
    expect(JSON.stringify(created)).not.toContain(tmpDir);

    const listRes = await app.request("http://plugin/artifacts?studentId=self");
    expect(listRes.status).toBe(200);
    await expect(json(listRes)).resolves.toMatchObject({
      ok: true,
      items: [expect.objectContaining({ artifactId: created.artifact.artifactId })],
    });

    const deleteRes = await app.request(
      `http://plugin/artifacts/${created.artifact.artifactId}?studentId=self`,
      { method: "DELETE" },
    );
    expect(deleteRes.status).toBe(200);
    await expect(json(deleteRes)).resolves.toMatchObject({
      ok: true,
      deleted: true,
    });
  });

  it("returns 422 for artifact contract limit violations", async () => {
    const app = createApp();

    const titleRes = await app.request("http://plugin/artifacts", {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify({
        kind: "summary",
        title: "x".repeat(161),
        payload: {},
      }),
    });
    expect(titleRes.status).toBe(422);

    const payloadRes = await app.request("http://plugin/artifacts", {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify({
        kind: "summary",
        title: "Big",
        payload: { text: "x".repeat(200001) },
      }),
    });
    expect(payloadRes.status).toBe(422);
  });
});
