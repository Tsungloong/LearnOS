export type { CourseSourceRef } from "../course-knowledge/types.ts";
export type { LearnOSSourceRef, LearnOSTurnSourceContext } from "../../../../shared/learnos-sources.ts";

export type TeachingSpecId =
  | "turn_observation"
  | "profile_candidate"
  | "resource_offer"
  | "resource_generation"
  | "adversarial_review"
  | "assessment_update"
  | "path_adjustment";

export type FrontendProjection =
  | "bubble_observation"
  | "profile_panel"
  | "resource_offer"
  | "resource_card"
  | "review_drawer"
  | "assessment_panel"
  | "path_panel";

export type EvidenceStatus = "candidate" | "confirmed" | "stable";

export interface TeachingSpec {
  id: TeachingSpecId;
  label: string;
  description: string;
  mayWriteProfile: boolean;
  mayAdjustPath: boolean;
  mayOfferResources: boolean;
  mayInvokeWorkflow: boolean;
  frontendProjection: FrontendProjection;
}

export interface LearnerEvidence {
  source: "conversation" | "practice" | "resource_feedback" | "course_material" | "manual";
  text: string;
  confidence: number;
  status: EvidenceStatus;
}

export interface ResourceOfferChoice {
  id: "short_explanation" | "micro_practice" | "continue_dialogue";
  label: string;
  description: string;
}

export interface ResourceOfferDecision {
  allowed: boolean;
  reasonCode:
    | "explicit_request"
    | "repeated_confusion"
    | "practice_failed"
    | "path_requires_resource"
    | "insufficient_signal"
    | "cooldown_active"
    | "resource_gate_off";
  summary: string;
  choices: ResourceOfferChoice[];
}

export interface TeachingObservation {
  text: string;
  source: "rule" | "model" | "fallback";
  confidence: number;
}
