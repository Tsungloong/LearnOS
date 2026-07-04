import { projectTeachingTurn } from "./event-projection.ts";
import { decideProfileWrite, decideResourceOffer, type ResourceGateMode } from "./policy-gate.ts";
import { buildTurnStateEvent } from "./state-writer.ts";
import type { LearnOSTurnSourceContext, TeachingObservation } from "./types.ts";

export interface LearnOSTurnInput {
  studentId: string;
  message: string;
  topic?: string;
  resourceGateMode: ResourceGateMode;
  repeatedConfusionCount: number;
  recentOfferCount: number;
  evidenceCount: number;
  userConfirmedProfile: boolean;
  explicitResourceRequest?: boolean;
  practiceFailed?: boolean;
  pathRequiresResource?: boolean;
  sourceContext?: LearnOSTurnSourceContext | null;
}

export function buildObservation(input: Pick<LearnOSTurnInput, "message" | "topic">): TeachingObservation {
  const topic = input.topic?.trim();
  if (topic) {
    return {
      text: `学生可能正在围绕「${topic}」形成新的理解缺口。`,
      source: "rule",
      confidence: 0.68,
    };
  }

  const text = input.message.trim();
  return {
    text: text ? "学生给出了新的学习信号，先观察是否会持续出现。" : "当前缺少明确学习信号。",
    source: "fallback",
    confidence: text ? 0.52 : 0.2,
  };
}

export function runLearnOSTurn(input: LearnOSTurnInput) {
  const observation = buildObservation(input);
  const profileWrite = decideProfileWrite({
    evidenceCount: input.evidenceCount,
    userConfirmed: input.userConfirmedProfile,
    source: "conversation",
  });
  const offer = decideResourceOffer({
    resourceGateMode: input.resourceGateMode,
    explicitRequest: input.explicitResourceRequest === true,
    repeatedConfusionCount: input.repeatedConfusionCount,
    practiceFailed: input.practiceFailed === true,
    pathRequiresResource: input.pathRequiresResource === true,
    recentOfferCount: input.recentOfferCount,
  });
  const projection = projectTeachingTurn({
    observation,
    offer,
    collaborationSummary: "本轮暂未调用多智能体资源生成。",
  });
  const stateEvent = buildTurnStateEvent({
    studentId: input.studentId,
    observation,
    offer,
    topic: input.topic,
  });

  return {
    observation,
    profileWrite,
    offer,
    projection,
    stateEvent,
    workflowRequest: null,
    sourceContext: input.sourceContext ?? null,
  };
}
