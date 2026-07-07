import type { CourseChapter, CourseLevel, CourseManifest, CourseSourcePolicy } from "./types.ts";

const DEFAULT_SOURCE_POLICY: CourseSourcePolicy = {
  requireCourseSourceForPush: true,
  allowGeneralSupplement: true,
  maxSourceRefsPerResource: 3,
};

const PINYIN_SLUGS = new Map<string, string>([
  ["机", "ji"],
  ["器", "qi"],
  ["学", "xue"],
  ["习", "xi"],
  ["基", "ji"],
  ["础", "chu"],
  ["人", "ren"],
  ["工", "gong"],
  ["智", "zhi"],
  ["能", "neng"],
  ["导", "dao"],
  ["论", "lun"],
]);

function compact(value: unknown, fallback = "") {
  const text = String(value ?? "").replace(/\s+/g, " ").trim();
  return text || fallback;
}

export function slugifyCourseId(value: string) {
  const ascii = value
    .normalize("NFKD")
    .replace(/[^\w\s-]/g, "")
    .trim()
    .toLowerCase()
    .replace(/[\s_]+/g, "-")
    .replace(/-+/g, "-")
    .replace(/^-|-$/g, "");
  if (ascii) return ascii;

  const pinyin = Array.from(value)
    .map((char) => PINYIN_SLUGS.get(char) || "")
    .filter(Boolean)
    .join("-");
  if (pinyin) return pinyin;
  // 拼音表覆盖不到的标题不能都坍缩成同一个 "course"，否则不同课程会互相覆盖
  let hash = 0;
  for (const char of value) {
    hash = ((hash * 31) + (char.codePointAt(0) || 0)) >>> 0;
  }
  return value.trim() ? `course-${hash.toString(36)}` : "course";
}

function normalizeLevel(value: unknown): CourseLevel {
  const text = compact(value, "undergraduate");
  if (text === "undergraduate" || text === "graduate" || text === "vocational" || text === "general") return text;
  return "undergraduate";
}

function normalizeStringArray(value: unknown): string[] {
  if (!Array.isArray(value)) return [];
  return value.map((item) => compact(item)).filter(Boolean);
}

function normalizeChapter(value: unknown, index: number): CourseChapter {
  const record = value && typeof value === "object" && !Array.isArray(value) ? value as Record<string, unknown> : {};
  const title = compact(record.title, `第 ${index + 1} 章`);
  return {
    id: compact(record.id, slugifyCourseId(title)),
    title,
    objectives: normalizeStringArray(record.objectives),
    prerequisites: normalizeStringArray(record.prerequisites),
  };
}

function normalizeSourcePolicy(value: unknown): CourseSourcePolicy {
  const record = value && typeof value === "object" && !Array.isArray(value) ? value as Record<string, unknown> : {};
  const maxRefs = Number(record.maxSourceRefsPerResource ?? DEFAULT_SOURCE_POLICY.maxSourceRefsPerResource);
  return {
    requireCourseSourceForPush: record.requireCourseSourceForPush !== false,
    allowGeneralSupplement: record.allowGeneralSupplement !== false,
    maxSourceRefsPerResource: Math.max(1, Math.min(5, Number.isFinite(maxRefs) ? Math.floor(maxRefs) : 3)),
  };
}

export function normalizeCourseManifest(value: unknown): CourseManifest {
  const record = value && typeof value === "object" && !Array.isArray(value) ? value as Record<string, unknown> : {};
  const title = compact(record.title, "未命名课程");
  const courseId = compact(record.courseId, slugifyCourseId(title));
  return {
    courseId,
    title,
    discipline: compact(record.discipline, "通用课程"),
    level: normalizeLevel(record.level),
    description: compact(record.description),
    chapters: Array.isArray(record.chapters)
      ? record.chapters.map((chapter, index) => normalizeChapter(chapter, index))
      : [],
    sourcePolicy: normalizeSourcePolicy(record.sourcePolicy),
  };
}

export function createDefaultCourseManifest(title: string): CourseManifest {
  return normalizeCourseManifest({
    courseId: slugifyCourseId(title),
    title,
    discipline: "通用课程",
    level: "undergraduate",
    description: "",
    chapters: [],
    sourcePolicy: DEFAULT_SOURCE_POLICY,
  });
}
