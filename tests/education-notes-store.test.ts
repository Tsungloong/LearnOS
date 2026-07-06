import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { afterEach, describe, expect, it } from "vitest";
import {
  createNote,
  createNoteFolder,
  deleteNote,
  deleteNoteFolder,
  listNoteFolders,
  listNotes,
  readNote,
  updateNote,
} from "../plugins/education-core/lib/notes/note-store.ts";

describe("education note store", () => {
  let tmpDir = "";

  afterEach(() => {
    if (tmpDir) fs.rmSync(tmpDir, { recursive: true, force: true });
    tmpDir = "";
  });

  function ctx() {
    tmpDir = fs.mkdtempSync(path.join(os.tmpdir(), "learnos-notes-store-"));
    return { dataDir: tmpDir };
  }

  it("persists folders and notes without exposing storage paths", () => {
    const storeCtx = ctx();
    const folder = createNoteFolder(storeCtx, {
      studentId: "self",
      name: "Transformer",
    });
    const note = createNote(storeCtx, {
      studentId: "self",
      folderId: folder.folderId,
      title: "QKV",
      content: "Query key value attention",
      type: "general",
      tag: "attention",
    });

    expect(folder.folderId).toMatch(/^nf_[a-f0-9]{16,32}$/);
    expect(note.noteId).toMatch(/^note_[a-f0-9]{16,32}$/);
    expect(JSON.stringify(note)).not.toContain(tmpDir);
    expect(listNoteFolders(storeCtx, "self")).toEqual([folder]);
    expect(listNotes(storeCtx, "self")).toEqual([note]);
    expect(readNote(storeCtx, "self", note.noteId)).toEqual(note);
  });

  it("updates notes and clears folderId when deleting a folder", () => {
    const storeCtx = ctx();
    const folder = createNoteFolder(storeCtx, { name: "Cards" });
    const note = createNote(storeCtx, {
      folderId: folder.folderId,
      title: "Original",
      content: "Body",
    });

    const updated = updateNote(storeCtx, "self", note.noteId, {
      title: "Updated",
      content: "New body",
      type: "quiz",
    });
    expect(updated).toMatchObject({
      noteId: note.noteId,
      title: "Updated",
      content: "New body",
      type: "quiz",
      folderId: folder.folderId,
    });

    expect(deleteNoteFolder(storeCtx, "self", folder.folderId)).toBe(true);
    expect(listNoteFolders(storeCtx, "self")).toEqual([]);
    expect(readNote(storeCtx, "self", note.noteId)?.folderId).toBeNull();
  });

  it("deletes notes and rejects unsafe ids", () => {
    const storeCtx = ctx();
    const note = createNote(storeCtx, { title: "Delete me", content: "Body" });

    expect(deleteNote(storeCtx, "self", note.noteId)).toBe(true);
    expect(readNote(storeCtx, "self", note.noteId)).toBeNull();
    expect(deleteNote(storeCtx, "self", note.noteId)).toBe(false);
    expect(() => readNote(storeCtx, "self", "../bad")).toThrow("noteId must be a safe note id");
  });

  it("enforces title, content, folder depth, and note count limits", () => {
    const storeCtx = ctx();

    expect(() => createNote(storeCtx, { title: "x".repeat(161), content: "Body" }))
      .toThrow("title must be 160 characters or less");
    expect(() => createNote(storeCtx, { title: "Body", content: "x".repeat(200001) }))
      .toThrow("content must be 200000 characters or less");

    let parentId: string | null = null;
    for (let i = 0; i < 5; i += 1) {
      parentId = createNoteFolder(storeCtx, { name: `L${i}`, parentId }).folderId;
    }
    expect(() => createNoteFolder(storeCtx, { name: "Too deep", parentId }))
      .toThrow("folder depth must be 5 or less");

    for (let i = 0; i < 2000; i += 1) {
      createNote(storeCtx, { title: `N${i}`, content: "Body" });
    }
    expect(() => createNote(storeCtx, { title: "Overflow", content: "Body" }))
      .toThrow("notes limit exceeded");
  }, 20_000);
});
