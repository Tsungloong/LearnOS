import type { CourseSourceRef } from "../course-knowledge/types.ts";

export type LearnOSReviewStatus = "pass" | "partial" | "revise";

export interface ResourceCandidateReviewInput {
  title: string;
  hasCourseSource: boolean;
  sourceRefs?: CourseSourceRef[];
  matchesLearnerProfile: boolean;
  difficulty: "too_easy" | "fit" | "too_hard";
  hallucinationRisk: "low" | "medium" | "high";
  overloadRisk: "low" | "medium" | "high";
}

export interface ResourceCandidateReview {
  status: LearnOSReviewStatus;
  title: string;
  reasons: string[];
  writeBoundary: string;
}

function compact(value: unknown, fallback = "") {
  const text = String(value ?? "").replace(/\s+/g, " ").trim();
  return text || fallback;
}

export function reviewResourceCandidate(input: ResourceCandidateReviewInput): ResourceCandidateReview {
  const reasons: string[] = [];
  const sourceRefs = Array.isArray(input.sourceRefs) ? input.sourceRefs : [];
  const hasCourseGrounding = input.hasCourseSource || sourceRefs.some((ref) => ref.grounding === "course" || ref.grounding === "note");
  const hasOnlyGeneralSupplement = sourceRefs.length > 0
    && !hasCourseGrounding
    && sourceRefs.every((ref) => ref.grounding === "general_supplement");

  if (hasOnlyGeneralSupplement) {
    reasons.push("\u8d44\u6e90\u53ea\u6709\u901a\u7528\u8865\u5145\u6765\u6e90\uff0c\u4e0d\u80fd\u5192\u5145\u8bfe\u7a0b\u8d44\u6599\u4f9d\u636e\u3002");
  } else if (!hasCourseGrounding) {
    reasons.push("\u7f3a\u5c11\u8bfe\u7a0b\u8d44\u6599\u6765\u6e90\uff0c\u4e0d\u80fd\u4f5c\u4e3a\u6709\u4f9d\u636e\u7684\u4e2a\u6027\u5316\u8d44\u6e90\u3002");
  }
  if (!input.matchesLearnerProfile) {
    reasons.push("\u8d44\u6e90\u6ca1\u6709\u8d34\u5408\u5f53\u524d\u5b66\u4e60\u753b\u50cf\u3002");
  }
  if (input.difficulty === "too_hard") {
    reasons.push("\u96be\u5ea6\u8fc7\u9ad8\uff0c\u53ef\u80fd\u6269\u5927\u632b\u8d25\u611f\u3002");
  }
  if (input.difficulty === "too_easy") {
    reasons.push("\u96be\u5ea6\u504f\u4f4e\uff0c\u53ef\u80fd\u65e0\u6cd5\u63a8\u52a8\u5f53\u524d\u8def\u5f84\u8282\u70b9\u3002");
  }
  if (input.hallucinationRisk === "medium") {
    reasons.push("\u5b58\u5728\u4e2d\u7b49\u5e7b\u89c9\u98ce\u9669\uff0c\u9700\u8981\u8865\u6765\u6e90\u6216\u964d\u7ea7\u4e3a\u8ba8\u8bba\u8349\u7a3f\u3002");
  }
  if (input.hallucinationRisk === "high") {
    reasons.push("\u5b58\u5728\u9ad8\u5e7b\u89c9\u98ce\u9669\uff0c\u4e0d\u80fd\u63a8\u9001\u7ed9\u5b66\u4e60\u4f1a\u8bdd\u3002");
  }
  if (input.overloadRisk === "medium") {
    reasons.push("\u8d44\u6e90\u8d1f\u8377\u504f\u9ad8\uff0c\u5efa\u8bae\u62c6\u5206\u5b66\u4e60\u52a8\u4f5c\u3002");
  }
  if (input.overloadRisk === "high") {
    reasons.push("\u8d44\u6e90\u8d1f\u8377\u8fc7\u9ad8\uff0c\u5e94\u8be5\u62c6\u6210\u66f4\u5c0f\u5b66\u4e60\u52a8\u4f5c\u3002");
  }

  if (reasons.length === 0) {
    return {
      status: "pass",
      title: compact(input.title, "\u5b66\u4e60\u8d44\u6e90"),
      reasons: ["\u8d44\u6e90\u901a\u8fc7\u8bfe\u7a0b\u6765\u6e90\u548c\u5b66\u4e60\u753b\u50cf\u68c0\u67e5\u3002"],
      writeBoundary: "\u53ef\u4ee5\u6302\u5230\u5b66\u4e60\u4f1a\u8bdd\uff1b\u753b\u50cf\u4e0e\u8def\u5f84\u5199\u5165\u4ecd\u9700\u72ec\u7acb\u8bc1\u636e\u3002",
    };
  }

  return {
    status: (hasOnlyGeneralSupplement || reasons.some((reason) => /\u7f3a\u5c11\u8bfe\u7a0b\u8d44\u6599|\u6ca1\u6709\u8d34\u5408|\u96be\u5ea6\u8fc7\u9ad8|\u9ad8\u5e7b\u89c9\u98ce\u9669|\u8d1f\u8377\u8fc7\u9ad8/.test(reason)))
      ? "revise"
      : "partial",
    title: compact(input.title, "\u5b66\u4e60\u8d44\u6e90"),
    reasons,
    writeBoundary: "\u4e0d\u5141\u8bb8\u5199\u5165\u7a33\u5b9a\u753b\u50cf\u6216\u8def\u5f84\uff0c\u53ea\u80fd\u4fdd\u7559\u4e3a\u5f85\u5ba1\u8d44\u6e90\u8349\u7a3f\u3002",
  };
}
