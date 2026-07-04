import type { LearnOSCitationAnchor } from "../../../../shared/learnos-sources.ts";

export type CourseLevel = "undergraduate" | "graduate" | "vocational" | "general";

export type CourseSourceKind =
  | "syllabus"
  | "lecture"
  | "exercise"
  | "case"
  | "reading"
  | "note"
  | "reference"
  | "unknown";

export type SourceGrounding = "course" | "note" | "general_supplement";

export interface CourseChapter {
  id: string;
  title: string;
  objectives: string[];
  prerequisites: string[];
}

export interface CourseSourcePolicy {
  requireCourseSourceForPush: boolean;
  allowGeneralSupplement: boolean;
  maxSourceRefsPerResource: number;
}

export interface CourseManifest {
  courseId: string;
  title: string;
  discipline: string;
  level: CourseLevel;
  description: string;
  chapters: CourseChapter[];
  sourcePolicy: CourseSourcePolicy;
}

export interface CourseWorkspaceFile {
  path: string;
  content?: string;
  size?: number;
}

export interface CourseIndexedFile {
  id: string;
  path: string;
  title: string;
  kind: CourseSourceKind;
  chapterId: string | null;
  topics: string[];
  noteSummary: string | null;
  excerpt: string;
}

export interface CourseChapterIndex {
  chapter: CourseChapter;
  files: CourseIndexedFile[];
  noteSummary: string | null;
  topics: string[];
}

export interface CourseWorkspaceIndex {
  course: CourseManifest;
  files: CourseIndexedFile[];
  chapters: CourseChapterIndex[];
  coverage: {
    fileCount: number;
    noteCount: number;
    chapterCount: number;
    groundedFileCount: number;
  };
}

export interface CourseSourceRef {
  sourceId: string;
  filePath: string;
  title: string;
  chapterId: string | null;
  kind: CourseSourceKind;
  grounding: SourceGrounding;
  excerpt: string;
  confidence: number;
  chunkId?: string;
  anchor?: LearnOSCitationAnchor;
  locator?: string;
}
