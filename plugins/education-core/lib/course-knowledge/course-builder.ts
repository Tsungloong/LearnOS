import { reviewResourceCandidate, type ResourceCandidateReview } from "../learnos-control/review-rules.ts";
import { selectCourseSourceRefs } from "./source-refs.ts";
import type { CourseSourceRef, CourseWorkspaceIndex } from "./types.ts";

export type CourseBuildStatus = "in_review" | "superseded" | "published";
export type TeacherReviewDecision = "pending" | "approve" | "revise";

export interface CourseDraftMaterial {
  goal: string;
  sourceExcerpts: string[];
  teachingMoves: string[];
  checkQuestion: string;
}

export interface CourseBuildItem {
  itemId: string;
  chapterId: string;
  objective: string;
  title: string;
  sourceRefs: CourseSourceRef[];
  draftMaterial: CourseDraftMaterial;
  qualityReview: ResourceCandidateReview;
  teacherReview: {
    decision: TeacherReviewDecision;
    decidedAt?: string;
    comment?: string;
  };
}

export interface CourseBuildRecord {
  schemaVersion: 1;
  buildId: string;
  courseId: string;
  status: CourseBuildStatus;
  createdAt: string;
  indexRevision: number;
  items: CourseBuildItem[];
}

export interface BuildCourseDraftInput {
  courseId: string;
  index: CourseWorkspaceIndex;
  buildId: string;
  createdAt: string;
  chapterIds?: string[];
}

export interface ReviewCourseDraftItemInput {
  title: string;
  draftMaterial: CourseDraftMaterial;
  sourceRefs: CourseSourceRef[];
}

function compact(value: unknown, fallback = "") {
  const text = String(value ?? "").replace(/\s+/g, " ").trim();
  return text || fallback;
}

function hasCourseGrounding(sourceRefs: CourseSourceRef[]) {
  return sourceRefs.some((ref) => ref.grounding === "course" || ref.grounding === "note");
}

function hasOnlyGeneralSupplement(sourceRefs: CourseSourceRef[]) {
  return sourceRefs.length > 0 && !hasCourseGrounding(sourceRefs) && sourceRefs.every((ref) => ref.grounding === "general_supplement");
}

function overloadRisk(draftMaterial: CourseDraftMaterial) {
  const size = JSON.stringify(draftMaterial).length;
  return size > 1200 ? "medium" as const : "low" as const;
}

export function reviewCourseDraftItem(input: ReviewCourseDraftItemInput): ResourceCandidateReview {
  const sourceRefs = Array.isArray(input.sourceRefs) ? input.sourceRefs : [];
  const grounded = hasCourseGrounding(sourceRefs);
  return reviewResourceCandidate({
    title: compact(input.title, "课程教学草稿"),
    hasCourseSource: grounded,
    sourceRefs,
    matchesLearnerProfile: true,
    difficulty: "fit",
    hallucinationRisk: grounded ? "low" : hasOnlyGeneralSupplement(sourceRefs) ? "high" : "high",
    overloadRisk: overloadRisk(input.draftMaterial),
  });
}

function itemIdFor(chapterId: string, index: number) {
  return `${chapterId}--${String(index + 1).padStart(2, "0")}`;
}

function draftMaterialFor(objective: string, sourceRefs: CourseSourceRef[]): CourseDraftMaterial {
  const goal = compact(objective, "本章核心目标");
  const excerpts = sourceRefs.map((ref) => compact(ref.excerpt)).filter(Boolean).slice(0, 3);
  return {
    goal,
    sourceExcerpts: excerpts,
    teachingMoves: [
      `先用课程材料界定「${goal}」的概念边界。`,
      "再让学生对照来源摘录说出关键证据，不把通用补充冒充课程依据。",
      "最后用一个小检查题确认是否能迁移到新的例子。",
    ],
    checkQuestion: `请用自己的话说明「${goal}」，并指出答案依据来自哪一段课程材料。`,
  };
}

export function buildCourseDraft(input: BuildCourseDraftInput): CourseBuildRecord {
  const wantedChapters = Array.isArray(input.chapterIds) && input.chapterIds.length > 0 ? new Set(input.chapterIds) : null;
  const items: CourseBuildItem[] = [];
  for (const chapterIndex of input.index.chapters) {
    const chapter = chapterIndex.chapter;
    if (wantedChapters && !wantedChapters.has(chapter.id)) continue;
    const objectives = chapter.objectives.length > 0 ? chapter.objectives : [chapter.title];
    objectives.forEach((objective, objectiveIndex) => {
      const topic = compact(objective, chapter.title);
      const sourceRefs = selectCourseSourceRefs({ index: input.index, topic, resourceType: "lesson_outline" });
      const draftMaterial = draftMaterialFor(topic, sourceRefs);
      const title = `${topic} 教学草稿`;
      items.push({
        itemId: itemIdFor(chapter.id, objectiveIndex),
        chapterId: chapter.id,
        objective: topic,
        title,
        sourceRefs,
        draftMaterial,
        qualityReview: reviewCourseDraftItem({ title, draftMaterial, sourceRefs }),
        teacherReview: { decision: "pending" },
      });
    });
  }
  return {
    schemaVersion: 1,
    buildId: input.buildId,
    courseId: input.courseId,
    status: "in_review",
    createdAt: input.createdAt,
    indexRevision: 1,
    items,
  };
}
