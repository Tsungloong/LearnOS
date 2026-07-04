import type { CourseIndexedFile, CourseSourceRef, CourseWorkspaceIndex, SourceGrounding } from "./types.ts";
import type { LearnOSSourceSearchResult } from "../../../../shared/learnos-sources.ts";

interface SelectSourceRefsInput {
  index: CourseWorkspaceIndex;
  topic: string;
  resourceType?: string;
}

function compact(value: unknown, fallback = "") {
  const text = String(value ?? "").replace(/\s+/g, " ").trim();
  return text || fallback;
}

function scoreFile(file: CourseIndexedFile, topic: string) {
  const haystack = `${file.title} ${file.topics.join(" ")} ${file.excerpt}`.toLowerCase();
  const query = compact(topic).toLowerCase();
  if (!query) return 0.1;
  if (haystack.includes(query)) return file.kind === "note" ? 1 : 0.85;
  const tokens = query.split(/[\s,，。:：;；/\\-]+/).filter((token) => token.length >= 2);
  const matched = tokens.filter((token) => haystack.includes(token)).length;
  return matched > 0 ? Math.min(0.7, matched / Math.max(tokens.length, 1)) : 0;
}

function groundingFor(file: CourseIndexedFile): SourceGrounding {
  return file.kind === "note" ? "note" : "course";
}

function toSourceRef(file: CourseIndexedFile, confidence: number): CourseSourceRef {
  return {
    sourceId: file.id,
    filePath: file.path,
    title: file.title,
    chapterId: file.chapterId,
    kind: file.kind,
    grounding: groundingFor(file),
    excerpt: file.excerpt,
    confidence,
  };
}

function generalSupplement(topic: string): CourseSourceRef {
  const label = compact(topic, "当前主题");
  return {
    sourceId: "general-supplement",
    filePath: "",
    title: `${label} 通用补充`,
    chapterId: null,
    kind: "reference",
    grounding: "general_supplement",
    excerpt: "未在当前课程材料中找到足够强的匹配，只能作为通用补充材料，不能假装来自课程资料。",
    confidence: 0.25,
  };
}

export function selectCourseSourceRefs(input: SelectSourceRefsInput): CourseSourceRef[] {
  const maxRefs = input.index.course.sourcePolicy.maxSourceRefsPerResource;
  const scored = input.index.files
    .map((file) => ({ file, score: scoreFile(file, input.topic) }))
    .filter((item) => item.score >= 0.5)
    .sort((a, b) => {
      const noteDelta = Number(b.file.kind === "note") - Number(a.file.kind === "note");
      return noteDelta || b.score - a.score || a.file.path.localeCompare(b.file.path);
    });

  if (scored.length === 0) {
    return input.index.course.sourcePolicy.allowGeneralSupplement ? [generalSupplement(input.topic)] : [];
  }

  return scored.slice(0, maxRefs).map((item) => toSourceRef(item.file, item.score));
}

export function toCourseSourceRefFromChunk(result: LearnOSSourceSearchResult): CourseSourceRef {
  return {
    sourceId: result.source.sourceId,
    filePath: result.source.file?.displayName || result.source.file?.filename || "",
    title: result.source.title,
    chapterId: null,
    kind: "reference",
    grounding: "course",
    excerpt: result.ref.excerpt || result.chunk.excerpt,
    confidence: result.ref.confidence,
    chunkId: result.chunk.chunkId,
    anchor: result.ref.anchor || result.chunk.anchor,
    ...(result.ref.locator ? { locator: result.ref.locator } : {}),
  };
}
