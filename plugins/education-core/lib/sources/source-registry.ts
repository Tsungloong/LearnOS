import fs from "node:fs";
import path from "node:path";
import { atomicWriteSync } from "../atomic-write.ts";
import { assertSafeStudentId } from "../education-ids.ts";
import { assertSafeSourceId, createSourceId } from "./source-ids.ts";
import type {
  LearnOSSourceChunk,
  LearnOSSourceError,
  LearnOSSourceFileRef,
  LearnOSSourceKind,
  LearnOSSourceMetadata,
  LearnOSSourceStats,
  LearnOSSourceStatus,
} from "../../../../shared/learnos-sources.ts";

export interface CreateSourceRecordRequest {
  studentId?: string;
  title?: string;
  tags?: string[];
  kind?: LearnOSSourceKind;
  file?: LearnOSSourceFileRef & { realPath?: string; filePath?: string };
}

export interface SourceStatusPatch {
  status: LearnOSSourceStatus;
  stats?: LearnOSSourceStats;
  error?: LearnOSSourceError | null;
}

const STATUS_ORDER: Record<LearnOSSourceStatus, LearnOSSourceStatus[]> = {
  pending: ["pending", "parsing", "error"],
  parsing: ["parsing", "ready", "error"],
  ready: ["ready", "parsing", "error"],
  error: ["error", "parsing"],
};
const TITLE_MAX = 160;
const TAGS_MAX = 20;
const TAG_MAX = 40;

function compact(value: unknown, fallback = "") {
  const text = String(value ?? "").replace(/\s+/g, " ").trim();
  return text || fallback;
}

function nowIso() {
  return new Date().toISOString();
}

function requireDataDir(ctx: any) {
  const dataDir = typeof ctx?.dataDir === "string" ? ctx.dataDir : "";
  if (!dataDir) throw new Error("source registry requires ctx.dataDir");
  return dataDir;
}

export function sourcesDir(ctx: any, studentId: string) {
  return path.join(requireDataDir(ctx), "students", assertSafeStudentId(studentId), "sources");
}

export function sourceDir(ctx: any, studentId: string, sourceId: string) {
  return path.join(sourcesDir(ctx, studentId), assertSafeSourceId(sourceId));
}

function metadataPath(ctx: any, studentId: string, sourceId: string) {
  return path.join(sourceDir(ctx, studentId, sourceId), "metadata.json");
}

function chunksPath(ctx: any, studentId: string, sourceId: string) {
  return path.join(sourceDir(ctx, studentId, sourceId), "chunks.json");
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

function sanitizeTags(tags: unknown) {
  if (!Array.isArray(tags)) return [];
  if (tags.length > TAGS_MAX) {
    throw Object.assign(new Error("tags must contain 20 items or less"), { status: 422 });
  }
  const sanitized = tags.map((tag) => compact(tag)).filter(Boolean);
  if (sanitized.some((tag) => tag.length > TAG_MAX)) {
    throw Object.assign(new Error("tags must be 40 characters or less"), { status: 422 });
  }
  return [...new Set(sanitized)];
}

export function sanitizeSourceFileRef(file: CreateSourceRecordRequest["file"]): LearnOSSourceFileRef | undefined {
  if (!file || typeof file !== "object") return undefined;
  const out: LearnOSSourceFileRef = {};
  if (file.sessionFileId) out.sessionFileId = String(file.sessionFileId);
  if (file.sessionPath) out.sessionPath = String(file.sessionPath);
  if (file.displayName) out.displayName = String(file.displayName);
  if (file.filename) out.filename = String(file.filename);
  if (file.mime) out.mime = String(file.mime);
  if (file.ext) out.ext = String(file.ext).replace(/^\./, "");
  if (file.size !== undefined) out.size = file.size === null ? null : Number(file.size);
  if (file.sourceKey) out.sourceKey = String(file.sourceKey);
  return Object.keys(out).length ? out : undefined;
}

function defaultTitle(request: CreateSourceRecordRequest) {
  return compact(
    request.title
      || request.file?.displayName
      || request.file?.filename
      || request.file?.sessionFileId,
    "Untitled source",
  );
}

export function createSourceRecord(ctx: any, request: CreateSourceRecordRequest): LearnOSSourceMetadata {
  const studentId = assertSafeStudentId(compact(request.studentId, "self"));
  const sourceId = createSourceId();
  const now = nowIso();
  const title = defaultTitle(request);
  if (title.length > TITLE_MAX) {
    throw Object.assign(new Error("title must be 160 characters or less"), { status: 422 });
  }
  const source: LearnOSSourceMetadata = {
    schemaVersion: 1,
    sourceId,
    studentId,
    title,
    kind: request.kind || "unknown",
    status: "pending",
    tags: sanitizeTags(request.tags),
    createdAt: now,
    updatedAt: now,
    ...(sanitizeSourceFileRef(request.file) ? { file: sanitizeSourceFileRef(request.file) } : {}),
  };
  writeJsonFile(metadataPath(ctx, studentId, sourceId), source);
  return source;
}

export function listSources(ctx: any, studentId: string): LearnOSSourceMetadata[] {
  const safeStudentId = assertSafeStudentId(studentId);
  const dir = sourcesDir(ctx, safeStudentId);
  if (!fs.existsSync(dir)) return [];
  return fs.readdirSync(dir, { withFileTypes: true })
    .filter((entry) => entry.isDirectory())
    .map((entry) => {
      try {
        assertSafeSourceId(entry.name);
        return readSource(ctx, safeStudentId, entry.name);
      } catch {
        return null;
      }
    })
    .filter((source): source is LearnOSSourceMetadata => Boolean(source))
    .sort((left, right) => right.createdAt.localeCompare(left.createdAt) || left.sourceId.localeCompare(right.sourceId));
}

export function readSource(ctx: any, studentId: string, sourceId: string): LearnOSSourceMetadata | null {
  const safeStudentId = assertSafeStudentId(studentId);
  const safeSourceId = assertSafeSourceId(sourceId);
  return readJsonFile(metadataPath(ctx, safeStudentId, safeSourceId), null);
}

function assertTransition(current: LearnOSSourceStatus, next: LearnOSSourceStatus) {
  if (!STATUS_ORDER[current]?.includes(next)) {
    throw new Error(`invalid source status transition: ${current} -> ${next}`);
  }
}

export function writeSourceStatus(ctx: any, source: LearnOSSourceMetadata, statusPatch: SourceStatusPatch): LearnOSSourceMetadata {
  const current = readSource(ctx, source.studentId, source.sourceId) || source;
  assertTransition(current.status, statusPatch.status);
  const now = nowIso();
  const next: LearnOSSourceMetadata = {
    ...current,
    status: statusPatch.status,
    updatedAt: now,
    ...(statusPatch.status === "parsing" ? { parseStartedAt: now } : {}),
    ...(statusPatch.status === "ready" ? { indexedAt: now } : {}),
    ...(statusPatch.stats ? { stats: statusPatch.stats } : {}),
  };
  if (statusPatch.error === null) {
    delete (next as any).error;
  } else if (statusPatch.error) {
    next.error = statusPatch.error;
  }
  writeJsonFile(metadataPath(ctx, next.studentId, next.sourceId), next);
  return next;
}

export function writeSourceChunks(ctx: any, studentId: string, sourceId: string, chunks: LearnOSSourceChunk[]) {
  const safeStudentId = assertSafeStudentId(studentId);
  const safeSourceId = assertSafeSourceId(sourceId);
  const items = Array.isArray(chunks) ? chunks : [];
  writeJsonFile(chunksPath(ctx, safeStudentId, safeSourceId), items);
  return items;
}

export function readSourceChunks(ctx: any, studentId: string, sourceId: string): LearnOSSourceChunk[] {
  const safeStudentId = assertSafeStudentId(studentId);
  const safeSourceId = assertSafeSourceId(sourceId);
  const raw = readJsonFile(chunksPath(ctx, safeStudentId, safeSourceId), []);
  if (Array.isArray(raw)) return raw;
  if (Array.isArray(raw?.items)) return raw.items;
  return [];
}

export function deleteSource(ctx: any, studentId: string, sourceId: string) {
  const dir = sourceDir(ctx, studentId, sourceId);
  const existed = fs.existsSync(dir);
  fs.rmSync(dir, { recursive: true, force: true });
  return existed;
}
