type SemanticDelta = {
  goals?: string[];
  subjects?: string[];
  knowledge_base?: string[];
  mastery?: string[];
  weaknesses?: string[];
  error_patterns?: string[];
  cognitive_style?: string[];
  preferences?: string[];
};

export type EducationSemanticEvaluation = {
  is_learning_context: boolean;
  confidence: number;
  topic: string;
  profile_delta: SemanticDelta;
  evidence: string[];
  recommended_next_step: string;
  resource_gate: "do_not_push" | "suggest" | "ask_user";
  source: "model" | "fallback";
  fallbackReason?: string;
};

function compact(value: unknown, fallback = "") {
  const text = String(value ?? "").replace(/\s+/g, " ").trim();
  return text || fallback;
}

function list(value: unknown) {
  if (!Array.isArray(value)) return [];
  return value.map((item) => compact(item)).filter(Boolean).slice(0, 8);
}

function confidence(value: unknown) {
  const number = Number(value);
  if (!Number.isFinite(number)) return 0;
  return Math.max(0, Math.min(1, number));
}

function normalizeResourceGate(value: unknown): EducationSemanticEvaluation["resource_gate"] {
  if (value === "suggest" || value === "ask_user") return value;
  return "do_not_push";
}

function normalizeEvaluation(value: any, source: EducationSemanticEvaluation["source"], fallbackReason?: string): EducationSemanticEvaluation {
  const delta = value?.profile_delta && typeof value.profile_delta === "object" && !Array.isArray(value.profile_delta)
    ? value.profile_delta
    : {};
  return {
    is_learning_context: value?.is_learning_context === true,
    confidence: confidence(value?.confidence),
    topic: compact(value?.topic),
    profile_delta: {
      goals: list(delta.goals),
      subjects: list(delta.subjects),
      knowledge_base: list(delta.knowledge_base),
      mastery: list(delta.mastery),
      weaknesses: list(delta.weaknesses),
      error_patterns: list(delta.error_patterns),
      cognitive_style: list(delta.cognitive_style),
      preferences: list(delta.preferences),
    },
    evidence: list(value?.evidence).slice(0, 4),
    recommended_next_step: compact(value?.recommended_next_step),
    resource_gate: normalizeResourceGate(value?.resource_gate),
    source,
    ...(fallbackReason ? { fallbackReason } : {}),
  };
}

function extractJson(text: string) {
  const raw = compact(text);
  if (!raw) throw new Error("empty model evaluation");
  const fenced = raw.match(/```(?:json)?\s*([\s\S]*?)```/i);
  const candidate = fenced ? fenced[1] : raw;
  const start = candidate.indexOf("{");
  const end = candidate.lastIndexOf("}");
  if (start < 0 || end < start) throw new Error("model evaluation did not contain a JSON object");
  return JSON.parse(candidate.slice(start, end + 1));
}

const FALLBACK_TERMS = [
  "\u5b66\u4e60",
  "\u81ea\u5b66",
  "\u8bfe\u7a0b",
  "\u638c\u63e1",
  "\u8584\u5f31",
  "\u5361\u4f4f",
  "\u7ec3\u4e60",
  "\u9519\u9898",
  "\u590d\u76d8",
  "\u76ee\u6807",
  "\u7406\u89e3",
  "\u6df7\u6dc6",
  "\u5165\u95e8",
  "\u9879\u76ee",
  "\u8003\u8bd5",
  "\u4e13\u4e1a",
  "typescript",
  "javascript",
  "python",
  "react",
];

function fallbackEvaluation(conversationText: string, reason: string): EducationSemanticEvaluation {
  const lower = conversationText.toLowerCase();
  const score = FALLBACK_TERMS.reduce((sum, term) => sum + (lower.includes(term.toLowerCase()) ? 1 : 0), 0);
  return normalizeEvaluation({
    is_learning_context: score >= 2 && conversationText.length >= 24,
    confidence: score >= 2 ? Math.min(0.7, 0.42 + score * 0.06) : 0.18,
    topic: "",
    profile_delta: {},
    evidence: score >= 2 ? [conversationText] : [],
    recommended_next_step: "",
    resource_gate: "do_not_push",
  }, "fallback", reason);
}

export async function evaluateEducationSemantics(input: {
  conversationText: string;
  summary?: string;
  sessionPath?: string;
  agentId?: string;
}, ctx: any): Promise<EducationSemanticEvaluation> {
  const conversationText = compact(input.conversationText);
  if (!conversationText) return fallbackEvaluation("", "empty_conversation");
  if (typeof ctx?.bus?.request !== "function") {
    return fallbackEvaluation(conversationText, "model_bus_unavailable");
  }

  const systemPrompt = [
    "\u4f60\u662f LearnOS \u6559\u80b2\u6838\u5fc3\u63d2\u4ef6\u7684\u65c1\u8def\u8bed\u4e49\u8bc4\u4f30\u5668\u3002",
    "\u4f60\u53ea\u505a\u53ef\u5ba1\u67e5\u7684\u5b66\u4e60\u4fe1\u53f7\u5224\u65ad\uff0c\u4e0d\u6539\u5199\u5e95\u5c42\u52a9\u624b\u8bbe\u5b9a\uff0c\u4e0d\u5199\u957f\u671f\u8bb0\u5fc6\u3002",
    "\u8bf7\u6839\u636e\u7528\u6237\u8bdd\u8bed\u5224\u65ad\u662f\u5426\u5b58\u5728\u5b66\u4e60\u3001\u81ea\u6211\u53cd\u601d\u3001\u77e5\u8bc6\u8584\u5f31\u70b9\u6216\u81ea\u5b66\u8def\u5f84\u4fe1\u53f7\u3002",
    "\u6ce8\u610f\uff1a\u7528\u6237\u4e0d\u4e00\u5b9a\u4f1a\u8bf4\u201c\u5b66\u4e60\u201d\u6216\u5b66\u79d1\u540d\u3002\u53ea\u8981\u8868\u8fbe\u4e86\u7406\u89e3\u56f0\u96be\u3001\u8fc1\u79fb\u65ad\u70b9\u3001\u63a8\u7406\u5361\u70b9\u3001\u9605\u8bfb\u5361\u70b9\u3001\u7ec3\u4e60\u9519\u8bef\u6216\u81ea\u6211\u53cd\u601d\uff0c\u5c31\u5e94\u89c6\u4e3a\u5b66\u4e60\u573a\u666f\u3002",
    "\u4f8b\u5982\u201c\u4ece\u5c0f\u4f8b\u5b50\u8df3\u5230\u901a\u7528\u8bf4\u6cd5\u5c31\u4e22\u7ebf\u201d\u662f\u8bc1\u660e/\u62bd\u8c61\u63a8\u7406\u56f0\u96be\uff1b\u201c\u957f\u53e5\u4e3b\u5e72\u6293\u4e0d\u7a33\u201d\u662f\u9605\u8bfb\u7406\u89e3\u56f0\u96be\u3002",
    "\u53ea\u6709\u996e\u98df\u3001\u5929\u6c14\u3001\u95f2\u804a\u3001\u65e5\u7a0b\u7b49\u6ca1\u6709\u8ba4\u77e5\u8fdb\u6b65\u76ee\u6807\u7684\u5185\u5bb9\uff0c\u624d\u5224\u4e3a\u975e\u5b66\u4e60\u3002",
    "\u4e0d\u8981\u56e0\u4e3a\u52a9\u624b\u56de\u590d\u6216\u666e\u901a\u95f2\u804a\u800c\u8bef\u5224\u4e3a\u5b66\u4e60\u3002",
    "\u5982\u679c\u5224\u5b9a\u4e3a\u5b66\u4e60\u573a\u666f\uff0cconfidence \u901a\u5e38\u4e0d\u5e94\u4f4e\u4e8e 0.6\uff0c\u5e76\u5fc5\u987b\u5728 evidence \u4e2d\u653e\u5165\u7528\u6237\u539f\u53e5\u6216\u7b80\u77ed\u8f6c\u8ff0\u3002",
    "\u53ea\u8f93\u51fa JSON\uff0c\u4e0d\u8981 markdown\u3002",
  ].join("\n");
  const userPrompt = [
    "\u8f93\u51fa\u5951\u7ea6\uff1a",
    "{\"is_learning_context\":boolean,\"confidence\":0-1,\"topic\":\"\",\"profile_delta\":{\"goals\":[],\"subjects\":[],\"knowledge_base\":[],\"mastery\":[],\"weaknesses\":[],\"error_patterns\":[],\"cognitive_style\":[],\"preferences\":[]},\"evidence\":[],\"recommended_next_step\":\"\",\"resource_gate\":\"do_not_push|suggest|ask_user\"}",
    "",
    "\u5f85\u8bc4\u4f30\u5bf9\u8bdd\uff1a",
    conversationText,
    input.summary ? `\n\u8865\u5145\u6458\u8981\uff1a${input.summary}` : "",
  ].join("\n");

  try {
    const result = await ctx.bus.request("model:sample-text", {
      systemPrompt,
      messages: [{ role: "user", content: userPrompt }],
      sessionPath: input.sessionPath,
      agentId: input.agentId,
      temperature: 0.1,
      maxTokens: 1400,
      operation: "education-semantic-evaluation",
    });
    const parsed = extractJson(String(result?.text ?? ""));
    return normalizeEvaluation(parsed, "model");
  } catch (error: any) {
    return fallbackEvaluation(conversationText, `model_evaluation_failed:${error?.message || "unknown"}`);
  }
}
