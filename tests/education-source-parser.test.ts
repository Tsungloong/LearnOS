import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { afterEach, describe, expect, it } from "vitest";
import { chunkParsedSource } from "../plugins/education-core/lib/sources/source-chunker.ts";
import { LearnOSSourceParseError, parseSourceInput } from "../plugins/education-core/lib/sources/source-parser.ts";

describe("education source parser and chunker", () => {
  let tmpDir = "";

  afterEach(() => {
    if (tmpDir) fs.rmSync(tmpDir, { recursive: true, force: true });
    tmpDir = "";
  });

  function tempFile(name: string, content: string) {
    tmpDir = fs.mkdtempSync(path.join(os.tmpdir(), "learnos-source-parser-"));
    const filePath = path.join(tmpDir, name);
    fs.writeFileSync(filePath, content, "utf-8");
    return filePath;
  }

  it("parses inline markdown and chunks with heading anchors", async () => {
    const parsed = await parseSourceInput({
      kind: "inline_text",
      filename: "attention.md",
      mediaType: "text/markdown",
      content: "# Attention\nQKV attention explains query key value.\n\n## Practice\nUse one short example.",
    });

    expect(parsed).toMatchObject({
      kind: "markdown",
      title: "Attention",
      charCount: expect.any(Number),
    });
    const chunks = chunkParsedSource(parsed, {
      sourceId: "src_0123456789abcdef",
      studentId: "self",
      targetChars: 42,
      overlapChars: 8,
      now: () => "2026-06-20T00:00:00.000Z",
    });

    expect(chunks.length).toBeGreaterThanOrEqual(2);
    expect(chunks[0]).toMatchObject({
      schemaVersion: 1,
      sourceId: "src_0123456789abcdef",
      studentId: "self",
      ordinal: 0,
      chunkId: expect.stringMatching(/^chk_[a-f0-9]{16}_0$/),
      anchor: {
        heading: "Attention",
        startOffset: 0,
        textHash: expect.stringMatching(/^[a-f0-9]{16}$/),
      },
    });
    expect(chunks[0].excerpt).toContain("Attention");
  });

  it("parses text files from session file refs", async () => {
    const filePath = tempFile("notes.txt", "Line one\nLine two");
    const parsed = await parseSourceInput({
      kind: "session_file",
      sessionFileId: "sf_text",
    }, {
      filePath,
      filename: "notes.txt",
      mime: "text/plain",
    });

    expect(parsed).toMatchObject({
      kind: "text",
      title: "notes",
      text: "Line one\nLine two",
      charCount: 17,
    });
  });

  it("strips html scripts styles tags and decodes basic entities", async () => {
    const parsed = await parseSourceInput({
      kind: "inline_text",
      filename: "lesson.html",
      mediaType: "text/html",
      content: "<h1>Q&amp;A</h1><style>.x{}</style><script>alert(1)</script><p>Use &lt;tokens&gt; carefully.</p>",
    });

    expect(parsed.kind).toBe("html");
    expect(parsed.title).toBe("Q&A");
    expect(parsed.text).toContain("Q&A");
    expect(parsed.text).toContain("Use <tokens> carefully.");
    expect(parsed.text).not.toContain("alert");
  });

  it("throws coded errors for unsupported and empty sources", async () => {
    await expect(parseSourceInput({
      kind: "inline_text",
      filename: "slides.pptx",
      content: "binary",
    })).rejects.toMatchObject({
      code: "unsupported_format",
    });

    await expect(parseSourceInput({
      kind: "inline_text",
      filename: "empty.txt",
      content: "   ",
    })).rejects.toBeInstanceOf(LearnOSSourceParseError);
    await expect(parseSourceInput({
      kind: "inline_text",
      filename: "empty.txt",
      content: "   ",
    })).rejects.toMatchObject({
      code: "empty_content",
    });
  });
});
