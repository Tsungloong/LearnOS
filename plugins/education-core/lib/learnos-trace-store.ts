import fs from "node:fs";
import path from "node:path";
import { atomicWriteSync } from "./atomic-write.ts";
import { assertSafeStudentId } from "./education-ids.ts";

export const LEARNOS_TRACE_SCHEMA_VERSION = 1;
export const LEARNOS_TRACE_POLICY_VERSION = "learnos-control-v1";
export const LEARNOS_TRACE_MAX_ENTRIES = 500;
export const LEARNOS_TRACE_TEXT_LIMIT = 2000;

export type LearnOSTraceRoute = "turn" | "resource_choice";
export type LearnOSTracePrimarySpecId = "turn_observation" | "resource_offer" | "resource_generation";

export type LearnOSTraceEntry = {
  schemaVersion: 1;
  policyVersion: "learnos-control-v1";
  traceId: string;
  studentId: string;
  createdAt: string;
  route: LearnOSTraceRoute;
  primarySpecId: LearnOSTracePrimarySpecId;
  involvedSpecIds: string[];
  inputSnapshot: Record<string, any>;
  decisionSnapshot: Record<string, any>;
  reasonChain: string[];
  handoff: any[];
  sourceContext: any;
};

export type LearnOSTraceEntryDraft = Omit<
  LearnOSTraceEntry,
  "schemaVersion" | "policyVersion" | "traceId" | "studentId" | "createdAt"
> & {
  traceId?: string;
  createdAt?: string;
};

export type LearnOSTraceAppendResult =
  | { recorded: true; traceId: string; entry: LearnOSTraceEntry }
  | { recorded: false; reason: "data_dir_unavailable" };

function compact(value: unknown, fallback = "") {
  const text = String(value ?? "").replace(/\s+/g, " ").trim();
  return text || fallback;
}

function dataDirOf(ctx: any) {
  return String(ctx?.dataDir || "");
}

function tracePath(dataDir: string, studentId: string) {
  return path.join(dataDir, "students", assertSafeStudentId(studentId), "learnos-trace.jsonl");
}

function nowIso() {
  return new Date().toISOString();
}

function makeTraceId() {
  return `ltr-${Date.now()}-${Math.random().toString(36).slice(2, 8)}`;
}

function clampTraceText(value: string) {
  return value.length > LEARNOS_TRACE_TEXT_LIMIT ? value.slice(0, LEARNOS_TRACE_TEXT_LIMIT) : value;
}

function sanitizeTraceValue(value: any, key = ""): any {
  if (typeof value === "string") {
    return key === "message" || key === "excerpt" ? clampTraceText(value) : value;
  }
  if (Array.isArray(value)) {
    return value.map((item) => sanitizeTraceValue(item));
  }
  if (value && typeof value === "object") {
    return Object.fromEntries(
      Object.entries(value).map(([entryKey, entryValue]) => [entryKey, sanitizeTraceValue(entryValue, entryKey)]),
    );
  }
  return value;
}

function parseTraceLine(line: string) {
  try {
    const value = JSON.parse(line);
    return value && typeof value === "object" && !Array.isArray(value) ? value : null;
  } catch {
    return null;
  }
}

function readTraceFile(filePath: string): any[] {
  try {
    return fs.readFileSync(filePath, "utf-8")
      .split(/\r?\n/)
      .map((line) => line.trim())
      .filter(Boolean)
      .map(parseTraceLine)
      .filter(Boolean);
  } catch (error: any) {
    if (error?.code === "ENOENT") return [];
    throw error;
  }
}

function writeTraceFile(filePath: string, entries: any[]) {
  fs.mkdirSync(path.dirname(filePath), { recursive: true });
  const content = entries.map((entry) => JSON.stringify(entry)).join("\n");
  atomicWriteSync(filePath, content ? `${content}\n` : "");
}

function byCreatedAt(a: any, b: any) {
  return compact(a?.createdAt).localeCompare(compact(b?.createdAt));
}

export function appendLearnOSTraceEntry(ctx: any, studentIdInput: string, draft: LearnOSTraceEntryDraft): LearnOSTraceAppendResult {
  const studentId = assertSafeStudentId(studentIdInput);
  const dataDir = dataDirOf(ctx);
  if (!dataDir) return { recorded: false, reason: "data_dir_unavailable" };

  const entry: LearnOSTraceEntry = sanitizeTraceValue({
    schemaVersion: LEARNOS_TRACE_SCHEMA_VERSION,
    policyVersion: LEARNOS_TRACE_POLICY_VERSION,
    traceId: draft.traceId || makeTraceId(),
    studentId,
    createdAt: draft.createdAt || nowIso(),
    route: draft.route,
    primarySpecId: draft.primarySpecId,
    involvedSpecIds: Array.isArray(draft.involvedSpecIds) ? draft.involvedSpecIds : [],
    inputSnapshot: draft.inputSnapshot || {},
    decisionSnapshot: draft.decisionSnapshot || {},
    reasonChain: Array.isArray(draft.reasonChain) ? draft.reasonChain : [],
    handoff: Array.isArray(draft.handoff) ? draft.handoff : [],
    sourceContext: draft.sourceContext ?? null,
  });
  const filePath = tracePath(dataDir, studentId);
  const entries = [...readTraceFile(filePath), entry].slice(-LEARNOS_TRACE_MAX_ENTRIES);
  writeTraceFile(filePath, entries);
  return { recorded: true, traceId: entry.traceId, entry };
}

export function readLearnOSTraceEntries(ctx: any, studentIdInput: string, options: { limit?: number } = {}) {
  const studentId = assertSafeStudentId(studentIdInput);
  const dataDir = dataDirOf(ctx);
  if (!dataDir) return { total: 0, entries: [] };
  const entries = readTraceFile(tracePath(dataDir, studentId)).sort(byCreatedAt);
  const limit = Number(options.limit);
  const boundedLimit = Number.isFinite(limit) && limit > 0 ? Math.floor(limit) : entries.length;
  return {
    total: entries.length,
    entries: entries.slice(Math.max(0, entries.length - boundedLimit)),
  };
}
