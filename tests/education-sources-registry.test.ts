import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { afterEach, describe, expect, it } from "vitest";
import {
  createSourceRecord,
  deleteSource,
  listSources,
  readSource,
  readSourceChunks,
  writeSourceChunks,
  writeSourceStatus,
} from "../plugins/education-core/lib/sources/source-registry.ts";
import { assertSafeSourceId } from "../plugins/education-core/lib/sources/source-ids.ts";
import type { LearnOSSourceChunk } from "../shared/learnos-sources.ts";

describe("education source registry", () => {
  let tmpDir = "";

  afterEach(() => {
    if (tmpDir) fs.rmSync(tmpDir, { recursive: true, force: true });
    tmpDir = "";
  });

  function ctx() {
    tmpDir = fs.mkdtempSync(path.join(os.tmpdir(), "learnos-sources-registry-"));
    return { dataDir: tmpDir };
  }

  it("persists source metadata without leaking registry realPath", () => {
    const source = createSourceRecord(ctx(), {
      studentId: "self",
      title: "Attention Notes",
      kind: "markdown",
      tags: ["ai", "qkv"],
      file: {
        sessionFileId: "sf_notes",
        sessionPath: "/sessions/main.jsonl",
        displayName: "attention.md",
        filename: "attention.md",
        mime: "text/markdown",
        ext: "md",
        size: 42,
        realPath: "/private/upload-cache/attention.md",
      } as any,
    });

    expect(source.sourceId).toMatch(/^src_[a-f0-9]{16,32}$/);
    expect(source.status).toBe("pending");
    expect(source.file).toEqual({
      sessionFileId: "sf_notes",
      sessionPath: "/sessions/main.jsonl",
      displayName: "attention.md",
      filename: "attention.md",
      mime: "text/markdown",
      ext: "md",
      size: 42,
    });

    const metadataPath = path.join(tmpDir, "students", "self", "sources", source.sourceId, "metadata.json");
    expect(JSON.parse(fs.readFileSync(metadataPath, "utf-8")).file.realPath).toBeUndefined();
    expect(readSource({ dataDir: tmpDir }, "self", source.sourceId)).toEqual(source);
    expect(listSources({ dataDir: tmpDir }, "self")).toEqual([source]);
  });

  it("writes status transitions and chunk payloads atomically", () => {
    const source = createSourceRecord(ctx(), {
      studentId: "stu-1",
      title: "QKV",
      kind: "text",
      tags: [],
    });

    const parsing = writeSourceStatus({ dataDir: tmpDir }, source, { status: "parsing" });
    expect(parsing.status).toBe("parsing");
    expect(parsing.parseStartedAt).toBeTruthy();

    const chunks: LearnOSSourceChunk[] = [{
      schemaVersion: 1,
      chunkId: `chk_${"a".repeat(16)}_0`,
      sourceId: source.sourceId,
      studentId: "stu-1",
      ordinal: 0,
      text: "QKV attention chunk",
      excerpt: "QKV attention chunk",
      tokensEstimate: 5,
      anchor: {
        sourceId: source.sourceId,
        chunkId: `chk_${"a".repeat(16)}_0`,
        startOffset: 0,
        endOffset: 19,
        textHash: "hash",
      },
      createdAt: "2026-06-20T00:00:00.000Z",
    }];
    writeSourceChunks({ dataDir: tmpDir }, "stu-1", source.sourceId, chunks);
    expect(readSourceChunks({ dataDir: tmpDir }, "stu-1", source.sourceId)).toEqual(chunks);

    const ready = writeSourceStatus({ dataDir: tmpDir }, parsing, {
      status: "ready",
      stats: { charCount: 19, chunkCount: 1 },
    });
    expect(ready.status).toBe("ready");
    expect(ready.indexedAt).toBeTruthy();
    expect(ready.stats).toEqual({ charCount: 19, chunkCount: 1 });
  });

  it("deletes a source directory and rejects unsafe source ids", () => {
    const source = createSourceRecord(ctx(), {
      studentId: "self",
      title: "Delete me",
      kind: "text",
      tags: [],
    });

    expect(deleteSource({ dataDir: tmpDir }, "self", source.sourceId)).toBe(true);
    expect(readSource({ dataDir: tmpDir }, "self", source.sourceId)).toBeNull();
    expect(deleteSource({ dataDir: tmpDir }, "self", source.sourceId)).toBe(false);
    expect(() => assertSafeSourceId("../bad")).toThrow("sourceId must be a safe source id");
  });
});
