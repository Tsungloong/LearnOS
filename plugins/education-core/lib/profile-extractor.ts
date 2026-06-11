import { scrubPII } from "../../../lib/pii-guard.ts";

const DIMENSION_KEYS = ["goals", "subjects", "preferences", "strengths", "weaknesses", "mastery"] as const;

type DimensionKey = typeof DIMENSION_KEYS[number];

type ProfileInput = {
  studentId: string;
  conversationText?: string;
  summary?: string;
  assessmentResult?: Record<string, any> | null;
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

function valuesFromMastery(mastery: unknown) {
  if (!mastery || typeof mastery !== "object" || Array.isArray(mastery)) return [];
  return Object.entries(mastery as Record<string, unknown>).map(([topic, value]) => `${topic}: ${value}`);
}

function dimension(key: DimensionKey, values: string[], evidence: string[]) {
  return {
    key,
    values: unique(values),
    evidence: safeEvidence(evidence),
    updatedAt: new Date().toISOString(),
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
  const preferences = unique([
    includesAny(joined, ["例子", "example"]) ? "例子驱动讲解" : "",
    includesAny(joined, ["中文", "Chinese"]) ? "中文解释" : "",
    includesAny(joined, ["练习", "practice"]) ? "练习反馈" : "",
  ]);
  const strengths = unique([
    includesAny(joined, ["完成度较高", "完成", "擅长", "较高"]) ? "编程练习完成度较高" : "",
    ...valuesFromMastery(assessment.mastery).filter((item) => {
      const n = Number(item.split(":").at(-1));
      return Number.isFinite(n) && n >= 0.6;
    }).map((item) => `掌握较好：${item}`),
  ]);
  const weaknesses = unique([
    includesAny(joined, ["容易错", "薄弱", "confusion", "missing"]) ? "存在稳定易错点" : "",
    ...(Array.isArray(assessment.errorPatterns) ? assessment.errorPatterns.map((item) => `易错：${item}`) : []),
  ]);
  const mastery = unique(valuesFromMastery(assessment.mastery));

  const dimensions = [
    dimension("goals", goals, [summary, conversationText]),
    dimension("subjects", subjects.length ? subjects : ["未明确学科"], [summary, conversationText]),
    dimension("preferences", preferences.length ? preferences : ["偏好待观察"], [summary, conversationText]),
    dimension("strengths", strengths.length ? strengths : ["优势待观察"], [summary, conversationText]),
    dimension("weaknesses", weaknesses.length ? weaknesses : ["薄弱点待观察"], [summary, conversationText]),
    dimension("mastery", mastery.length ? mastery : ["掌握度待评估"], [JSON.stringify(assessment)]),
  ];

  const profile = {
    schemaVersion: 1,
    studentId,
    updatedAt: new Date().toISOString(),
    dimensions,
  };
  const factSummaries = [
    `学生 ${studentId} 的学习目标：${dimensions[0].values.join("、")}。`,
    `学生 ${studentId} 的学习偏好：${dimensions[2].values.join("、")}。`,
    `学生 ${studentId} 的薄弱点：${dimensions[4].values.join("、")}。`,
  ];
  const pinCandidates = [
    `学生 ${studentId} 需要重点跟踪：${dimensions[4].values.join("、")}。`,
  ];

  return { profile, factSummaries, pinCandidates };
}
