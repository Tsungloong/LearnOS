import type { LearnOSSourceRef } from "../shared/learnos-sources.ts";
import {
  LEARNOS_MESSAGE_CITATION_LIMITS,
  normalizeLearnOSSourceRefs,
} from "../shared/learnos-message-citations.ts";

export {
  LEARNOS_MESSAGE_CITATION_LIMITS,
  normalizeLearnOSSourceRefs,
} from "../shared/learnos-message-citations.ts";

export const LEARNOS_MESSAGE_CITATIONS_RECORD_TYPE = "hana-learnos-message-citations";
export const LEARNOS_MESSAGE_CITATIONS_SCHEMA_VERSION = 1;

export interface LearnOSMessageCitationsRecord {
  schemaVersion: 1;
  assistantEntryId: string;
  refs: LearnOSSourceRef[];
  timestamp: string;
}

export interface LearnOSMessageCitationCapture {
  readonly refs: LearnOSSourceRef[];
  readonly beforeLeafId: string | null | undefined;
  readonly sessionManager: any | null;
}

const committedAssistantEntryIdsByCapture = new WeakMap<object, Set<string>>();

export type LearnOSMessageCitationCommitResult =
  | {
      status: "committed";
      assistantEntryId: string;
      citationEntryId: string | null;
      assistantEntryIds: string[];
      citationEntryIds: Array<string | null>;
      refs: LearnOSSourceRef[];
    }
  | {
      status: "skipped";
      reason:
        | "no_valid_refs"
        | "session_manager_unavailable"
        | "captured_leaf_unavailable"
        | "captured_leaf_missing"
        | "no_new_user"
        | "no_new_assistant"
        | "already_committed"
        | "append_unavailable"
        | "append_failed";
    };

function boundedRequiredString(value: unknown, maxLength: number): string | null {
  if (typeof value !== "string") return null;
  const normalized = value.trim();
  if (!normalized || normalized.length > maxLength) return null;
  return normalized;
}

function normalizeEntryId(value: unknown): string | null {
  return boundedRequiredString(value, LEARNOS_MESSAGE_CITATION_LIMITS.entryId);
}

function createCitationCapture(
  refs: LearnOSSourceRef[],
  beforeLeafId: string | null | undefined,
  sessionManager: any | null,
): LearnOSMessageCitationCapture {
  const capture = { refs, beforeLeafId, sessionManager };
  committedAssistantEntryIdsByCapture.set(capture, new Set());
  return capture;
}

/** Capture the exact leaf before promptSession is allowed to append this turn. */
export function captureLearnOSMessageCitationTurn(
  session: any,
  untrustedRefs: unknown,
): LearnOSMessageCitationCapture {
  const refs = normalizeLearnOSSourceRefs(untrustedRefs);
  const sessionManager = session?.sessionManager || null;
  if (typeof sessionManager?.getLeafId !== "function") {
    return createCitationCapture(refs, undefined, sessionManager);
  }

  try {
    const leaf = sessionManager.getLeafId();
    if (leaf === null) return createCitationCapture(refs, null, sessionManager);
    return createCitationCapture(refs, normalizeEntryId(leaf) || undefined, sessionManager);
  } catch {
    return createCitationCapture(refs, undefined, sessionManager);
  }
}

type CapturedUserSegment =
  | { status: "found"; assistantEntryIds: string[]; branch: any[] }
  | { status: "captured_leaf_missing" }
  | { status: "no_new_user" };

function findCapturedUserSegment(
  sessionManager: any,
  beforeLeafId: string | null,
): CapturedUserSegment {
  const branch = sessionManager.getBranch();
  if (!Array.isArray(branch)) return { status: "no_new_user" };

  let startIndex = 0;
  if (beforeLeafId !== null) {
    const capturedIndex = branch.findIndex((entry) => entry?.id === beforeLeafId);
    if (capturedIndex < 0) return { status: "captured_leaf_missing" };
    startIndex = capturedIndex + 1;
  }

  let foundOriginalUser = false;
  const assistantEntryIds: string[] = [];
  for (let i = startIndex; i < branch.length; i += 1) {
    const entry = branch[i];
    if (entry?.type === "message" && entry?.message?.role === "user") {
      if (foundOriginalUser) break;
      foundOriginalUser = true;
      continue;
    }
    if (!foundOriginalUser) continue;
    const entryId = normalizeEntryId(entry?.id);
    if (entry?.type === "message" && entry?.message?.role === "assistant" && entryId) {
      assistantEntryIds.push(entryId);
    }
  }
  if (!foundOriginalUser) return { status: "no_new_user" };
  return { status: "found", assistantEntryIds, branch };
}

function citationWarning(sessionPath: string | undefined, message: string, error?: unknown): void {
  const suffix = sessionPath ? ` for ${sessionPath}` : "";
  const detail = error ? `: ${(error as any)?.message || String(error)}` : "";
  console.warn(`[learnos-message-citations] ${message}${suffix}${detail}`);
}

function commitLearnOSMessageCitationTurnUnsafe(
  capture: LearnOSMessageCitationCapture,
  options: { sessionPath?: string; now?: () => Date } = {},
): LearnOSMessageCitationCommitResult {
  const refs = normalizeLearnOSSourceRefs(capture?.refs);
  if (!refs.length) return { status: "skipped", reason: "no_valid_refs" };
  const sessionManager = capture.sessionManager;
  if (!sessionManager || typeof sessionManager.getBranch !== "function") {
    citationWarning(options.sessionPath, "citations not persisted (session manager unavailable)");
    return { status: "skipped", reason: "session_manager_unavailable" };
  }
  if (capture.beforeLeafId === undefined) {
    citationWarning(options.sessionPath, "citations not persisted (pre-prompt leaf unavailable)");
    return { status: "skipped", reason: "captured_leaf_unavailable" };
  }

  const segment = findCapturedUserSegment(sessionManager, capture.beforeLeafId);
  if (segment.status === "captured_leaf_missing") {
    citationWarning(options.sessionPath, "citations not persisted (captured leaf left the active branch)");
    return { status: "skipped", reason: "captured_leaf_missing" };
  }
  if (segment.status === "no_new_user") {
    citationWarning(options.sessionPath, "citations not persisted (no new user entry was added by the prompt)");
    return { status: "skipped", reason: "no_new_user" };
  }
  if (!segment.assistantEntryIds.length) {
    citationWarning(options.sessionPath, "citations not persisted (no assistant entry was retained in the original user segment)");
    return { status: "skipped", reason: "no_new_assistant" };
  }
  if (typeof sessionManager.appendCustomEntry !== "function") {
    citationWarning(options.sessionPath, "citations not persisted (appendCustomEntry unavailable)");
    return { status: "skipped", reason: "append_unavailable" };
  }

  const alreadyCommitted = committedAssistantEntryIdsByCapture.get(capture) || new Set<string>();
  committedAssistantEntryIdsByCapture.set(capture, alreadyCommitted);
  const persistedEntries = typeof sessionManager.getEntries === "function"
    ? sessionManager.getEntries()
    : segment.branch;
  if (Array.isArray(persistedEntries)) {
    for (const entry of persistedEntries) {
      const record = citationRecordFromCarrier(entry);
      if (record) alreadyCommitted.add(record.assistantEntryId);
    }
  }

  const pendingAssistantEntryIds = segment.assistantEntryIds.filter((id) => !alreadyCommitted.has(id));
  if (!pendingAssistantEntryIds.length) {
    return { status: "skipped", reason: "already_committed" };
  }

  const timestamp = (options.now?.() || new Date()).toISOString();
  const assistantEntryIds: string[] = [];
  const citationEntryIds: Array<string | null> = [];
  for (const assistantEntryId of pendingAssistantEntryIds) {
    const record: LearnOSMessageCitationsRecord = {
      schemaVersion: LEARNOS_MESSAGE_CITATIONS_SCHEMA_VERSION,
      assistantEntryId,
      refs,
      timestamp,
    };
    try {
      const citationEntryId = sessionManager.appendCustomEntry(
        LEARNOS_MESSAGE_CITATIONS_RECORD_TYPE,
        record,
      );
      alreadyCommitted.add(assistantEntryId);
      assistantEntryIds.push(assistantEntryId);
      citationEntryIds.push(normalizeEntryId(citationEntryId));
    } catch (error) {
      citationWarning(options.sessionPath, `citation record write failed for assistant ${assistantEntryId}`, error);
    }
  }
  if (!assistantEntryIds.length) {
    return { status: "skipped", reason: "append_failed" };
  }
  const lastIndex = assistantEntryIds.length - 1;
  return {
    status: "committed",
    assistantEntryId: assistantEntryIds[lastIndex],
    citationEntryId: citationEntryIds[lastIndex],
    assistantEntryIds,
    citationEntryIds,
    refs,
  };
}

/**
 * Bind every retained assistant in the captured prompt's first user segment.
 * Safe to call from finally: persistence failures are reported but never thrown.
 */
export function commitLearnOSMessageCitationTurn(
  capture: LearnOSMessageCitationCapture,
  options: { sessionPath?: string; now?: () => Date } = {},
): LearnOSMessageCitationCommitResult {
  try {
    return commitLearnOSMessageCitationTurnUnsafe(capture, options);
  } catch (error) {
    citationWarning(options.sessionPath, "citation commit failed", error);
    return { status: "skipped", reason: "append_failed" };
  }
}

/** Strictly parse one persisted record. Unsupported schema versions are intentionally ignored. */
export function parseLearnOSMessageCitationsRecord(value: unknown): LearnOSMessageCitationsRecord | null {
  if (!value || typeof value !== "object" || Array.isArray(value)) return null;
  const raw = value as Record<string, unknown>;
  if (raw.schemaVersion !== LEARNOS_MESSAGE_CITATIONS_SCHEMA_VERSION) return null;
  const assistantEntryId = normalizeEntryId(raw.assistantEntryId);
  const refs = normalizeLearnOSSourceRefs(raw.refs);
  const timestamp = boundedRequiredString(raw.timestamp, 64);
  if (!assistantEntryId || !refs.length || !timestamp || !Number.isFinite(Date.parse(timestamp))) return null;
  return {
    schemaVersion: LEARNOS_MESSAGE_CITATIONS_SCHEMA_VERSION,
    assistantEntryId,
    refs,
    timestamp,
  };
}

function citationRecordFromCarrier(value: any): LearnOSMessageCitationsRecord | null {
  if (value?.customType !== LEARNOS_MESSAGE_CITATIONS_RECORD_TYPE) return null;
  return parseLearnOSMessageCitationsRecord(value.data);
}

/** Build an exact-ID projection. Record position is never used for association. */
export function buildLearnOSMessageCitationsByAssistantEntryId(
  values: Iterable<unknown> | null | undefined,
): Map<string, LearnOSSourceRef[]> {
  const citations = new Map<string, LearnOSSourceRef[]>();
  if (!values) return citations;
  for (const value of values) {
    const record = citationRecordFromCarrier(value);
    if (record) citations.set(record.assistantEntryId, record.refs);
  }
  return citations;
}

/**
 * A citation record is normally the assistant's child. If a later branch starts
 * directly at that assistant, Pi excludes the record from getBranch(). Recover
 * it from getEntries(), but only while its exact target assistant remains on the
 * active branch.
 */
export function findDetachedLearnOSMessageCitationEntries(
  allEntries: unknown,
  branchEntries: unknown,
): any[] {
  if (!Array.isArray(allEntries) || !Array.isArray(branchEntries)) return [];
  const branchEntryIds = new Set<string>();
  const branchAssistantIds = new Set<string>();
  const representedAssistantIds = new Set<string>();

  for (const entry of branchEntries) {
    const entryId = normalizeEntryId(entry?.id);
    if (entryId) branchEntryIds.add(entryId);
    if (entry?.type === "message" && entry?.message?.role === "assistant" && entryId) {
      branchAssistantIds.add(entryId);
    }
    const record = citationRecordFromCarrier(entry);
    if (record) representedAssistantIds.add(record.assistantEntryId);
  }

  const detached: any[] = [];
  for (const entry of allEntries) {
    const entryId = normalizeEntryId(entry?.id);
    if (entryId && branchEntryIds.has(entryId)) continue;
    const record = citationRecordFromCarrier(entry);
    if (!record || !branchAssistantIds.has(record.assistantEntryId)) continue;
    if (representedAssistantIds.has(record.assistantEntryId)) continue;
    representedAssistantIds.add(record.assistantEntryId);
    detached.push(entry);
  }
  return detached;
}
