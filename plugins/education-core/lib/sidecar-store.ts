import fs from "node:fs";
import path from "node:path";
import { atomicWriteSync } from "./atomic-write.ts";
import { assertSafeStudentId } from "./education-ids.ts";

export type ResourceGateMode = "off" | "manual" | "strict_review" | "test_mode";
export type ThinkingIntensity = "light" | "normal" | "deep";
export type MemoryPolicy = "temporary_only" | "profile_projection" | "confirm_long_term";

export type EducationSidecarEvent = {
  id: string;
  type: string;
  createdAt: string;
  triggerSource: string;
  summary: string;
  reasons: string[];
  threshold: {
    level: "observe" | "suggest" | "ask_to_apply" | "apply_once";
    passed: boolean;
    testMode: boolean;
  };
};

export type EducationSidecarStrategy = {
  id: string;
  createdAt: string;
  expiresAt: string;
  status: "draft" | "active" | "consumed" | "dismissed" | "expired";
  sourceEventId: string;
  teacher: string;
  topic: string;
  goal: string;
  text: string;
  audit: {
    triggerSource: string;
    reasons: string[];
    memoryPolicy: MemoryPolicy;
    resourceGateMode: ResourceGateMode;
  };
};

export type EducationSidecarState = {
  studentId: string;
  updatedAt: string;
  topic: string;
  goal: string;
  thinkingIntensity: ThinkingIntensity;
  resourceGateMode: ResourceGateMode;
  memoryPolicy: MemoryPolicy;
  suggestedTeacher: string;
  acceptedSuggestion: boolean;
  pendingAction: string;
  lastTriggerSource: string;
  lastTriggerReasons: string[];
  activeStrategy: EducationSidecarStrategy | null;
  events: EducationSidecarEvent[];
};

const DEFAULT_STATE: Omit<EducationSidecarState, "studentId" | "updatedAt"> = {
  topic: "",
  goal: "",
  thinkingIntensity: "normal",
  resourceGateMode: "manual",
  memoryPolicy: "profile_projection",
  suggestedTeacher: "衡",
  acceptedSuggestion: false,
  pendingAction: "",
  lastTriggerSource: "initial",
  lastTriggerReasons: [],
  activeStrategy: null,
  events: [],
};

function sidecarPath(dataDir: string, studentId: string) {
  return path.join(dataDir, "students", assertSafeStudentId(studentId), "sidecar-state.json");
}

function nowIso() {
  return new Date().toISOString();
}

function compact(value: unknown, fallback = "") {
  const text = String(value ?? "").replace(/\s+/g, " ").trim();
  return text || fallback;
}

function clampText(value: unknown, fallback = "", max = 180) {
  const text = compact(value, fallback);
  return text.length > max ? `${text.slice(0, max - 1)}…` : text;
}

function clampBlockText(value: unknown, fallback = "", max = 900) {
  const text = String(value ?? "")
    .replace(/\r\n?/g, "\n")
    .split("\n")
    .map((line) => line.replace(/[ \t]+/g, " ").trim())
    .join("\n")
    .trim() || fallback;
  return text.length > max ? `${text.slice(0, max - 1)}…` : text;
}

function readJson(filePath: string) {
  try {
    return JSON.parse(fs.readFileSync(filePath, "utf-8"));
  } catch (error: any) {
    if (error?.code === "ENOENT") return null;
    throw error;
  }
}

function normalizeResourceGateMode(value: unknown): ResourceGateMode {
  if (value === "off" || value === "manual" || value === "strict_review" || value === "test_mode") return value;
  return "manual";
}

function normalizeThinkingIntensity(value: unknown): ThinkingIntensity {
  if (value === "light" || value === "normal" || value === "deep") return value;
  return "normal";
}

function normalizeMemoryPolicy(value: unknown): MemoryPolicy {
  if (value === "temporary_only" || value === "profile_projection" || value === "confirm_long_term") return value;
  return "profile_projection";
}

function normalizeStrategy(strategy: any): EducationSidecarStrategy | null {
  if (!strategy || typeof strategy !== "object") return null;
  const status = strategy.status === "consumed"
    || strategy.status === "dismissed"
    || strategy.status === "expired"
    || strategy.status === "draft"
    || strategy.status === "active"
    ? strategy.status
    : "active";
  const audit = strategy.audit && typeof strategy.audit === "object" ? strategy.audit : {};
  return {
    id: clampText(strategy.id, `strategy-${Date.now()}`, 80),
    createdAt: compact(strategy.createdAt, nowIso()),
    expiresAt: compact(strategy.expiresAt, nowIso()),
    status,
    sourceEventId: clampText(strategy.sourceEventId, "", 80),
    teacher: clampText(strategy.teacher, DEFAULT_STATE.suggestedTeacher, 32),
    topic: clampText(strategy.topic, "", 120),
    goal: clampText(strategy.goal, "", 120),
    text: clampBlockText(strategy.text, "", 900),
    audit: {
      triggerSource: clampText(audit.triggerSource, "suggestion_accept", 64),
      reasons: Array.isArray(audit.reasons)
        ? audit.reasons.map((item: unknown) => clampText(item)).filter(Boolean).slice(0, 6)
        : [],
      memoryPolicy: normalizeMemoryPolicy(audit.memoryPolicy),
      resourceGateMode: normalizeResourceGateMode(audit.resourceGateMode),
    },
  };
}

export function readEducationSidecarState(ctx: any, studentIdInput = "self"): EducationSidecarState {
  const studentId = assertSafeStudentId(studentIdInput);
  const dataDir = String(ctx?.dataDir || "");
  if (!dataDir) {
    return { studentId, updatedAt: nowIso(), ...DEFAULT_STATE };
  }
  const stored = readJson(sidecarPath(dataDir, studentId)) || {};
  return {
    studentId,
    updatedAt: compact(stored.updatedAt, nowIso()),
    topic: compact(stored.topic),
    goal: compact(stored.goal),
    thinkingIntensity: normalizeThinkingIntensity(stored.thinkingIntensity),
    resourceGateMode: normalizeResourceGateMode(stored.resourceGateMode),
    memoryPolicy: normalizeMemoryPolicy(stored.memoryPolicy),
    suggestedTeacher: compact(stored.suggestedTeacher, DEFAULT_STATE.suggestedTeacher),
    acceptedSuggestion: stored.acceptedSuggestion === true,
    pendingAction: compact(stored.pendingAction),
    lastTriggerSource: compact(stored.lastTriggerSource, "initial"),
    lastTriggerReasons: Array.isArray(stored.lastTriggerReasons)
      ? stored.lastTriggerReasons.map((item: unknown) => clampText(item)).filter(Boolean).slice(0, 8)
      : [],
    activeStrategy: normalizeStrategy(stored.activeStrategy),
    events: Array.isArray(stored.events)
      ? stored.events.map(normalizeEvent).filter(Boolean).slice(0, 40)
      : [],
  };
}

function normalizeEvent(event: any): EducationSidecarEvent | null {
  if (!event || typeof event !== "object") return null;
  return {
    id: compact(event.id, `evt-${Date.now()}`),
    type: compact(event.type, "observation_created"),
    createdAt: compact(event.createdAt, nowIso()),
    triggerSource: compact(event.triggerSource, "unknown"),
    summary: clampText(event.summary, "教育侧车记录了一次学习状态变化。"),
    reasons: Array.isArray(event.reasons)
      ? event.reasons.map((item: unknown) => clampText(item)).filter(Boolean).slice(0, 6)
      : [],
    threshold: {
      level: event.threshold?.level === "ask_to_apply" || event.threshold?.level === "apply_once" || event.threshold?.level === "suggest"
        ? event.threshold.level
        : "observe",
      passed: event.threshold?.passed === true,
      testMode: event.threshold?.testMode === true,
    },
  };
}

export function writeEducationSidecarState(ctx: any, state: EducationSidecarState) {
  const dataDir = String(ctx?.dataDir || "");
  if (!dataDir) return state;
  const studentId = assertSafeStudentId(state.studentId);
  const filePath = sidecarPath(dataDir, studentId);
  fs.mkdirSync(path.dirname(filePath), { recursive: true });
  atomicWriteSync(filePath, `${JSON.stringify(state, null, 2)}\n`);
  return state;
}

export function updateEducationSidecarState(ctx: any, studentIdInput: string, patch: Record<string, unknown>) {
  const previous = readEducationSidecarState(ctx, studentIdInput);
  const next: EducationSidecarState = {
    ...previous,
    updatedAt: nowIso(),
    topic: clampText(patch.topic, previous.topic),
    goal: clampText(patch.goal, previous.goal),
    thinkingIntensity: normalizeThinkingIntensity(patch.thinkingIntensity ?? previous.thinkingIntensity),
    resourceGateMode: normalizeResourceGateMode(patch.resourceGateMode ?? previous.resourceGateMode),
    memoryPolicy: normalizeMemoryPolicy(patch.memoryPolicy ?? previous.memoryPolicy),
    suggestedTeacher: clampText(patch.suggestedTeacher, previous.suggestedTeacher, 32),
    acceptedSuggestion: typeof patch.acceptedSuggestion === "boolean" ? patch.acceptedSuggestion : previous.acceptedSuggestion,
    pendingAction: clampText(patch.pendingAction, previous.pendingAction, 64),
    lastTriggerSource: clampText(patch.triggerSource, previous.lastTriggerSource, 64),
    lastTriggerReasons: Array.isArray(patch.triggerReasons)
      ? patch.triggerReasons.map((item) => clampText(item)).filter(Boolean).slice(0, 8)
      : previous.lastTriggerReasons,
    activeStrategy: Object.prototype.hasOwnProperty.call(patch, "activeStrategy")
      ? normalizeStrategy(patch.activeStrategy)
      : previous.activeStrategy,
    events: previous.events,
  };
  return writeEducationSidecarState(ctx, next);
}

export function setEducationSidecarStrategy(
  ctx: any,
  studentIdInput: string,
  strategy: EducationSidecarStrategy | null,
) {
  const previous = readEducationSidecarState(ctx, studentIdInput);
  const next: EducationSidecarState = {
    ...previous,
    updatedAt: nowIso(),
    activeStrategy: normalizeStrategy(strategy),
  };
  return writeEducationSidecarState(ctx, next);
}

export function appendEducationSidecarEvent(
  ctx: any,
  studentIdInput: string,
  event: Omit<EducationSidecarEvent, "id" | "createdAt"> & { id?: string; createdAt?: string },
) {
  const previous = readEducationSidecarState(ctx, studentIdInput);
  const nextEvent = normalizeEvent({
    id: event.id || `edu-${Date.now()}-${Math.random().toString(36).slice(2, 8)}`,
    createdAt: event.createdAt || nowIso(),
    ...event,
  });
  if (!nextEvent) return previous;
  const next: EducationSidecarState = {
    ...previous,
    updatedAt: nowIso(),
    lastTriggerSource: nextEvent.triggerSource,
    lastTriggerReasons: nextEvent.reasons,
    events: [nextEvent, ...previous.events].slice(0, 40),
  };
  return writeEducationSidecarState(ctx, next);
}

export function buildThresholdEvent(params: {
  type: string;
  triggerSource: string;
  summary: string;
  reasons: string[];
  resourceGateMode?: ResourceGateMode;
  level?: EducationSidecarEvent["threshold"]["level"];
}) {
  const testMode = params.resourceGateMode === "test_mode";
  const level = params.level || (testMode ? "suggest" : "observe");
  return {
    type: params.type,
    triggerSource: params.triggerSource,
    summary: params.summary,
    reasons: [
      ...params.reasons,
      ...(testMode ? ["测试模式已开启：本次降低阈值，并必须显式标注。"] : []),
    ],
    threshold: {
      level,
      passed: level !== "observe",
      testMode,
    },
  };
}
