import { createHash } from "node:crypto";
import type {
  LearnOSCitationAnchor,
  LearnOSSourceChunk,
} from "../../../../shared/learnos-sources.ts";
import type { ParsedSourceDocument } from "./source-parser.ts";

export interface ChunkParsedSourceOptions {
  sourceId: string;
  studentId: string;
  targetChars?: number;
  overlapChars?: number;
  now?: () => string;
}

interface TextSection {
  text: string;
  startOffset: number;
  heading?: string;
  pageNumber?: number;
}

function sha16(value: string) {
  return createHash("sha256").update(value).digest("hex").slice(0, 16);
}

function compact(value: unknown, fallback = "") {
  const text = String(value ?? "").replace(/\s+/g, " ").trim();
  return text || fallback;
}

function excerpt(text: string) {
  return compact(text).slice(0, 280);
}

function estimateTokens(text: string) {
  return Math.max(1, Math.ceil(text.length / 4));
}

function clampPositive(value: unknown, fallback: number, min: number) {
  const number = Number(value);
  if (!Number.isFinite(number) || number < min) return fallback;
  return Math.floor(number);
}

function headingFromLine(line: string) {
  const match = line.match(/^#{1,6}\s+(.+)$/);
  return match ? compact(match[1]) : "";
}

function splitHeadingSections(text: string): TextSection[] {
  const matches = [...text.matchAll(/^#{1,6}\s+(.+)$/gm)];
  if (!matches.length) return [{ text, startOffset: 0 }];
  return matches.map((match, index) => {
    const startOffset = match.index ?? 0;
    const next = matches[index + 1];
    const endOffset = next?.index ?? text.length;
    return {
      text: text.slice(startOffset, endOffset).trimEnd(),
      startOffset,
      heading: compact(match[1]),
    };
  });
}

function splitSections(parsed: ParsedSourceDocument): TextSection[] {
  if (parsed.pages?.length) {
    return parsed.pages.map((page) => ({
      text: page.text,
      startOffset: page.startOffset,
      pageNumber: page.pageNumber,
      heading: headingFromLine(page.text.split(/\r?\n/)[0]),
    }));
  }
  if (parsed.kind === "markdown" || parsed.kind === "html") {
    return splitHeadingSections(parsed.text);
  }
  return [{ text: parsed.text, startOffset: 0 }];
}

function sectionWindows(section: TextSection, targetChars: number, overlapChars: number) {
  const text = section.text;
  const windows: Array<TextSection & { endOffset: number }> = [];
  if (text.length <= targetChars) {
    windows.push({
      ...section,
      endOffset: section.startOffset + text.length,
    });
    return windows;
  }

  const overlap = Math.min(overlapChars, targetChars - 1);
  let relativeStart = 0;
  while (relativeStart < text.length) {
    const relativeEnd = Math.min(text.length, relativeStart + targetChars);
    const windowText = text.slice(relativeStart, relativeEnd);
    windows.push({
      ...section,
      text: windowText,
      startOffset: section.startOffset + relativeStart,
      endOffset: section.startOffset + relativeEnd,
    });
    if (relativeEnd >= text.length) break;
    relativeStart = Math.max(relativeStart + 1, relativeEnd - overlap);
  }
  return windows;
}

export function chunkParsedSource(parsed: ParsedSourceDocument, options: ChunkParsedSourceOptions): LearnOSSourceChunk[] {
  const targetChars = clampPositive(options.targetChars, 1000, 80);
  const overlapChars = Math.max(0, clampPositive(options.overlapChars, 160, 0));
  const createdAt = (options.now || (() => new Date().toISOString()))();
  const sourceHash = sha16(`${options.sourceId}\n${parsed.text}`);
  const chunks: LearnOSSourceChunk[] = [];

  for (const section of splitSections(parsed)) {
    for (const window of sectionWindows(section, targetChars, overlapChars)) {
      const ordinal = chunks.length;
      const chunkId = `chk_${sourceHash}_${ordinal}`;
      const anchor: LearnOSCitationAnchor = {
        sourceId: options.sourceId,
        chunkId,
        startOffset: window.startOffset,
        endOffset: window.endOffset,
        ...(window.pageNumber ? { pageNumber: window.pageNumber } : {}),
        ...(window.heading ? { heading: window.heading } : {}),
        textHash: sha16(window.text),
      };
      chunks.push({
        schemaVersion: 1,
        chunkId,
        sourceId: options.sourceId,
        studentId: options.studentId,
        ordinal,
        text: window.text,
        excerpt: excerpt(window.text),
        tokensEstimate: estimateTokens(window.text),
        anchor,
        createdAt,
      });
    }
  }

  return chunks;
}
