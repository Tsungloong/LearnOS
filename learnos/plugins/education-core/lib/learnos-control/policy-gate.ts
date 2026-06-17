import type { EvidenceStatus, ResourceOfferDecision, ResourceOfferChoice } from "./types.ts";

export type ResourceGateMode = "off" | "manual" | "strict_review" | "test_mode";

export interface ProfileWriteInput {
  evidenceCount: number;
  userConfirmed: boolean;
  source: "conversation" | "practice" | "resource_feedback" | "course_material" | "manual";
}

export interface ProfileWriteDecision {
  allowed: boolean;
  status: EvidenceStatus;
  reason: string;
}

export interface ResourceOfferInput {
  resourceGateMode: ResourceGateMode;
  explicitRequest: boolean;
  repeatedConfusionCount: number;
  practiceFailed: boolean;
  pathRequiresResource: boolean;
  recentOfferCount: number;
}

const DEFAULT_CHOICES: ResourceOfferChoice[] = [
  {
    id: "short_explanation",
    label: "看短讲解",
    description: "用一段短讲解补齐当前概念。",
  },
  {
    id: "micro_practice",
    label: "做微练习",
    description: "用 2-3 道小题检查是否真正理解。",
  },
  {
    id: "continue_dialogue",
    label: "继续对话",
    description: "暂不生成资源，继续用问答澄清。",
  },
];

function choices() {
  return DEFAULT_CHOICES.map((choice) => ({ ...choice }));
}

export function decideProfileWrite(input: ProfileWriteInput): ProfileWriteDecision {
  if (input.userConfirmed) {
    return { allowed: true, status: "confirmed", reason: "user_confirmed_profile_fact" };
  }
  if (input.evidenceCount >= 3 || (input.source === "practice" && input.evidenceCount >= 2)) {
    return { allowed: true, status: "stable", reason: "multiple_learning_evidence_points" };
  }
  return {
    allowed: true,
    status: "candidate",
    reason: "single_conversation_evidence_stays_candidate",
  };
}

export function decideResourceOffer(input: ResourceOfferInput): ResourceOfferDecision {
  if (input.resourceGateMode === "off") {
    return {
      allowed: false,
      reasonCode: "resource_gate_off",
      summary: "资源机关已关闭，只保留学习观察。",
      choices: [],
    };
  }
  if (input.recentOfferCount > 0 && input.resourceGateMode !== "test_mode") {
    return {
      allowed: false,
      reasonCode: "cooldown_active",
      summary: "刚刚建议过资源，先继续当前对话。",
      choices: [],
    };
  }
  if (input.explicitRequest) {
    return {
      allowed: true,
      reasonCode: "explicit_request",
      summary: "学生明确索要学习资源，可以给出轻量选择。",
      choices: choices(),
    };
  }
  if (input.practiceFailed) {
    return {
      allowed: true,
      reasonCode: "practice_failed",
      summary: "练习失败显示短板，可以建议讲解或微练习。",
      choices: choices(),
    };
  }
  if (input.pathRequiresResource) {
    return {
      allowed: true,
      reasonCode: "path_requires_resource",
      summary: "当前学习路径节点需要资源支撑。",
      choices: choices(),
    };
  }
  if (input.repeatedConfusionCount >= 2 || input.resourceGateMode === "test_mode") {
    return {
      allowed: true,
      reasonCode: "repeated_confusion",
      summary: "学生在同一知识点上连续卡住，可以给出克制资源选择。",
      choices: choices(),
    };
  }
  return {
    allowed: false,
    reasonCode: "insufficient_signal",
    summary: "继续对话观察，不打断学习过程。",
    choices: [],
  };
}
