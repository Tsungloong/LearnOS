import { randomBytes } from "node:crypto";
import fs from "node:fs";
import path from "node:path";
import { atomicWriteSync } from "../atomic-write.ts";
import { assertSafeStudentId } from "../education-ids.ts";
import { assertSafeSourceId } from "../sources/source-ids.ts";
import type {
  CreateLearnOSArtifactRequest,
  LearnOSArtifact,
  LearnOSArtifactId,
  LearnOSArtifactKind,
} from "../../../../shared/learnos-notes.ts";

const TITLE_MAX = 160;
const PAYLOAD_MAX = 200000;
const ARTIFACTS_MAX = 1000;

export class LearnOSArtifactValidationError extends Error {
  status = 422;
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
  if (!dataDir) throw new Error("artifact store requires ctx.dataDir");
  return dataDir;
}

export function createArtifactId(): LearnOSArtifactId {
  return `art_${randomBytes(12).toString("hex")}`;
}

export function assertSafeArtifactId(artifactId: string): LearnOSArtifactId {
  if (!/^art_[a-f0-9]{16,32}$/.test(artifactId)) {
    throw new Error("artifactId must be a safe artifact id");
  }
  return artifactId;
}

export function artifactsDir(ctx: any, studentId: string) {
  return path.join(requireDataDir(ctx), "students", assertSafeStudentId(studentId), "artifacts");
}

function artifactPath(ctx: any, studentId: string, artifactId: string) {
  return path.join(artifactsDir(ctx, studentId), `${assertSafeArtifactId(artifactId)}.json`);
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
  throw new LearnOSArtifactValidationError(message);
}

function validateTitle(title: string) {
  if (title.length > TITLE_MAX) validation("title must be 160 characters or less");
}

function validatePayload(payload: Record<string, unknown>) {
  if (JSON.stringify(payload).length > PAYLOAD_MAX) {
    validation("payload must serialize to 200000 characters or less");
  }
}

function normalizeStudentId(value: unknown) {
  return assertSafeStudentId(compact(value, "self"));
}

function validKind(value: unknown): value is LearnOSArtifactKind {
  return value === "summary"
    || value === "quiz_set"
    || value === "debate"
    || value === "analogy_map"
    || value === "podcast_script";
}

function sanitizePayload(value: unknown): Record<string, unknown> {
  if (value && typeof value === "object" && !Array.isArray(value)) {
    return value as Record<string, unknown>;
  }
  validation("payload must be an object");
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

export function listArtifacts(ctx: any, studentId = "self"): LearnOSArtifact[] {
  const safeStudentId = assertSafeStudentId(studentId);
  const dir = artifactsDir(ctx, safeStudentId);
  if (!fs.existsSync(dir)) return [];
  return fs.readdirSync(dir, { withFileTypes: true })
    .filter((entry) => entry.isFile() && entry.name.endsWith(".json"))
    .map((entry) => {
      try {
        return readArtifact(ctx, safeStudentId, assertSafeArtifactId(entry.name.slice(0, -5)));
      } catch {
        return null;
      }
    })
    .filter((artifact): artifact is LearnOSArtifact => Boolean(artifact))
    .sort((left, right) => right.createdAt.localeCompare(left.createdAt) || left.artifactId.localeCompare(right.artifactId));
}

export function readArtifact(ctx: any, studentId: string, artifactId: string): LearnOSArtifact | null {
  const safeStudentId = assertSafeStudentId(studentId);
  const safeArtifactId = assertSafeArtifactId(artifactId);
  return readJsonFile(artifactPath(ctx, safeStudentId, safeArtifactId), null);
}

export function createArtifact(ctx: any, request: CreateLearnOSArtifactRequest): LearnOSArtifact {
  const studentId = normalizeStudentId(request.studentId);
  if (listArtifacts(ctx, studentId).length >= ARTIFACTS_MAX) validation("artifacts limit exceeded");
  if (!validKind(request.kind)) validation("invalid artifact kind");
  const title = compact(request.title, "Untitled artifact");
  validateTitle(title);
  const payload = sanitizePayload(request.payload);
  validatePayload(payload);
  const artifact: LearnOSArtifact = {
    schemaVersion: 1,
    artifactId: createArtifactId(),
    studentId,
    kind: request.kind,
    title,
    payload,
    ...(Array.isArray(request.sourceIds) ? { sourceIds: request.sourceIds.map((sourceId) => assertSafeSourceId(String(sourceId))) } : {}),
    ...(sanitizeSourceRefs(request.sourceRefs) ? { sourceRefs: sanitizeSourceRefs(request.sourceRefs) } : {}),
    createdAt: nowIso(),
  };
  writeJsonFile(artifactPath(ctx, studentId, artifact.artifactId), artifact);
  return artifact;
}

export function deleteArtifact(ctx: any, studentId: string, artifactId: string) {
  const safeStudentId = assertSafeStudentId(studentId);
  const safeArtifactId = assertSafeArtifactId(artifactId);
  const filePath = artifactPath(ctx, safeStudentId, safeArtifactId);
  const existed = fs.existsSync(filePath);
  fs.rmSync(filePath, { force: true });
  return existed;
}
