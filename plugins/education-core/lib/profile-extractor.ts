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
};

const DIMENSION_LABELS: Record<DimensionKey, string> = {
  goals: "学习目标",
  subjects: "学习主题",
  knowledge_base: "知识基础",
  mastery: "掌握程度",
  weaknesses: "知识短板",
  error_patterns: "易错模式",
  cognitive_style: "认知风格",
  preferences: "学习偏好",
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

function valuesFromMastery(mastery: unknown) {
  if (!mastery || typeof mastery !== "object" || Array.isArray(mastery)) return [];
  return Object.entries(mastery as Record<string, unknown>).map(([topic, value]) => `${topic}: ${value}`);
}

function meaningfulValues(values: string[]) {
  return unique(values).filter((value) => !includesAny(value, [
    "待观察",
    "待评估",
    "未明确",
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
    fact: `学习者 ${studentId} 的${item.label || item.key}：${values.join("、")}。`,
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
  const joined = [conversationText, summary, JSON.stringify(assessment)].filter(Boolean).join(" ");
  const refs = sourceRefs(input, assessment);

  const goals = [
    includesAny(joined, ["目标", "goal", "通过", "掌握"]) ? "达成当前课程目标" : "保持持续学习进展",
  ];
  const subjects = unique([
    assessment.subject,
    includesAny(joined, ["TypeScript", "typescript"]) ? "TypeScript" : "",
    includesAny(joined, ["数据结构", "data structure"]) ? "数据结构" : "",
    includesAny(joined, ["递归", "recursion"]) ? "递归" : "",
    includesAny(joined, ["复杂度", "Big-O", "big o"]) ? "复杂度分析" : "",
  ]);
  const knowledgeBase = unique([
    includesAny(joined, ["计算机专业", "computer science", "computer-science"]) ? "计算机专业背景" : "",
    includesAny(joined, ["JavaScript", "JS", "ES6"]) ? "具备 JavaScript 基础" : "",
    includesAny(joined, ["函数", "function"]) ? "理解函数基础" : "",
    includesAny(joined, ["数据结构", "data structure"]) ? "接触数据结构基础" : "",
  ]);
  const preferences = unique([
    includesAny(joined, ["例子", "example"]) ? "例子驱动讲解" : "",
    includesAny(joined, ["中文", "Chinese"]) ? "中文解释" : "",
    includesAny(joined, ["练习", "practice"]) ? "练习反馈" : "",
    includesAny(joined, ["项目", "project"]) ? "项目实操" : "",
  ]);
  const weaknesses = unique([
    includesAny(joined, ["容易错", "薄弱", "confusion", "missing"]) ? "存在稳定易错点" : "",
    ...(Array.isArray(assessment.errorPatterns) ? assessment.errorPatterns.map((item) => `易错：${item}`) : []),
  ]);
  const errorPatterns = unique([
    ...(Array.isArray(assessment.errorPatterns) ? assessment.errorPatterns.map(String) : []),
    includesAny(joined, ["base case", "终止条件"]) ? "递归终止条件遗漏" : "",
    includesAny(joined, ["Big-O", "复杂度"]) ? "复杂度分析混淆" : "",
  ]);
  const cognitiveStyle = unique([
    includesAny(joined, ["例子", "example"]) ? "示例驱动理解" : "",
    includesAny(joined, ["图", "visual", "图解", "思维导图"]) ? "图解辅助理解" : "",
    includesAny(joined, ["练习", "practice"]) ? "练习反馈巩固" : "",
  ]);
  const mastery = unique(valuesFromMastery(assessment.mastery));

  const dimensions = [
    dimension("goals", goals, [summary, conversationText], refs),
    dimension("subjects", subjects.length ? subjects : ["未明确学科"], [summary, conversationText], refs),
    dimension("knowledge_base", knowledgeBase.length ? knowledgeBase : ["知识基础待观察"], [summary, conversationText], refs),
    dimension("mastery", mastery.length ? mastery : ["掌握度待评估"], [JSON.stringify(assessment)], refs),
    dimension("weaknesses", weaknesses.length ? weaknesses : ["薄弱点待观察"], [summary, conversationText], refs),
    dimension("error_patterns", errorPatterns.length ? errorPatterns : ["易错模式待观察"], [summary, conversationText, JSON.stringify(assessment)], refs),
    dimension("cognitive_style", cognitiveStyle.length ? cognitiveStyle : ["认知风格待观察"], [summary, conversationText], refs),
    dimension("preferences", preferences.length ? preferences : ["偏好待观察"], [summary, conversationText], refs),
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
  };
  const factSummaries = memoryFacts.map((item: any) => item.fact);
  const pinCandidates = pinValues.length
    ? [`学习者 ${studentId} 需要重点跟踪：${pinValues.join("、")}。`]
    : [];

  return { profile, factSummaries, memoryFacts, pinCandidates };
}
