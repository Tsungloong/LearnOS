import type { ResourceOfferDecision, TeachingObservation } from "./types.ts";

export interface LearnOSStateEvent {
  type: "observation_created" | "resource_gate_suggested" | "review_completed";
  studentId: string;
  summary: string;
  reasons: string[];
  level: "observe" | "suggest" | "review";
}

export function buildTurnStateEvent(input: {
  studentId: string;
  observation: TeachingObservation;
  offer: ResourceOfferDecision;
  topic?: string;
}): LearnOSStateEvent {
  if (input.offer.allowed) {
    return {
      type: "resource_gate_suggested",
      studentId: input.studentId,
      summary: input.offer.summary,
      reasons: [
        input.topic ? `当前主题：${input.topic}` : "当前主题尚未稳定。",
        `触发原因：${input.offer.reasonCode}`,
        "资源仅作为轻量选择，用户未选择前不生成大资源。",
      ],
      level: "suggest",
    };
  }

  return {
    type: "observation_created",
    studentId: input.studentId,
    summary: input.observation.text,
    reasons: [
      input.topic ? `当前主题：${input.topic}` : "当前主题尚未稳定。",
      "本轮只做旁路教学观察，不打断学习过程。",
      "画像更新保持候选状态，不写入稳定长期画像。",
    ],
    level: "observe",
  };
}
