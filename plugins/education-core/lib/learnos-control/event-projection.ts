import type { MisconceptionProbe, ResourceOfferDecision, TeachingObservation } from "./types.ts";

export interface TeachingTurnProjectionInput {
  observation: TeachingObservation;
  offer: ResourceOfferDecision;
  collaborationSummary?: string;
  probe?: MisconceptionProbe | null;
}

export interface TeachingTurnProjection {
  bubble: {
    text: string;
    tone: "calm";
    confidence: number;
  };
  resourceOffer: {
    visible: boolean;
    title: string;
    summary: string;
    choices: ResourceOfferDecision["choices"];
  };
  collaboration: {
    text: string;
  };
  probe: {
    visible: boolean;
    text: string;
  };
}

function compact(value: unknown, fallback = "") {
  const text = String(value ?? "").replace(/\s+/g, " ").trim();
  return text || fallback;
}

export function projectTeachingTurn(input: TeachingTurnProjectionInput): TeachingTurnProjection {
  return {
    bubble: {
      text: compact(input.observation.text, "继续观察学习状态。"),
      tone: "calm",
      confidence: Number(input.observation.confidence || 0),
    },
    resourceOffer: {
      visible: input.offer.allowed,
      title: input.offer.allowed ? "可以换一种学习动作" : "继续当前对话",
      summary: compact(input.offer.summary, "当前不打断学习过程。"),
      choices: input.offer.choices.map((choice) => ({ ...choice })),
    },
    collaboration: {
      text: compact(input.collaborationSummary, "本轮暂未调用多智能体。"),
    },
    probe: {
      visible: Boolean(input.probe),
      text: input.probe ? compact(input.probe.prompt) : "",
    },
  };
}
