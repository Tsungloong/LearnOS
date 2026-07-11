import { assertSafeStudentId } from "../lib/education-ids.ts";
import { chunkParsedSource } from "../lib/sources/source-chunker.ts";
import { assertSafeSourceId } from "../lib/sources/source-ids.ts";
import { LearnOSSourceParseError, inferSourceKind, parseSourceInput } from "../lib/sources/source-parser.ts";
import {
  createSourceRecord,
  deleteSource,
  listSources,
  readSource,
  readSourceChunks,
  sanitizeSourceFileRef,
  writeSourceChunks,
  writeSourceStatus,
} from "../lib/sources/source-registry.ts";
import type {
  LearnOSCitationAnchor,
  LearnOSSourceChunk,
  LearnOSSourceFileRef,
  LearnOSSourceInput,
  LearnOSSourceMetadata,
  LearnOSSourceRef,
  LearnOSSourceSearchResult,
  SearchLearnOSSourcesRequest,
} from "../../../shared/learnos-sources.ts";

interface SearchSourcesRequest extends SearchLearnOSSourcesRequest {
  maxContextChars?: number;
}

const INLINE_TEXT_MAX = 200000;
const QUERY_MAX = 500;

function asRecord(value: unknown): Record<string, any> {
  return value && typeof value === "object" && !Array.isArray(value) ? value as Record<string, any> : {};
}

function compact(value: unknown, fallback = "") {
  const text = String(value ?? "").replace(/\s+/g, " ").trim();
  return text || fallback;
}

function asLimit(value: unknown, fallback: number, max: number) {
  const number = Number(value);
  if (!Number.isFinite(number) || number <= 0) return fallback;
  return Math.min(Math.floor(number), max);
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

function invalidSource(c: any, message: string, status = 400) {
  return c.json({ ok: false, error: "invalid_source", message }, status);
}

function boundaryError(c: any, message: string) {
  return c.json({ ok: false, error: "limit_exceeded", message }, 422);
}

function parseInput(value: unknown): LearnOSSourceInput | null {
  const input = asRecord(value);
  if ("filePath" in input || "realPath" in input) return null;
  if (input.kind === "session_file" && compact(input.sessionFileId)) {
    return {
      kind: "session_file",
      sessionFileId: compact(input.sessionFileId),
      ...(compact(input.sessionPath) ? { sessionPath: compact(input.sessionPath) } : {}),
    };
  }
  if (input.kind === "inline_text" && typeof input.content === "string") {
    if (input.content.length > INLINE_TEXT_MAX) {
      throw Object.assign(new Error("inline text must be 200000 characters or less"), { status: 422 });
    }
    return {
      kind: "inline_text",
      content: input.content,
      ...(compact(input.filename) ? { filename: compact(input.filename) } : {}),
      ...(input.mediaType === "text/plain" || input.mediaType === "text/markdown" || input.mediaType === "text/html"
        ? { mediaType: input.mediaType }
        : {}),
    };
  }
  return null;
}

function fileRefFromSessionFile(input: Extract<LearnOSSourceInput, { kind: "session_file" }>, file: any): LearnOSSourceFileRef & { realPath?: string; filePath?: string } {
  return {
    sessionFileId: file?.fileId || file?.id || input.sessionFileId,
    ...(input.sessionPath || file?.sessionPath ? { sessionPath: input.sessionPath || file.sessionPath } : {}),
    ...(file?.displayName ? { displayName: file.displayName } : {}),
    ...(file?.filename ? { filename: file.filename } : {}),
    ...(file?.mime ? { mime: file.mime } : {}),
    ...(file?.ext ? { ext: String(file.ext).replace(/^\./, "") } : {}),
    ...(file?.size !== undefined ? { size: file.size } : {}),
    ...(file?.sourceKey ? { sourceKey: file.sourceKey } : {}),
    ...(file?.realPath ? { realPath: file.realPath } : {}),
    ...(file?.filePath ? { filePath: file.filePath } : {}),
  };
}

function fileRefFromInline(input: Extract<LearnOSSourceInput, { kind: "inline_text" }>) {
  return sanitizeSourceFileRef({
    filename: input.filename,
    mime: input.mediaType,
    ext: input.filename ? input.filename.split(".").pop() : undefined,
    size: Buffer.byteLength(input.content, "utf-8"),
  } as any);
}

function kindForInput(input: LearnOSSourceInput, file: any = null) {
  if (input.kind === "inline_text") {
    return inferSourceKind(input.filename, input.mediaType, input.mediaType);
  }
  return inferSourceKind(file?.filename || file?.displayName, file?.mime);
}

function sourceParseError(error: any) {
  if (error instanceof LearnOSSourceParseError) {
    return {
      code: error.code,
      message: error.message,
      at: new Date().toISOString(),
    };
  }
  return {
    code: "parse_failed" as const,
    message: error?.message || String(error),
    at: new Date().toISOString(),
  };
}

async function parseAndIndexSource(ctx: any, source: LearnOSSourceMetadata, input: LearnOSSourceInput, file: any = null) {
  const parsing = writeSourceStatus(ctx, source, { status: "parsing" });
  try {
    const parsed = await parseSourceInput(input, file);
    const chunks = chunkParsedSource(parsed, {
      sourceId: source.sourceId,
      studentId: source.studentId,
    });
    writeSourceChunks(ctx, source.studentId, source.sourceId, chunks);
    const ready = writeSourceStatus(ctx, parsing, {
      status: "ready",
      stats: {
        charCount: parsed.charCount,
        chunkCount: chunks.length,
        ...(parsed.pageCount ? { pageCount: parsed.pageCount } : {}),
        ...(parsed.truncated ? { truncated: parsed.truncated } : {}),
      },
      error: null,
    });
    return { ok: true as const, source: ready, chunks };
  } catch (error: any) {
    const failed = writeSourceStatus(ctx, parsing, {
      status: "error",
      error: sourceParseError(error),
    });
    return { ok: false as const, source: failed, chunks: [] as LearnOSSourceChunk[] };
  }
}

function validateSessionPathMatch(input: Extract<LearnOSSourceInput, { kind: "session_file" }>, file: any) {
  const requested = compact(input.sessionPath);
  const actual = compact(file?.sessionPath);
  if (requested && actual && requested !== actual) {
    throw Object.assign(new Error("sessionPath does not match session file"), { status: 422 });
  }
}

function tokenize(value: string) {
  const query = compact(value).toLowerCase();
  if (!query) return [];
  const tokens = query.split(/[\s,，。:：;；/\\\-()[\]{}"'“”‘’]+/).filter((token) => token.length >= 2);
  return tokens.length ? [...new Set(tokens)] : [query];
}

function scoreChunk(query: string, chunk: LearnOSSourceChunk) {
  const normalizedQuery = compact(query).toLowerCase();
  if (!normalizedQuery) return 0;
  const haystack = `${chunk.text} ${chunk.excerpt} ${chunk.anchor.heading || ""}`.toLowerCase();
  let score = haystack.includes(normalizedQuery) ? 2 : 0;
  const tokens = tokenize(normalizedQuery);
  for (const token of tokens) {
    if (haystack.includes(token)) score += 1 / Math.max(tokens.length, 1);
  }
  return score;
}

export function locatorForAnchor(anchor: LearnOSCitationAnchor) {
  if (anchor.pageNumber) return `p.${anchor.pageNumber}`;
  if (anchor.heading) return `# ${anchor.heading}`;
  return `chars ${anchor.startOffset}-${anchor.endOffset}`;
}

export function toSourceRef(source: LearnOSSourceMetadata, chunk: LearnOSSourceChunk, score: number): LearnOSSourceRef {
  return {
    sourceId: source.sourceId,
    chunkId: chunk.chunkId,
    title: source.title,
    kind: source.kind,
    excerpt: chunk.excerpt,
    confidence: Math.max(0, Math.min(1, score / 3)),
    locator: locatorForAnchor(chunk.anchor),
    anchor: chunk.anchor,
  };
}

export function searchLearnOSSources(ctx: any, request: SearchSourcesRequest): {
  studentId: string;
  query: string;
  results: LearnOSSourceSearchResult[];
} {
  const studentId = assertSafeStudentId(compact(request.studentId, "self"));
  const query = compact(request.query);
  if (!query) return { studentId, query, results: [] };
  const limit = asLimit(request.limit, 6, 12);
  const minScore = Number.isFinite(Number(request.minScore)) ? Number(request.minScore) : 0.001;
  const maxContextChars = asLimit(request.maxContextChars, 8000, 8000);
  const sourceIds = Array.isArray(request.sourceIds)
    ? new Set(request.sourceIds.map((sourceId) => assertSafeSourceId(String(sourceId))))
    : null;
  const chunkIds = Array.isArray(request.chunkIds)
    ? new Set(request.chunkIds.slice(0, 12).map((chunkId) => compact(chunkId)).filter(Boolean))
    : null;

  const candidates: LearnOSSourceSearchResult[] = [];
  for (const source of listSources(ctx, studentId)) {
    if (source.status !== "ready") continue;
    if (sourceIds && !sourceIds.has(source.sourceId)) continue;
    for (const chunk of readSourceChunks(ctx, studentId, source.sourceId)) {
      if (chunkIds && !chunkIds.has(chunk.chunkId)) continue;
      const score = scoreChunk(query, chunk);
      if (score < minScore) continue;
      candidates.push({
        source,
        chunk,
        score,
        ref: toSourceRef(source, chunk, score),
      });
    }
  }

  candidates.sort((left, right) => right.score - left.score || left.chunk.ordinal - right.chunk.ordinal);
  const results: LearnOSSourceSearchResult[] = [];
  let contextChars = 0;
  for (const result of candidates) {
    if (results.length >= limit) break;
    const nextChars = contextChars + result.chunk.text.length;
    if (results.length > 0 && nextChars > maxContextChars) break;
    results.push(result);
    contextChars = nextChars;
  }
  return { studentId, query, results };
}

function reindexInputFromSource(ctx: any, source: LearnOSSourceMetadata): { input: LearnOSSourceInput; file: any } | null {
  if (source.file?.sessionFileId) {
    const file = ctx.getSessionFile?.(source.file.sessionFileId, { sessionPath: source.file.sessionPath });
    if (!file) return null;
    return {
      input: {
        kind: "session_file",
        sessionFileId: source.file.sessionFileId,
        ...(source.file.sessionPath ? { sessionPath: source.file.sessionPath } : {}),
      },
      file,
    };
  }
  const chunks = readSourceChunks(ctx, source.studentId, source.sourceId);
  const content = chunks.map((chunk) => chunk.text).join("\n\n");
  if (!content.trim()) return null;
  return {
    input: {
      kind: "inline_text",
      filename: `${source.title}.${source.kind === "markdown" ? "md" : source.kind === "html" ? "html" : "txt"}`,
      mediaType: source.kind === "markdown" ? "text/markdown" : source.kind === "html" ? "text/html" : "text/plain",
      content,
    },
    file: null,
  };
}

export default function registerEducationSourcesRoutes(app: any, ctx: any) {
  app.post("/sources", async (c: any) => {
    const body = await readBody(c);
    let parsedInput: LearnOSSourceInput | null;
    try {
      parsedInput = parseInput(body.input);
    } catch (error: any) {
      return boundaryError(c, error?.message || "source input exceeds limits");
    }
    if (!parsedInput) return invalidSource(c, "sources input must be session_file or inline_text and cannot include filePath");
    const parsedStudent = requireStudentId(c, body.studentId);
    if (!parsedStudent.ok) return parsedStudent.error;

    let file: any = null;
    if (parsedInput.kind === "session_file") {
      file = ctx.getSessionFile?.(parsedInput.sessionFileId, { sessionPath: parsedInput.sessionPath });
      if (!file) {
        const source = createSourceRecord(ctx, {
          studentId: parsedStudent.studentId,
          title: body.title,
          tags: body.tags,
          kind: "unknown",
          file: { sessionFileId: parsedInput.sessionFileId, sessionPath: parsedInput.sessionPath },
        });
        const failed = writeSourceStatus(ctx, source, {
          status: "error",
          error: {
            code: "file_not_found",
            message: `session file not found: ${parsedInput.sessionFileId}`,
            at: new Date().toISOString(),
          },
        });
        return c.json({ ok: false, studentId: parsedStudent.studentId, source: failed, error: failed.error }, 422);
      }
      try {
        validateSessionPathMatch(parsedInput, file);
      } catch (error: any) {
        return invalidSource(c, error?.message || "invalid sessionPath", 422);
      }
    }

    const fileRef = parsedInput.kind === "session_file"
      ? fileRefFromSessionFile(parsedInput, file)
      : fileRefFromInline(parsedInput);
    let source: LearnOSSourceMetadata;
    try {
      source = createSourceRecord(ctx, {
        studentId: parsedStudent.studentId,
        title: body.title,
        tags: body.tags,
        kind: kindForInput(parsedInput, file),
        file: fileRef as any,
      });
    } catch (error: any) {
      return c.json({ ok: false, error: "limit_exceeded", message: error?.message || "source metadata exceeds limits" }, error?.status === 422 ? 422 : 400);
    }

    if (body.parseNow === false) {
      return c.json({ ok: true, studentId: parsedStudent.studentId, source });
    }

    const indexed = await parseAndIndexSource(ctx, source, parsedInput, file);
    if (!indexed.ok) {
      return c.json({ ok: false, studentId: parsedStudent.studentId, source: indexed.source, error: indexed.source.error }, 422);
    }
    return c.json({ ok: true, studentId: parsedStudent.studentId, source: indexed.source, chunks: indexed.chunks });
  });

  app.get("/sources", (c: any) => {
    const parsed = requireStudentId(c, c.req.query("studentId"));
    if (!parsed.ok) return parsed.error;
    return c.json({
      ok: true,
      studentId: parsed.studentId,
      items: listSources(ctx, parsed.studentId),
    });
  });

  app.delete("/sources/:sourceId", (c: any) => {
    const parsed = requireStudentId(c, c.req.query("studentId"));
    if (!parsed.ok) return parsed.error;
    const sourceId = c.req.param("sourceId");
    try {
      return c.json({
        ok: true,
        studentId: parsed.studentId,
        sourceId: assertSafeSourceId(sourceId),
        deleted: deleteSource(ctx, parsed.studentId, sourceId),
      });
    } catch (error: any) {
      return c.json({ ok: false, error: error?.message || "invalid sourceId" }, 400);
    }
  });

  app.delete("/sources", (c: any) => {
    const parsed = requireStudentId(c, c.req.query("studentId"));
    if (!parsed.ok) return parsed.error;
    const sourceId = c.req.query("sourceId");
    try {
      return c.json({
        ok: true,
        studentId: parsed.studentId,
        sourceId: assertSafeSourceId(sourceId),
        deleted: deleteSource(ctx, parsed.studentId, sourceId),
      });
    } catch (error: any) {
      return c.json({ ok: false, error: error?.message || "invalid sourceId" }, 400);
    }
  });

  app.post("/sources/:sourceId/reindex", async (c: any) => {
    const body = await readBody(c);
    const parsed = requireStudentId(c, body.studentId);
    if (!parsed.ok) return parsed.error;
    const sourceId = c.req.param("sourceId");
    let source: LearnOSSourceMetadata | null;
    try {
      source = readSource(ctx, parsed.studentId, sourceId);
    } catch (error: any) {
      return c.json({ ok: false, error: error?.message || "invalid sourceId" }, 400);
    }
    if (!source) return c.json({ ok: false, error: "source_not_found" }, 404);
    const reindex = reindexInputFromSource(ctx, source);
    if (!reindex) return c.json({ ok: false, error: "source_not_reindexable" }, 422);
    const indexed = await parseAndIndexSource(ctx, source, reindex.input, reindex.file);
    if (!indexed.ok) {
      return c.json({ ok: false, studentId: parsed.studentId, source: indexed.source, error: indexed.source.error }, 422);
    }
    return c.json({
      ok: true,
      studentId: parsed.studentId,
      source: indexed.source,
      chunks: indexed.chunks,
    });
  });

  app.post("/sources/search", async (c: any) => {
    const body = await readBody(c);
    try {
      if (compact(body.query).length > QUERY_MAX) {
        return boundaryError(c, "query must be 500 characters or less");
      }
      const result = searchLearnOSSources(ctx, {
        studentId: body.studentId,
        query: body.query,
        sourceIds: Array.isArray(body.sourceIds) ? body.sourceIds : undefined,
        chunkIds: Array.isArray(body.chunkIds) ? body.chunkIds : undefined,
        limit: body.limit,
        minScore: body.minScore,
        maxContextChars: body.maxContextChars,
      });
      return c.json({
        ok: true,
        studentId: result.studentId,
        query: result.query,
        results: result.results,
      });
    } catch (error: any) {
      return c.json({ ok: false, error: error?.message || "invalid search" }, 400);
    }
  });
}
