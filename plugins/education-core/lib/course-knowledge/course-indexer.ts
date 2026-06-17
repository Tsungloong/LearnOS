import type {
  CourseChapter,
  CourseIndexedFile,
  CourseManifest,
  CourseSourceKind,
  CourseWorkspaceFile,
  CourseWorkspaceIndex,
} from "./types.ts";

interface IndexInput {
  manifest: CourseManifest;
  files: CourseWorkspaceFile[];
}

function compact(value: unknown, fallback = "") {
  const text = String(value ?? "").replace(/\s+/g, " ").trim();
  return text || fallback;
}

function normalizePath(filePath: string) {
  return filePath.replace(/\\/g, "/").replace(/^\/+/, "");
}

function isIgnoredPath(filePath: string) {
  const normalized = normalizePath(filePath);
  return /(^|\/)(\.git|node_modules|dist|dist-server|dist-renderer|\.cache|coverage)(\/|$)/.test(normalized);
}

function isIndexablePath(filePath: string) {
  return /\.(md|markdown|txt)$/i.test(filePath);
}

function classifyFile(filePath: string): CourseSourceKind {
  const lower = normalizePath(filePath).toLowerCase();
  if (/(^|\/)jian\.md$/.test(lower)) return "note";
  if (/syllabus|outline|大纲/.test(lower)) return "syllabus";
  if (/exercise|practice|quiz|练习|习题/.test(lower)) return "exercise";
  if (/case|lab|project|案例|实验|实操/.test(lower)) return "case";
  if (/reading|paper|reference|阅读|论文|参考/.test(lower)) return "reading";
  if (/lecture|lesson|chapter|讲义|课程/.test(lower)) return "lecture";
  if (/\.md$|\.markdown$|\.txt$/.test(lower)) return "reference";
  return "unknown";
}

function titleFromContentOrPath(content: string, filePath: string) {
  const heading = content.split(/\r?\n/).find((line) => /^#{1,3}\s+\S/.test(line));
  if (heading) return compact(heading.replace(/^#{1,3}\s+/, ""));
  const basename = normalizePath(filePath).split("/").pop() || filePath;
  return basename.replace(/\.[^.]+$/, "");
}

function excerptFromContent(content: string) {
  return compact(content.replace(/^#{1,6}\s+.*$/gm, "").slice(0, 260));
}

function topicsFromContent(content: string, title: string) {
  const topics = new Set<string>();
  if (title) topics.add(title);
  for (const line of content.split(/\r?\n/)) {
    const match = line.match(/^#{1,3}\s+(.+)$/);
    if (match) topics.add(compact(match[1]));
    if (topics.size >= 8) break;
  }
  return Array.from(topics).filter(Boolean);
}

function detectChapterId(filePath: string, chapters: CourseChapter[]) {
  const normalized = normalizePath(filePath);
  const found = chapters.find((chapter) => normalized.includes(`/${chapter.id}/`) || normalized.startsWith(`${chapter.id}/`));
  return found?.id ?? null;
}

function fileId(filePath: string) {
  return normalizePath(filePath)
    .replace(/\.[^.]+$/, "")
    .replace(/[^a-zA-Z0-9\u4e00-\u9fa5]+/g, "-")
    .replace(/^-|-$/g, "")
    .toLowerCase() || "course-file";
}

function indexFile(file: CourseWorkspaceFile, manifest: CourseManifest): CourseIndexedFile | null {
  const path = normalizePath(file.path);
  if (!path || isIgnoredPath(path) || !isIndexablePath(path)) return null;
  const content = String(file.content ?? "");
  const kind = classifyFile(path);
  const title = titleFromContentOrPath(content, path);
  const excerpt = excerptFromContent(content || title);
  return {
    id: fileId(path),
    path,
    title,
    kind,
    chapterId: detectChapterId(path, manifest.chapters),
    topics: topicsFromContent(content, title),
    noteSummary: kind === "note" ? compact(`${title} ${excerpt}`) : null,
    excerpt,
  };
}

export function indexCourseWorkspace(input: IndexInput): CourseWorkspaceIndex {
  const files = input.files
    .map((file) => indexFile(file, input.manifest))
    .filter((file): file is CourseIndexedFile => Boolean(file));

  const chapters = input.manifest.chapters.map((chapter) => {
    const chapterFiles = files.filter((file) => file.chapterId === chapter.id);
    const topics = Array.from(new Set(chapterFiles.flatMap((file) => file.topics))).filter(Boolean);
    const noteSummary = chapterFiles.find((file) => file.kind === "note")?.noteSummary ?? null;
    return { chapter, files: chapterFiles, noteSummary, topics };
  });

  return {
    course: input.manifest,
    files,
    chapters,
    coverage: {
      fileCount: files.length,
      noteCount: files.filter((file) => file.kind === "note").length,
      chapterCount: chapters.length,
      groundedFileCount: files.filter((file) => file.chapterId !== null).length,
    },
  };
}
