import { randomBytes } from "node:crypto";
import fs from "node:fs";
import path from "node:path";
import { atomicWriteSync } from "../atomic-write.ts";
import { assertSafeStudentId } from "../education-ids.ts";
import { assertSafeSourceId } from "../sources/source-ids.ts";
import type {
  CreateLearnOSNoteRequest,
  LearnOSNote,
  LearnOSNoteFolder,
  LearnOSNoteFolderId,
  LearnOSNoteId,
  LearnOSNoteType,
  UpdateLearnOSNoteRequest,
} from "../../../../shared/learnos-notes.ts";

const TITLE_MAX = 160;
const CONTENT_MAX = 200000;
const FOLDER_DEPTH_MAX = 5;
const NOTES_MAX = 2000;

export class LearnOSNoteValidationError extends Error {
  status = 422;
}

export interface CreateNoteFolderRequest {
  studentId?: string;
  name: string;
  parentId?: LearnOSNoteFolderId | null;
}

function nowIso() {
  return new Date().toISOString();
}

function compact(value: unknown, fallback = "") {
  const text = String(value ?? "").replace(/\s+/g, " ").trim();
  return text || fallback;
}

function requireDataDir(ctx: any) {
  const dataDir = typeof ctx?.dataDir === "string" ? ctx.dataDir : "";
  if (!dataDir) throw new Error("note store requires ctx.dataDir");
  return dataDir;
}

export function createNoteId(): LearnOSNoteId {
  return `note_${randomBytes(12).toString("hex")}`;
}

export function createNoteFolderId(): LearnOSNoteFolderId {
  return `nf_${randomBytes(12).toString("hex")}`;
}

export function assertSafeNoteId(noteId: string): LearnOSNoteId {
  if (!/^note_[a-f0-9]{16,32}$/.test(noteId)) {
    throw new Error("noteId must be a safe note id");
  }
  return noteId;
}

export function assertSafeNoteFolderId(folderId: string): LearnOSNoteFolderId {
  if (!/^nf_[a-f0-9]{16,32}$/.test(folderId)) {
    throw new Error("folderId must be a safe note folder id");
  }
  return folderId;
}

export function notesRootDir(ctx: any, studentId: string) {
  return path.join(requireDataDir(ctx), "students", assertSafeStudentId(studentId), "notes");
}

function notesDataDir(ctx: any, studentId: string) {
  return path.join(notesRootDir(ctx, studentId), "notes");
}

function foldersPath(ctx: any, studentId: string) {
  return path.join(notesRootDir(ctx, studentId), "folders.json");
}

function notePath(ctx: any, studentId: string, noteId: string) {
  return path.join(notesDataDir(ctx, studentId), `${assertSafeNoteId(noteId)}.json`);
}

function readJsonFile(filePath: string, fallback: any) {
  try {
    return JSON.parse(fs.readFileSync(filePath, "utf-8"));
  } catch (error: any) {
    if (error?.code === "ENOENT") return fallback;
    throw error;
  }
}

function writeJsonFile(filePath: string, value: unknown) {
  fs.mkdirSync(path.dirname(filePath), { recursive: true });
  atomicWriteSync(filePath, `${JSON.stringify(value, null, 2)}\n`);
}

function validation(message: string): never {
  throw new LearnOSNoteValidationError(message);
}

function validateTitle(title: string) {
  if (title.length > TITLE_MAX) validation("title must be 160 characters or less");
}

function validateContent(content: string) {
  if (content.length > CONTENT_MAX) validation("content must be 200000 characters or less");
}

function validNoteType(value: unknown): value is LearnOSNoteType {
  return value === "general" || value === "quiz" || value === "analogy" || value === "practical";
}

function sanitizeNoteType(value: unknown): LearnOSNoteType {
  return validNoteType(value) ? value : "general";
}

function sanitizeSourceRefs(sourceRefs: unknown) {
  if (!Array.isArray(sourceRefs)) return undefined;
  return sourceRefs.map((ref) => {
    if (!ref || typeof ref !== "object") validation("sourceRefs must be objects");
    const next = { ...(ref as Record<string, unknown>) } as any;
    next.sourceId = assertSafeSourceId(String(next.sourceId));
    return next;
  });
}

function readFolders(ctx: any, studentId: string): LearnOSNoteFolder[] {
  const raw = readJsonFile(foldersPath(ctx, studentId), []);
  return Array.isArray(raw) ? raw : [];
}

function writeFolders(ctx: any, studentId: string, folders: LearnOSNoteFolder[]) {
  writeJsonFile(foldersPath(ctx, studentId), folders);
}

function normalizeStudentId(value: unknown) {
  return assertSafeStudentId(compact(value, "self"));
}

function normalizeFolderId(folderId: unknown): LearnOSNoteFolderId | null {
  if (folderId === undefined || folderId === null || folderId === "") return null;
  return assertSafeNoteFolderId(String(folderId));
}

function assertFolderExists(ctx: any, studentId: string, folderId: LearnOSNoteFolderId | null) {
  if (!folderId) return;
  if (!readFolders(ctx, studentId).some((folder) => folder.folderId === folderId)) {
    validation("folder not found");
  }
}

function folderDepth(folders: LearnOSNoteFolder[], folderId: LearnOSNoteFolderId | null) {
  let depth = 0;
  let current = folderId;
  const seen = new Set<string>();
  while (current) {
    if (seen.has(current)) validation("folder cycle detected");
    seen.add(current);
    const folder = folders.find((item) => item.folderId === current);
    if (!folder) validation("folder not found");
    depth += 1;
    current = folder.parentId;
  }
  return depth;
}

export function listNoteFolders(ctx: any, studentId = "self"): LearnOSNoteFolder[] {
  const safeStudentId = assertSafeStudentId(studentId);
  return readFolders(ctx, safeStudentId)
    .sort((left, right) => left.createdAt.localeCompare(right.createdAt) || left.folderId.localeCompare(right.folderId));
}

export function listNotes(ctx: any, studentId = "self"): LearnOSNote[] {
  const safeStudentId = assertSafeStudentId(studentId);
  const dir = notesDataDir(ctx, safeStudentId);
  if (!fs.existsSync(dir)) return [];
  return fs.readdirSync(dir, { withFileTypes: true })
    .filter((entry) => entry.isFile() && entry.name.endsWith(".json"))
    .map((entry) => {
      try {
        const noteId = assertSafeNoteId(entry.name.slice(0, -5));
        return readNote(ctx, safeStudentId, noteId);
      } catch {
        return null;
      }
    })
    .filter((note): note is LearnOSNote => Boolean(note))
    .sort((left, right) => right.createdAt.localeCompare(left.createdAt) || left.noteId.localeCompare(right.noteId));
}

export function readNote(ctx: any, studentId: string, noteId: string): LearnOSNote | null {
  const safeStudentId = assertSafeStudentId(studentId);
  const safeNoteId = assertSafeNoteId(noteId);
  return readJsonFile(notePath(ctx, safeStudentId, safeNoteId), null);
}

export function createNoteFolder(ctx: any, request: CreateNoteFolderRequest): LearnOSNoteFolder {
  const studentId = normalizeStudentId(request.studentId);
  const parentId = normalizeFolderId(request.parentId);
  const folders = readFolders(ctx, studentId);
  if (folderDepth(folders, parentId) + 1 > FOLDER_DEPTH_MAX) {
    validation("folder depth must be 5 or less");
  }
  const now = nowIso();
  const folder: LearnOSNoteFolder = {
    schemaVersion: 1,
    folderId: createNoteFolderId(),
    studentId,
    name: compact(request.name, "Untitled folder").slice(0, TITLE_MAX),
    parentId,
    createdAt: now,
    updatedAt: now,
  };
  writeFolders(ctx, studentId, [...folders, folder]);
  return folder;
}

export function deleteNoteFolder(ctx: any, studentId: string, folderId: string) {
  const safeStudentId = assertSafeStudentId(studentId);
  const safeFolderId = assertSafeNoteFolderId(folderId);
  const folders = readFolders(ctx, safeStudentId);
  const existed = folders.some((folder) => folder.folderId === safeFolderId);
  if (!existed) return false;
  const now = nowIso();
  writeFolders(
    ctx,
    safeStudentId,
    folders
      .filter((folder) => folder.folderId !== safeFolderId)
      .map((folder) => folder.parentId === safeFolderId ? { ...folder, parentId: null, updatedAt: now } : folder),
  );
  for (const note of listNotes(ctx, safeStudentId)) {
    if (note.folderId === safeFolderId) {
      writeJsonFile(notePath(ctx, safeStudentId, note.noteId), { ...note, folderId: null, updatedAt: now });
    }
  }
  return true;
}

export function createNote(ctx: any, request: CreateLearnOSNoteRequest): LearnOSNote {
  const studentId = normalizeStudentId(request.studentId);
  const dir = notesDataDir(ctx, studentId);
  const noteCount = fs.existsSync(dir)
    ? fs.readdirSync(dir, { withFileTypes: true }).filter((entry) => entry.isFile() && entry.name.endsWith(".json")).length
    : 0;
  if (noteCount >= NOTES_MAX) validation("notes limit exceeded");
  const title = compact(request.title, "Untitled note");
  const content = String(request.content ?? "");
  validateTitle(title);
  validateContent(content);
  const folderId = normalizeFolderId(request.folderId);
  assertFolderExists(ctx, studentId, folderId);
  const now = nowIso();
  const note: LearnOSNote = {
    schemaVersion: 1,
    noteId: createNoteId(),
    studentId,
    folderId,
    title,
    content,
    type: sanitizeNoteType(request.type),
    ...(compact(request.tag) ? { tag: compact(request.tag) } : {}),
    ...(typeof request.mermaid === "string" && request.mermaid ? { mermaid: request.mermaid } : {}),
    ...(sanitizeSourceRefs(request.sourceRefs) ? { sourceRefs: sanitizeSourceRefs(request.sourceRefs) } : {}),
    createdAt: now,
    updatedAt: now,
  };
  writeJsonFile(notePath(ctx, studentId, note.noteId), note);
  return note;
}

export function updateNote(ctx: any, studentId: string, noteId: string, patch: UpdateLearnOSNoteRequest): LearnOSNote | null {
  const safeStudentId = assertSafeStudentId(studentId);
  const current = readNote(ctx, safeStudentId, noteId);
  if (!current) return null;
  const nextTitle = patch.title === undefined ? current.title : compact(patch.title, current.title);
  const nextContent = patch.content === undefined ? current.content : String(patch.content);
  validateTitle(nextTitle);
  validateContent(nextContent);
  const nextFolderId = patch.folderId === undefined ? current.folderId : normalizeFolderId(patch.folderId);
  assertFolderExists(ctx, safeStudentId, nextFolderId);
  const next: LearnOSNote = {
    ...current,
    title: nextTitle,
    content: nextContent,
    type: patch.type === undefined ? current.type : sanitizeNoteType(patch.type),
    folderId: nextFolderId,
    updatedAt: nowIso(),
  };
  if (patch.tag !== undefined) {
    const tag = compact(patch.tag);
    if (tag) next.tag = tag;
    else delete (next as any).tag;
  }
  if (patch.mermaid !== undefined) {
    if (patch.mermaid) next.mermaid = String(patch.mermaid);
    else delete (next as any).mermaid;
  }
  writeJsonFile(notePath(ctx, safeStudentId, next.noteId), next);
  return next;
}

export function deleteNote(ctx: any, studentId: string, noteId: string) {
  const safeStudentId = assertSafeStudentId(studentId);
  const safeNoteId = assertSafeNoteId(noteId);
  const filePath = notePath(ctx, safeStudentId, safeNoteId);
  const existed = fs.existsSync(filePath);
  fs.rmSync(filePath, { force: true });
  return existed;
}
