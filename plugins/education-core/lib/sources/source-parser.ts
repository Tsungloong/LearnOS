import fs from "node:fs/promises";
import path from "node:path";
import type {
  LearnOSSourceError,
  LearnOSSourceInput,
  LearnOSSourceKind,
} from "../../../../shared/learnos-sources.ts";

export interface ParsedSourcePage {
  pageNumber: number;
  text: string;
  startOffset: number;
  endOffset: number;
}

export interface ParsedSourceDocument {
  kind: LearnOSSourceKind;
  title: string;
  text: string;
  charCount: number;
  pageCount?: number;
  truncated?: boolean;
  pages?: ParsedSourcePage[];
  filename?: string;
  mime?: string;
  ext?: string;
}

export interface ParseSourceOptions {
  maxPages?: number;
  maxChars?: number;
}

export class LearnOSSourceParseError extends Error {
  declare code: LearnOSSourceError["code"];
  constructor(code: LearnOSSourceError["code"], message: string) {
    super(message);
    this.name = "LearnOSSourceParseError";
    this.code = code;
  }
}

const SUPPORTED_EXTS = new Set([".pdf", ".md", ".markdown", ".txt", ".html", ".htm"]);
const DEFAULT_MAX_PAGES = 25;
const DEFAULT_MAX_CHARS = 200000;

function compact(value: unknown, fallback = "") {
  const text = String(value ?? "").replace(/\s+/g, " ").trim();
  return text || fallback;
}

function clampPositiveInt(value: unknown, fallback: number, max: number) {
  const number = Number(value);
  if (!Number.isFinite(number) || number <= 0) return fallback;
  return Math.min(Math.floor(number), max);
}

function normalizeExt(value: unknown) {
  const text = String(value ?? "").trim().toLowerCase();
  if (!text) return "";
  return text.startsWith(".") ? text : `.${text}`;
}

function extOfName(value: unknown) {
  return normalizeExt(path.extname(String(value ?? "")));
}

function titleFromFilename(filename: string, fallback = "Untitled source") {
  const base = path.basename(filename || "", path.extname(filename || ""));
  return compact(base, fallback);
}

export function inferSourceKind(filename?: string, mime?: string, mediaType?: string): LearnOSSourceKind {
  const type = String(mediaType || mime || "").toLowerCase();
  const ext = extOfName(filename);
  if (type === "application/pdf" || ext === ".pdf") return "pdf";
  if (type === "text/markdown" || ext === ".md" || ext === ".markdown") return "markdown";
  if (type === "text/html" || ext === ".html" || ext === ".htm") return "html";
  if (type.startsWith("text/") || ext === ".txt") return "text";
  return "unknown";
}

function assertSupportedExt(filename?: string, mime?: string, mediaType?: string) {
  const ext = extOfName(filename);
  const kind = inferSourceKind(filename, mime, mediaType);
  if (kind !== "unknown") return kind;
  if (ext && !SUPPORTED_EXTS.has(ext)) {
    throw new LearnOSSourceParseError("unsupported_format", `unsupported source format: ${ext}`);
  }
  return "text";
}

function firstHeading(text: string) {
  const markdown = text.match(/^#{1,6}\s+(.+)$/m);
  if (markdown) return compact(markdown[1]);
  const first = text.split(/\r?\n/).find((line) => compact(line));
  return compact(first);
}

function normalizeParsedText(text: string, maxChars: number) {
  const normalized = text.replace(/\r\n/g, "\n").replace(/\r/g, "\n").trim();
  if (!normalized) {
    throw new LearnOSSourceParseError("empty_content", "source content is empty");
  }
  if (normalized.length > maxChars) {
    return { text: normalized.slice(0, maxChars), truncated: true };
  }
  return { text: normalized, truncated: false };
}

function decodeHtmlEntity(entity: string) {
  const named: Record<string, string> = {
    amp: "&",
    lt: "<",
    gt: ">",
    quot: "\"",
    apos: "'",
    nbsp: " ",
  };
  if (entity.startsWith("#x")) {
    const value = Number.parseInt(entity.slice(2), 16);
    return Number.isFinite(value) ? String.fromCodePoint(value) : `&${entity};`;
  }
  if (entity.startsWith("#")) {
    const value = Number.parseInt(entity.slice(1), 10);
    return Number.isFinite(value) ? String.fromCodePoint(value) : `&${entity};`;
  }
  return named[entity] ?? `&${entity};`;
}

export function htmlToText(html: string) {
  return String(html ?? "")
    .replace(/<script\b[^>]*>[\s\S]*?<\/script>/gi, " ")
    .replace(/<style\b[^>]*>[\s\S]*?<\/style>/gi, " ")
    .replace(/<\/(h[1-6]|p|div|li|tr|section|article)>/gi, "\n")
    .replace(/<br\s*\/?>/gi, "\n")
    .replace(/<[^>]+>/g, " ")
    .replace(/&([a-zA-Z]+|#[0-9]+|#x[0-9a-fA-F]+);/g, (_match, entity) => decodeHtmlEntity(entity))
    .replace(/[ \t]+\n/g, "\n")
    .replace(/\n{3,}/g, "\n\n")
    .replace(/[ \t]{2,}/g, " ")
    .trim();
}

function htmlTitle(html: string, text: string, filename: string) {
  const h1 = html.match(/<h1\b[^>]*>([\s\S]*?)<\/h1>/i);
  if (h1) return compact(htmlToText(h1[1]));
  const title = html.match(/<title\b[^>]*>([\s\S]*?)<\/title>/i);
  if (title) return compact(htmlToText(title[1]));
  return firstHeading(text) || titleFromFilename(filename);
}

function normalizeTextItems(items: any[]) {
  const lines: string[] = [];
  let current = "";
  let lastY: number | null = null;
  for (const item of items) {
    const text = typeof item?.str === "string" ? item.str : "";
    if (!text) continue;
    const y = Array.isArray(item.transform) ? Math.round(Number(item.transform[5] || 0)) : null;
    if (lastY !== null && y !== null && Math.abs(y - lastY) > 2 && current) {
      lines.push(current.trim());
      current = "";
    }
    current += current ? ` ${text}` : text;
    if (y !== null) lastY = y;
  }
  if (current) lines.push(current.trim());
  return lines.join("\n").trim();
}

async function parsePdf(filePath: string, filename: string, mime: string, options: Required<ParseSourceOptions>) {
  const buffer = await fs.readFile(filePath);
  const data = new Uint8Array(buffer.buffer, buffer.byteOffset, buffer.byteLength);
  const { getDocumentProxy } = await import("unpdf");
  const pdf = await getDocumentProxy(data);
  try {
    const totalPages = Number(pdf.numPages || 0);
    const pagesToRead = Math.min(totalPages, options.maxPages);
    const blocks: string[] = [];
    let charCount = 0;
    let truncated = totalPages > pagesToRead;
    for (let pageNumber = 1; pageNumber <= pagesToRead; pageNumber += 1) {
      const page = await pdf.getPage(pageNumber);
      const content = await page.getTextContent();
      const pageText = normalizeTextItems(content.items ?? []);
      if (!pageText) continue;
      const block = `## Page ${pageNumber}\n\n${pageText}`;
      const nextLength = charCount + (blocks.length ? 2 : 0) + block.length;
      if (nextLength > options.maxChars) {
        truncated = true;
        break;
      }
      blocks.push(block);
      charCount = nextLength;
    }
    const { text, truncated: charTruncated } = normalizeParsedText(blocks.join("\n\n"), options.maxChars);
    const pages: ParsedSourcePage[] = [];
    let cursor = 0;
    for (const block of blocks) {
      const startOffset = text.indexOf(block, cursor);
      if (startOffset < 0) continue;
      const pageMatch = block.match(/^## Page (\d+)/);
      const pageNumber = Number(pageMatch?.[1] || pages.length + 1);
      const endOffset = Math.min(startOffset + block.length, text.length);
      pages.push({ pageNumber, text: text.slice(startOffset, endOffset), startOffset, endOffset });
      cursor = endOffset;
    }
    return {
      kind: "pdf" as const,
      title: titleFromFilename(filename),
      text,
      charCount: text.length,
      pageCount: totalPages,
      truncated: truncated || charTruncated,
      pages,
      filename,
      mime,
      ext: "pdf",
    };
  } finally {
    await pdf.destroy?.();
  }
}

function parseTextLike(raw: string, kind: LearnOSSourceKind, filename: string, mime: string, options: Required<ParseSourceOptions>) {
  const textInput = kind === "html" ? htmlToText(raw) : raw;
  const { text, truncated } = normalizeParsedText(textInput, options.maxChars);
  const title = kind === "html"
    ? htmlTitle(raw, text, filename)
    : kind === "markdown"
      ? firstHeading(text) || titleFromFilename(filename)
      : titleFromFilename(filename);
  return {
    kind,
    title,
    text,
    charCount: text.length,
    ...(truncated ? { truncated } : {}),
    filename,
    mime,
    ext: extOfName(filename).replace(/^\./, ""),
  };
}

function normalizeOptions(options: ParseSourceOptions = {}): Required<ParseSourceOptions> {
  return {
    maxPages: clampPositiveInt(options.maxPages, DEFAULT_MAX_PAGES, DEFAULT_MAX_PAGES),
    maxChars: clampPositiveInt(options.maxChars, DEFAULT_MAX_CHARS, DEFAULT_MAX_CHARS),
  };
}

export async function parseSourceInput(input: LearnOSSourceInput, file: any = null, options: ParseSourceOptions = {}): Promise<ParsedSourceDocument> {
  const resolvedOptions = normalizeOptions(options);
  if (input.kind === "inline_text") {
    const filename = input.filename || "inline.txt";
    const kind = assertSupportedExt(filename, input.mediaType, input.mediaType);
    if (kind === "pdf") {
      throw new LearnOSSourceParseError("unsupported_format", "inline PDF sources are not supported");
    }
    return parseTextLike(input.content, kind, filename, input.mediaType || "", resolvedOptions);
  }

  const sessionFile = file || {};
  const filePath = sessionFile.realPath || sessionFile.filePath;
  if (!filePath) {
    throw new LearnOSSourceParseError("file_not_found", `session file not found: ${input.sessionFileId}`);
  }
  const filename = sessionFile.filename || sessionFile.displayName || path.basename(filePath);
  const mime = sessionFile.mime || "";
  const kind = assertSupportedExt(filename, mime);
  if (kind === "pdf") {
    return parsePdf(filePath, filename, mime, resolvedOptions);
  }
  try {
    const raw = await fs.readFile(filePath, "utf-8");
    return parseTextLike(raw, kind, filename, mime, resolvedOptions);
  } catch (error: any) {
    if (error?.code === "ENOENT") {
      throw new LearnOSSourceParseError("file_not_found", `source file not found: ${filePath}`);
    }
    throw error;
  }
}
