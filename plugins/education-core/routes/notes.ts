import { assertSafeStudentId } from "../lib/education-ids.ts";
import {
  createNote,
  createNoteFolder,
  deleteNote,
  deleteNoteFolder,
  listNoteFolders,
  listNotes,
  updateNote,
} from "../lib/notes/note-store.ts";

function asRecord(value: unknown): Record<string, any> {
  return value && typeof value === "object" && !Array.isArray(value) ? value as Record<string, any> : {};
}

function compact(value: unknown, fallback = "") {
  const text = String(value ?? "").replace(/\s+/g, " ").trim();
  return text || fallback;
}

async function readBody(c: any) {
  try {
    return asRecord(await c.req.json());
  } catch {
    return {};
  }
}

function requireStudentId(c: any, value: unknown) {
  try {
    return { ok: true as const, studentId: assertSafeStudentId(compact(value, "self")) };
  } catch (error: any) {
    return { ok: false as const, error: c.json({ ok: false, error: error?.message || "invalid studentId" }, 400) };
  }
}

function errorResponse(c: any, error: any) {
  const status = error?.status === 422 ? 422 : 400;
  return c.json({ ok: false, error: error?.message || "invalid note request" }, status);
}

export default function registerEducationNotesRoutes(app: any, ctx: any) {
  app.get("/notes", (c: any) => {
    const parsed = requireStudentId(c, c.req.query("studentId"));
    if (!parsed.ok) return parsed.error;
    return c.json({
      ok: true,
      studentId: parsed.studentId,
      folders: listNoteFolders(ctx, parsed.studentId),
      notes: listNotes(ctx, parsed.studentId),
    });
  });

  app.post("/notes", async (c: any) => {
    const body = await readBody(c);
    try {
      const note = createNote(ctx, body as any);
      return c.json({ ok: true, studentId: note.studentId, note });
    } catch (error: any) {
      return errorResponse(c, error);
    }
  });

  app.patch("/notes/:noteId", async (c: any) => {
    const body = await readBody(c);
    const parsed = requireStudentId(c, body.studentId);
    if (!parsed.ok) return parsed.error;
    try {
      const note = updateNote(ctx, parsed.studentId, c.req.param("noteId"), body as any);
      if (!note) return c.json({ ok: false, error: "note_not_found" }, 404);
      return c.json({ ok: true, studentId: parsed.studentId, note });
    } catch (error: any) {
      return errorResponse(c, error);
    }
  });

  app.delete("/notes/:noteId", (c: any) => {
    const parsed = requireStudentId(c, c.req.query("studentId"));
    if (!parsed.ok) return parsed.error;
    try {
      const noteId = c.req.param("noteId");
      return c.json({
        ok: true,
        studentId: parsed.studentId,
        noteId,
        deleted: deleteNote(ctx, parsed.studentId, noteId),
      });
    } catch (error: any) {
      return c.json({ ok: false, error: error?.message || "invalid noteId" }, 400);
    }
  });

  app.post("/note-folders", async (c: any) => {
    const body = await readBody(c);
    try {
      const folder = createNoteFolder(ctx, body as any);
      return c.json({ ok: true, studentId: folder.studentId, folder });
    } catch (error: any) {
      return errorResponse(c, error);
    }
  });

  app.delete("/note-folders/:folderId", (c: any) => {
    const parsed = requireStudentId(c, c.req.query("studentId"));
    if (!parsed.ok) return parsed.error;
    try {
      const folderId = c.req.param("folderId");
      return c.json({
        ok: true,
        studentId: parsed.studentId,
        folderId,
        deleted: deleteNoteFolder(ctx, parsed.studentId, folderId),
      });
    } catch (error: any) {
      return c.json({ ok: false, error: error?.message || "invalid folderId" }, 400);
    }
  });
}
