import { scrubPII } from "./pii.ts";

const DIMENSION_KEYS = [
  "goals",
  "subjects",
  "knowledge_base",
  "mastery",
  "weaknesses",
  "error_patterns",
  "cognitive_style",
  "preferences",
] as const;

type DimensionKey = typeof DIMENSION_KEYS[number];

type ProfileInput = {
  studentId: string;
  conversationText?: string;
  summary?: string;
  assessmentResult?: Record<string, any> | null;
  semanticEvaluation?: Record<string, any> | null;
};

const DIMENSION_LABELS: Record<DimensionKey, string> = {
  goals: "\u5b66\u4e60\u76ee\u6807",
  subjects: "\u5b66\u4e60\u4e3b\u9898",
  knowledge_base: "\u77e5\u8bc6\u57fa\u7840",
  mastery: "\u638c\u63e1\u7a0b\u5ea6",
  weaknesses: "\u77e5\u8bc6\u77ed\u677f",
  error_patterns: "\u6613\u9519\u6a21\u5f0f",
  cognitive_style: "\u8ba4\u77e5\u98ce\u683c",
  preferences: "\u5b66\u4e60\u504f\u597d",
};

function compactText(value: unknown): string {
  return String(value ?? "").replace(/\s+/g, " ").trim();
}

function includesAny(text: string, keywords: string[]) {
  return keywords.some((keyword) => text.toLowerCase().includes(keyword.toLowerCase()));
}

function unique(values: string[]) {
  return [...new Set(values.map(compactText).filter(Boolean))];
}

function safeEvidence(values: string[]) {
  return unique(values).map((value) => scrubPII(value).cleaned.slice(0, 280)).slice(0, 3);
}

function sourceRefs(input: ProfileInput, assessment: Record<string, any>) {
  return [
    compactText(input.conversationText) ? { kind: "conversation", source: "conversationText" } : null,
    compactText(input.summary) ? { kind: "summary", source: "summary" } : null,
    Object.keys(assessment).length > 0 ? { kind: "assessment", source: "assessmentResult" } : null,
  ].filter(Boolean);
}

function evidenceWhen(condition: boolean, text: string) {
  return condition && compactText(text) ? [text] : [];
}

function valuesFromMastery(mastery: unknown) {
  if (!mastery || typeof mastery !== "object" || Array.isArray(mastery)) return [];
  return Object.entries(mastery as Record<string, unknown>).map(([topic, value]) => `${topic}: ${value}`);
}

function valuesFromDelta(delta: any, key: DimensionKey) {
  if (!delta || typeof delta !== "object" || Array.isArray(delta)) return [];
  return Array.isArray(delta[key]) ? delta[key].map(String) : [];
}

function meaningfulValues(values: string[]) {
  return unique(values).filter((value) => !includesAny(value, [
    "\u5f85\u89c2\u5bdf",
    "\u5f85\u8bc4\u4f30",
    "\u672a\u660e\u786e",
  ]));
}

function confidenceFor(values: string[], evidence: string[], refs: any[]) {
  const meaningful = meaningfulValues(values);
  let score = meaningful.length > 0 ? 0.58 : 0.32;
  if (meaningful.length > 1) score += 0.08;
  if (safeEvidence(evidence).length > 0) score += 0.12;
  if (refs.length > 1) score += 0.12;
  return Number(Math.min(0.9, score).toFixed(2));
}

function statusFor(confidence: number) {
  if (confidence >= 0.74) return "stable";
  if (confidence >= 0.5) return "observed";
  return "needs_review";
}

function dimension(key: DimensionKey, values: string[], evidence: string[], refs: any[]) {
  const cleanedValues = unique(values);
  const cleanedEvidence = safeEvidence(evidence);
  const confidence = confidenceFor(cleanedValues, cleanedEvidence, refs);
  return {
    key,
    label: DIMENSION_LABELS[key],
    values: cleanedValues,
    evidence: cleanedEvidence,
    confidence,
    sourceRefs: refs,
    status: statusFor(confidence),
    updatedAt: new Date().toISOString(),
  };
}

function memoryFactForDimension(studentId: string, item: any) {
  const values = meaningfulValues(Array.isArray(item.values) ? item.values : []);
  if (values.length === 0) return null;
  return {
    fact: `\u5b66\u4e60\u8005 ${studentId} \u7684${item.label || item.key}\uff1a${values.join("\u3001")}\u3002`,
    tags: [
      "education",
      "education.profile",
      `student:${studentId}`,
      `dimension:${item.key}`,
      "schema:education-profile-v2",
    ],
  };
}

export function extractStudentProfile(input: ProfileInput) {
  const studentId = compactText(input.studentId);
  if (!studentId) throw new Error("studentId is required");

  const conversationText = compactText(input.conversationText);
  const summary = compactText(input.summary);
  const assessment = input.assessmentResult && typeof input.assessmentResult === "object"
    ? input.assessmentResult
    : {};
  const semantic = input.semanticEvaluation && typeof input.semanticEvaluation === "object"
    ? input.semanticEvaluation
    : {};
  const semanticDelta = semantic.profile_delta && typeof semantic.profile_delta === "object" && !Array.isArray(semantic.profile_delta)
    ? semantic.profile_delta
    : {};
  const semanticEvidence = Array.isArray(semantic.evidence) ? semantic.evidence.map(String) : [];
  const joined = [conversationText, summary, JSON.stringify(assessment)].filter(Boolean).join(" ");
  const refs = sourceRefs(input, assessment);

  const goals = unique([
    ...valuesFromDelta(semanticDelta, "goals"),
    assessment.goal,
    includesAny(joined, ["\u5165\u95e8", "\u76ee\u6807", "goal", "\u8fbe\u5230", "\u638c\u63e1"]) ? "\u8fbe\u6210\u5f53\u524d\u5b66\u4e60\u76ee\u6807" : "",
    includesAny(joined, ["\u81ea\u5b66", "self-learning", "\u7cfb\u7edf\u5b66"]) ? "\u4fdd\u6301\u53ef\u6301\u7eed\u81ea\u5b66\u8fdb\u5c55" : "",
  ]);
  const subjects = unique([
    ...valuesFromDelta(semanticDelta, "subjects"),
    assessment.subject,
    includesAny(joined, ["TypeScript", "typescript", "ts "]) ? "TypeScript" : "",
    includesAny(joined, ["JavaScript", "javascript", "JS", "ES6"]) ? "JavaScript" : "",
    includesAny(joined, ["React", "react"]) ? "React" : "",
    includesAny(joined, ["\u6570\u636e\u7ed3\u6784", "\u4e8c\u53c9\u6811", "\u904d\u5386", "data structure"]) ? "\u6570\u636e\u7ed3\u6784" : "",
    includesAny(joined, ["\u9012\u5f52", "\u8fd4\u56de\u9ad8\u5ea6", "\u5224\u65ad\u5e73\u8861", "recursion"]) ? "\u9012\u5f52" : "",
    includesAny(joined, ["\u590d\u6742\u5ea6", "Big-O", "big o"]) ? "\u590d\u6742\u5ea6\u5206\u6790" : "",
    includesAny(joined, ["\u82f1\u8bed", "\u9605\u8bfb", "\u957f\u53e5", "\u63a8\u65ad\u9898"]) ? "\u82f1\u8bed\u9605\u8bfb" : "",
    includesAny(joined, ["\u7ebf\u6027\u4ee3\u6570", "\u7279\u5f81\u503c", "\u7279\u5f81\u5411\u91cf"]) ? "\u7ebf\u6027\u4ee3\u6570" : "",
  ]);
  const knowledgeBase = unique([
    ...valuesFromDelta(semanticDelta, "knowledge_base"),
    includesAny(joined, ["\u8ba1\u7b97\u673a\u4e13\u4e1a", "computer science", "computer-science"]) ? "\u8ba1\u7b97\u673a\u4e13\u4e1a\u80cc\u666f" : "",
    includesAny(joined, ["JavaScript", "JS", "ES6"]) ? "\u5177\u5907 JavaScript \u57fa\u7840" : "",
    includesAny(joined, ["\u51fd\u6570", "function"]) ? "\u7406\u89e3\u51fd\u6570\u57fa\u7840" : "",
    includesAny(joined, ["\u6570\u636e\u7ed3\u6784", "\u4e8c\u53c9\u6811", "data structure"]) ? "\u63a5\u89e6\u6570\u636e\u7ed3\u6784\u57fa\u7840" : "",
    includesAny(joined, ["\u5355\u8bcd\u5927\u6982\u80fd\u8ba4", "\u516c\u5f0f\u80fd\u5957", "\u80fd\u5957"]) ? "\u5df2\u6709\u90e8\u5206\u57fa\u7840\uff0c\u4f46\u6982\u5ff5\u8fc1\u79fb\u4e0d\u7a33" : "",
  ]);
  const preferences = unique([
    ...valuesFromDelta(semanticDelta, "preferences"),
    includesAny(joined, ["\u4f8b\u5b50", "example"]) ? "\u4f8b\u5b50\u9a71\u52a8\u8bb2\u89e3" : "",
    includesAny(joined, ["\u4e2d\u6587", "Chinese"]) ? "\u4e2d\u6587\u89e3\u91ca" : "",
    includesAny(joined, ["\u7ec3\u4e60", "practice"]) ? "\u7ec3\u4e60\u53cd\u9988" : "",
    includesAny(joined, ["\u9879\u76ee", "project", "\u5c0f\u9879\u76ee"]) ? "\u9879\u76ee\u5b9e\u64cd" : "",
    includesAny(joined, ["\u5237\u9898", "\u9898"]) ? "\u9898\u76ee\u9a71\u52a8\u5de9\u56fa" : "",
    includesAny(joined, ["\u51e0\u4f55\u610f\u4e49", "\u56fe\u89e3", "\u4e3b\u5e72"]) ? "\u9700\u8981\u7ed3\u6784\u5316\u56fe\u89e3" : "",
  ]);
  const weaknesses = unique([
    ...valuesFromDelta(semanticDelta, "weaknesses"),
    includesAny(joined, ["\u5bb9\u6613\u9519", "\u8584\u5f31", "\u77ed\u677f", "\u5361\u4f4f", "\u7ed5", "\u4e0d\u592a\u8e0f\u5b9e", "\u4e0d\u660e\u767d", "\u5206\u4e0d\u6e05", "confusion", "missing"]) ? "\u5b58\u5728\u7a33\u5b9a\u6613\u9519\u70b9" : "",
    includesAny(joined, ["extends", "\u6cdb\u578b", "keyof"]) ? "\u5bb9\u6613\u6df7\u6dc6 TypeScript \u6cdb\u578b\u7ea6\u675f\u4e0e\u5c5e\u6027\u952e\u5173\u7cfb" : "",
    includesAny(joined, ["\u4e8c\u53c9\u6811", "\u8fd4\u56de\u9ad8\u5ea6", "\u5224\u65ad\u5e73\u8861", "\u9012\u5f52\u5c31\u5f00\u59cb\u4e71"]) ? "\u4e8c\u53c9\u6811\u9012\u5f52\u8fd4\u56de\u503c\u548c\u72b6\u6001\u8f6c\u6362\u4e0d\u7a33" : "",
    includesAny(joined, ["\u957f\u53e5\u4e3b\u5e72", "\u4e3b\u5e72\u603b\u6293\u4e0d\u7a33", "\u63a8\u65ad\u9898"]) ? "\u82f1\u8bed\u957f\u53e5\u4e3b\u5e72\u548c\u63a8\u65ad\u4f9d\u636e\u63d0\u53d6\u4e0d\u7a33" : "",
    includesAny(joined, ["\u7279\u5f81\u503c", "\u7279\u5f81\u5411\u91cf", "\u51e0\u4f55\u610f\u4e49"]) ? "\u7279\u5f81\u503c\u4e0e\u7279\u5f81\u5411\u91cf\u7684\u6982\u5ff5\u610f\u4e49\u5c1a\u672a\u5efa\u7acb" : "",
    includesAny(joined, ["useEffect", "useeffect", "\u4f9d\u8d56", "\u7ec4\u4ef6\u4f20\u503c", "\u72b6\u6001\u4e00\u591a\u5c31\u4e71"]) ? "React \u7ec4\u4ef6\u72b6\u6001\u6d41\u548c useEffect \u4f9d\u8d56\u5173\u7cfb\u4e0d\u7a33" : "",
    ...(Array.isArray(assessment.errorPatterns) ? assessment.errorPatterns.map((item) => `\u6613\u9519\uff1a${item}`) : []),
  ]);
  const errorPatterns = unique([
    ...valuesFromDelta(semanticDelta, "error_patterns"),
    ...(Array.isArray(assessment.errorPatterns) ? assessment.errorPatterns.map(String) : []),
    includesAny(joined, ["extends", "\u6cdb\u578b", "keyof"]) ? "\u5bf9 keyof \u548c extends \u7684\u7f16\u8bd1\u671f\u7ea6\u675f\u5173\u7cfb\u4e0d\u7a33\u5b9a" : "",
    includesAny(joined, ["base case", "\u7ec8\u6b62\u6761\u4ef6", "\u9012\u5f52", "\u8fd4\u56de\u9ad8\u5ea6", "\u5e73\u8861"]) ? "\u9012\u5f52\u8fd4\u56de\u503c\u3001\u7ec8\u6b62\u6761\u4ef6\u6216\u72b6\u6001\u5408\u5e76\u5bb9\u6613\u8131\u8282" : "",
    includesAny(joined, ["Big-O", "\u590d\u6742\u5ea6"]) ? "\u590d\u6742\u5ea6\u5206\u6790\u6df7\u6dc6" : "",
    includesAny(joined, ["\u957f\u53e5", "\u4e3b\u5e72", "\u63a8\u65ad\u9898"]) ? "\u9605\u8bfb\u65f6\u53ef\u80fd\u5148\u88ab\u5c40\u90e8\u8bcd\u4e49\u5e26\u8d70\uff0c\u5ffd\u7565\u53e5\u5b50\u4e3b\u5e72\u548c\u63a8\u65ad\u8bc1\u636e" : "",
    includesAny(joined, ["\u7279\u5f81\u503c", "\u7279\u5f81\u5411\u91cf", "\u516c\u5f0f\u80fd\u5957"]) ? "\u4f1a\u5957\u516c\u5f0f\u4f46\u6ca1\u628a\u7ebf\u6027\u53d8\u6362\u7684\u51e0\u4f55\u610f\u4e49\u8fde\u8d77\u6765" : "",
    includesAny(joined, ["useEffect", "useeffect", "\u4f9d\u8d56", "\u62a5\u8b66\u544a"]) ? "useEffect \u4f9d\u8d56\u6570\u7ec4\u548c\u72b6\u6001\u66f4\u65b0\u89e6\u53d1\u5173\u7cfb\u5bb9\u6613\u5224\u65ad\u5931\u8bef" : "",
  ]);
  const cognitiveStyle = unique([
    ...valuesFromDelta(semanticDelta, "cognitive_style"),
    includesAny(joined, ["\u4f8b\u5b50", "example"]) ? "\u793a\u4f8b\u9a71\u52a8\u7406\u89e3" : "",
    includesAny(joined, ["\u56fe", "visual", "\u56fe\u89e3", "\u601d\u7ef4\u5bfc\u56fe", "\u51e0\u4f55\u610f\u4e49", "\u4e3b\u5e72"]) ? "\u56fe\u89e3\u8f85\u52a9\u7406\u89e3" : "",
    includesAny(joined, ["\u7ec3\u4e60", "practice"]) ? "\u7ec3\u4e60\u53cd\u9988\u5de9\u56fa" : "",
    includesAny(joined, ["\u590d\u76d8", "\u53cd\u601d"]) ? "\u590d\u76d8\u5f0f\u81ea\u6211\u53cd\u601d" : "",
  ]);
  const mastery = unique([
    ...valuesFromDelta(semanticDelta, "mastery"),
    ...valuesFromMastery(assessment.mastery),
  ]);

  const dimensions = [
    dimension("goals", goals.length ? goals : ["\u4fdd\u6301\u6301\u7eed\u5b66\u4e60\u8fdb\u5c55"], semanticEvidence.length ? semanticEvidence : evidenceWhen(goals.length > 0, summary || conversationText), refs),
    dimension("subjects", subjects.length ? subjects : ["\u672a\u660e\u786e\u5b66\u79d1"], semanticEvidence.length ? semanticEvidence : evidenceWhen(subjects.length > 0, conversationText || summary), refs),
    dimension("knowledge_base", knowledgeBase.length ? knowledgeBase : ["\u77e5\u8bc6\u57fa\u7840\u5f85\u89c2\u5bdf"], semanticEvidence.length ? semanticEvidence : evidenceWhen(knowledgeBase.length > 0, conversationText || summary), refs),
    dimension("mastery", mastery.length ? mastery : ["\u638c\u63e1\u5ea6\u5f85\u8bc4\u4f30"], evidenceWhen(mastery.length > 0, JSON.stringify(assessment)), refs),
    dimension("weaknesses", weaknesses.length ? weaknesses : ["\u8584\u5f31\u70b9\u5f85\u89c2\u5bdf"], semanticEvidence.length ? semanticEvidence : evidenceWhen(weaknesses.length > 0, conversationText || summary), refs),
    dimension("error_patterns", errorPatterns.length ? errorPatterns : ["\u6613\u9519\u6a21\u5f0f\u5f85\u89c2\u5bdf"], semanticEvidence.length ? semanticEvidence : evidenceWhen(errorPatterns.length > 0, conversationText || summary || JSON.stringify(assessment)), refs),
    dimension("cognitive_style", cognitiveStyle.length ? cognitiveStyle : ["\u8ba4\u77e5\u98ce\u683c\u5f85\u89c2\u5bdf"], semanticEvidence.length ? semanticEvidence : evidenceWhen(cognitiveStyle.length > 0, conversationText || summary), refs),
    dimension("preferences", preferences.length ? preferences : ["\u504f\u597d\u5f85\u89c2\u5bdf"], semanticEvidence.length ? semanticEvidence : evidenceWhen(preferences.length > 0, conversationText || summary), refs),
  ];
  const memoryFacts = dimensions.map((item) => memoryFactForDimension(studentId, item)).filter(Boolean);
  const pinValues = meaningfulValues([
    ...weaknesses,
    ...errorPatterns,
  ]).slice(0, 4);
  const confidence = Number((dimensions.reduce((sum, item) => sum + item.confidence, 0) / dimensions.length).toFixed(2));

  const profile = {
    schemaVersion: 2,
    studentId,
    updatedAt: new Date().toISOString(),
    projection: {
      kind: "education_profile_projection",
      source: "hana_memory",
      factStore: "facts.db",
      structuredStore: "profile.json",
    },
    confidence,
    sourceRefs: refs,
    dimensions,
    semanticEvaluation: Object.keys(semantic).length > 0 ? {
      confidence: typeof semantic.confidence === "number" ? semantic.confidence : null,
      source: semantic.source || null,
      recommendedNextStep: semantic.recommended_next_step || "",
      resourceGate: semantic.resource_gate || "do_not_push",
    } : null,
  };
  const factSummaries = memoryFacts.map((item: any) => item.fact);
  const pinCandidates = pinValues.length
    ? [`\u5b66\u4e60\u8005 ${studentId} \u9700\u8981\u91cd\u70b9\u8ddf\u8e2a\uff1a${pinValues.join("\u3001")}\u3002`]
    : [];

  return { profile, factSummaries, memoryFacts, pinCandidates };
}
