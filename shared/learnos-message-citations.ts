import type {
  LearnOSCitationAnchor,
  LearnOSSourceKind,
  LearnOSSourceRef,
} from "./learnos-sources.ts";

export const LEARNOS_MESSAGE_CITATION_LIMITS = Object.freeze({
  refs: 16,
  candidates: 64,
  entryId: 256,
  sourceId: 256,
  chunkId: 256,
  title: 512,
  excerpt: 4_000,
  locator: 512,
  heading: 512,
  textHash: 256,
  offset: 1_000_000_000,
  pageNumber: 10_000_000,
});

const SOURCE_KINDS = new Set<LearnOSSourceKind>([
  "pdf",
  "markdown",
  "text",
  "html",
  "unknown",
]);

function boundedRequiredString(value: unknown, maxLength: number): string | null {
  if (typeof value !== "string") return null;
  const normalized = value.trim();
  if (!normalized || normalized.length > maxLength) return null;
  return normalized;
}

function boundedText(value: unknown, maxLength: number): string | null {
  if (typeof value !== "string") return null;
  const normalized = value.trim();
  if (!normalized) return null;
  return normalized.slice(0, maxLength);
}

function boundedOptionalText(value: unknown, maxLength: number): string | undefined {
  if (value === undefined || value === null) return undefined;
  return boundedText(value, maxLength) || undefined;
}

function boundedInteger(value: unknown, maxValue: number): number | null {
  if (typeof value !== "number" || !Number.isSafeInteger(value) || value < 0 || value > maxValue) {
    return null;
  }
  return value;
}

function normalizeAnchor(
  value: unknown,
  sourceId: string,
  chunkId: string,
): LearnOSCitationAnchor | null {
  if (!value || typeof value !== "object" || Array.isArray(value)) return null;
  const raw = value as Record<string, unknown>;
  const anchorSourceId = boundedRequiredString(raw.sourceId, LEARNOS_MESSAGE_CITATION_LIMITS.sourceId);
  const anchorChunkId = boundedRequiredString(raw.chunkId, LEARNOS_MESSAGE_CITATION_LIMITS.chunkId);
  if (anchorSourceId !== sourceId || anchorChunkId !== chunkId) return null;

  const startOffset = boundedInteger(raw.startOffset, LEARNOS_MESSAGE_CITATION_LIMITS.offset);
  const endOffset = boundedInteger(raw.endOffset, LEARNOS_MESSAGE_CITATION_LIMITS.offset);
  const textHash = boundedRequiredString(raw.textHash, LEARNOS_MESSAGE_CITATION_LIMITS.textHash);
  if (startOffset === null || endOffset === null || endOffset < startOffset || !textHash) return null;

  const anchor: LearnOSCitationAnchor = {
    sourceId,
    chunkId,
    startOffset,
    endOffset,
    textHash,
  };
  if (raw.pageNumber !== undefined && raw.pageNumber !== null) {
    const pageNumber = boundedInteger(raw.pageNumber, LEARNOS_MESSAGE_CITATION_LIMITS.pageNumber);
    if (pageNumber === null || pageNumber < 1) return null;
    anchor.pageNumber = pageNumber;
  }
  const heading = boundedOptionalText(raw.heading, LEARNOS_MESSAGE_CITATION_LIMITS.heading);
  if (heading) anchor.heading = heading;
  return anchor;
}

function normalizeSourceRef(value: unknown): LearnOSSourceRef | null {
  if (!value || typeof value !== "object" || Array.isArray(value)) return null;
  const raw = value as Record<string, unknown>;
  const sourceId = boundedRequiredString(raw.sourceId, LEARNOS_MESSAGE_CITATION_LIMITS.sourceId);
  const chunkId = boundedRequiredString(raw.chunkId, LEARNOS_MESSAGE_CITATION_LIMITS.chunkId);
  const title = boundedText(raw.title, LEARNOS_MESSAGE_CITATION_LIMITS.title);
  const excerpt = boundedText(raw.excerpt, LEARNOS_MESSAGE_CITATION_LIMITS.excerpt);
  const kind = typeof raw.kind === "string" && SOURCE_KINDS.has(raw.kind as LearnOSSourceKind)
    ? raw.kind as LearnOSSourceKind
    : null;
  if (!sourceId || !chunkId || !title || !excerpt || !kind) return null;

  const confidence = typeof raw.confidence === "number" && Number.isFinite(raw.confidence)
    ? Math.max(0, Math.min(1, raw.confidence))
    : null;
  if (confidence === null) return null;
  const anchor = normalizeAnchor(raw.anchor, sourceId, chunkId);
  if (!anchor) return null;

  const ref: LearnOSSourceRef = {
    sourceId,
    chunkId,
    title,
    kind,
    excerpt,
    confidence,
    anchor,
  };
  const locator = boundedOptionalText(raw.locator, LEARNOS_MESSAGE_CITATION_LIMITS.locator);
  if (locator) ref.locator = locator;
  return ref;
}

/** Convert untrusted transport or JSONL data into a small, plain source-ref envelope. */
export function normalizeLearnOSSourceRefs(value: unknown): LearnOSSourceRef[] {
  if (!Array.isArray(value)) return [];
  const normalized: LearnOSSourceRef[] = [];
  const seen = new Set<string>();
  const candidateCount = Math.min(value.length, LEARNOS_MESSAGE_CITATION_LIMITS.candidates);

  for (let i = 0; i < candidateCount && normalized.length < LEARNOS_MESSAGE_CITATION_LIMITS.refs; i += 1) {
    const ref = normalizeSourceRef(value[i]);
    if (!ref) continue;
    const key = `${ref.sourceId}\u0000${ref.chunkId}`;
    if (seen.has(key)) continue;
    seen.add(key);
    normalized.push(ref);
  }
  return normalized;
}
