import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { afterEach, describe, expect, it } from "vitest";
import { Hono } from "hono";
import registerEducationNotesRoutes from "../plugins/education-core/routes/notes.ts";

describe("education notes routes", () => {
  let tmpDir = "";

  afterEach(() => {
    if (tmpDir) fs.rmSync(tmpDir, { recursive: true, force: true });
    tmpDir = "";
  });

  function createApp() {
    tmpDir = fs.mkdtempSync(path.join(os.tmpdir(), "learnos-notes-route-"));
    const app = new Hono();
    registerEducationNotesRoutes(app, {
      pluginId: "education-core",
      dataDir: tmpDir,
    });
    return app;
  }

  async function json(res: Response) {
    return res.json() as Promise<any>;
  }

  it("creates folders and notes, updates notes, and cascades folder deletion", async () => {
    const app = createApp();

    const folderRes = await app.request("http://plugin/note-folders", {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify({ studentId: "self", name: "Workshop" }),
    });
    const folder = await json(folderRes);
    expect(folderRes.status).toBe(200);
    expect(folder.folder.folderId).toMatch(/^nf_[a-f0-9]{16,32}$/);

    const noteRes = await app.request("http://plugin/notes", {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify({
        studentId: "self",
        folderId: folder.folder.folderId,
        title: "QKV",
        content: "Query key value",
        type: "general",
      }),
    });
    const note = await json(noteRes);
    expect(noteRes.status).toBe(200);
    expect(note.note.noteId).toMatch(/^note_[a-f0-9]{16,32}$/);
    expect(JSON.stringify(note)).not.toContain(tmpDir);

    const patchRes = await app.request(`http://plugin/notes/${note.note.noteId}`, {
      method: "PATCH",
      headers: { "content-type": "application/json" },
      body: JSON.stringify({ studentId: "self", title: "Updated", type: "quiz" }),
    });
    expect(patchRes.status).toBe(200);
    await expect(json(patchRes)).resolves.toMatchObject({
      ok: true,
      note: { noteId: note.note.noteId, title: "Updated", type: "quiz" },
    });

    const deleteFolderRes = await app.request(
      `http://plugin/note-folders/${folder.folder.folderId}?studentId=self`,
      { method: "DELETE" },
    );
    expect(deleteFolderRes.status).toBe(200);

    const listRes = await app.request("http://plugin/notes?studentId=self");
    const list = await json(listRes);
    expect(list).toMatchObject({
      ok: true,
      folders: [],
      notes: [expect.objectContaining({ noteId: note.note.noteId, folderId: null })],
    });
  });

  it("deletes notes and validates unsafe ids", async () => {
    const app = createApp();
    const created = await json(await app.request("http://plugin/notes", {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify({ title: "Delete me", content: "Body" }),
    }));

    const badRes = await app.request("http://plugin/notes/..%2Fbad", { method: "DELETE" });
    expect(badRes.status).toBe(400);

    const deleteRes = await app.request(`http://plugin/notes/${created.note.noteId}`, { method: "DELETE" });
    expect(deleteRes.status).toBe(200);
    await expect(json(deleteRes)).resolves.toMatchObject({
      ok: true,
      deleted: true,
    });
  });

  it("returns 422 for note contract limit violations", async () => {
    const app = createApp();

    const titleRes = await app.request("http://plugin/notes", {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify({ title: "x".repeat(161), content: "Body" }),
    });
    expect(titleRes.status).toBe(422);

    const contentRes = await app.request("http://plugin/notes", {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify({ title: "Big", content: "x".repeat(200001) }),
    });
    expect(contentRes.status).toBe(422);
  });
});
