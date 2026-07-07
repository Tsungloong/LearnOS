import { projectTeachingTurn } from "./event-projection.ts";
import { decideProfileWrite, decideResourceOffer, type ResourceGateMode } from "./policy-gate.ts";
import { buildTurnStateEvent } from "./state-writer.ts";
import type { LearnOSTurnSourceContext, MisconceptionProbe, TeachingObservation } from "./types.ts";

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

function buildMisconceptionProbe(input: LearnOSTurnInput): MisconceptionProbe | null {
  if (input.practiceFailed !== true) return null;
  const topic = input.topic?.trim();
  return {
    specId: "misconception_probe",
    prompt: topic
      ? `请回看刚才关于「${topic}」的解题过程，指出你认为哪一步开始偏离；只描述判断依据，不需要马上修正。`
      : "请回看刚才的解题过程，指出你认为哪一步开始偏离；只描述判断依据，不需要马上修正。",
    confidence: 0.66,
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
  const probe = buildMisconceptionProbe(input);
  const projection = projectTeachingTurn({
    observation,
    offer,
    collaborationSummary: "本轮暂未调用多智能体资源生成。",
    probe,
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
    probe,
    stateEvent,
    workflowRequest: null,
    sourceContext: input.sourceContext ?? null,
  };
}
