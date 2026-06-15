import { randomUUID } from "node:crypto";
import type { EducationDataAccess } from "./education-data-access.ts";
import { assertSafePathId } from "./education-ids.ts";
import { scrubPII } from "./pii.ts";

function compact(value: unknown) {
  return String(value ?? "").replace(/\s+/g, " ").trim();
}

function scoreFromEvidence(entry: any) {
  if (typeof entry.score === "number" && typeof entry.maxScore === "number" && entry.maxScore > 0) {
    return Math.max(0, Math.min(1, entry.score / entry.maxScore));
  }
  if (typeof entry.score === "number") return Math.max(0, Math.min(1, entry.score));
  if (entry.correct === true || entry.passed === true) return 1;
  if (entry.correct === false || entry.passed === false) return 0;
  return null;
}

function average(values: number[]) {
  return values.reduce((sum, value) => sum + value, 0) / values.length;
}

function masteryTopic(value: string) {
  const index = value.indexOf(":");
  return index > 0 ? compact(value.slice(0, index)) : null;
}

const DIMENSION_LABELS: Record<string, string> = {
  goals: "学习目标",
  subjects: "学习主题",
  knowledge_base: "知识基础",
  mastery: "掌握程度",
  weaknesses: "知识短板",
  error_patterns: "易错模式",
  cognitive_style: "认知风格",
  preferences: "学习偏好",
};

const DIMENSION_KEYS = [
  "goals",
  "subjects",
  "knowledge_base",
  "mastery",
  "weaknesses",
  "error_patterns",
  "cognitive_style",
  "preferences",
];

function mergeDimensionValues(key: string, currentValues: string[], nextValues: string[]) {
  if (key !== "mastery") {
    return [...new Set([...currentValues, ...nextValues].map(compact).filter(Boolean))];
  }
  const byTopic = new Map<string, string>();
  const untitled = [];
  for (const value of [...currentValues, ...nextValues].map(compact).filter(Boolean)) {
    const topic = masteryTopic(value);
    if (topic) byTopic.set(topic, value);
    else untitled.push(value);
  }
  return [...new Set([...byTopic.values(), ...untitled])];
}

function safeEvidence(values: unknown[]) {
  const seen = new Set<string>();
  const out: string[] = [];
  for (const value of values) {
    const cleaned = scrubPII(compact(value)).cleaned.slice(0, 280);
    if (!cleaned || seen.has(cleaned)) continue;
    seen.add(cleaned);
    out.push(cleaned);
    if (out.length >= 3) break;
  }
  return out;
}

function upsertDimension(profile: any, key: string, values: string[]) {
  const dimensions = Array.isArray(profile.dimensions) ? [...profile.dimensions] : [];
  const index = dimensions.findIndex((item) => item.key === key);
  const now = new Date().toISOString();
  const current = index >= 0
    ? dimensions[index]
    : {
      key,
      label: DIMENSION_LABELS[key] || key,
      values: [],
      evidence: [],
      confidence: 0.58,
      sourceRefs: [{ kind: "assessment", source: "assess-learning" }],
      status: "observed",
      updatedAt: now,
    };
  const merged = mergeDimensionValues(key, Array.isArray(current.values) ? current.values : [], values);
  const evidence = safeEvidence([
    ...(Array.isArray(current.evidence) ? current.evidence : []),
    ...values.map(compact).filter(Boolean),
  ]);
  const sourceRefs = Array.isArray(current.sourceRefs) && current.sourceRefs.length > 0
    ? current.sourceRefs
    : [{ kind: "assessment", source: "assess-learning" }];
  const next = {
    ...current,
    label: current.label || DIMENSION_LABELS[key] || key,
    values: merged,
    evidence,
    confidence: typeof current.confidence === "number" ? current.confidence : 0.58,
    sourceRefs,
    status: current.status || "observed",
    updatedAt: now,
  };
  if (index >= 0) dimensions[index] = next;
  else dimensions.push(next);
  return { ...profile, dimensions, updatedAt: now };
}

function makeDimension(key: string, now: string, current: any = {}) {
  const sourceRefs = Array.isArray(current.sourceRefs) && current.sourceRefs.length > 0
    ? current.sourceRefs
    : [{ kind: "assessment", source: "assess-learning" }];
  return {
    key,
    label: current.label || DIMENSION_LABELS[key] || key,
    values: Array.isArray(current.values) ? current.values : [],
    evidence: safeEvidence(Array.isArray(current.evidence) ? current.evidence : []),
    confidence: typeof current.confidence === "number" ? current.confidence : 0.32,
    sourceRefs,
    status: current.status || "needs_review",
    updatedAt: current.updatedAt || now,
  };
}

function mergeLegacyStrengthsIntoKnowledgeBase(dimensions: any[], existingByKey: Map<any, any>, now: string) {
  const strengths = existingByKey.get("strengths");
  if (!strengths || !Array.isArray(strengths.values) || strengths.values.length === 0) return dimensions;
  return dimensions.map((dimension) => {
    if (dimension.key !== "knowledge_base") return dimension;
    const legacySource = { kind: "legacy_dimension", source: "strengths" };
    const sourceRefs = Array.isArray(dimension.sourceRefs) ? [...dimension.sourceRefs] : [];
    const hasLegacySource = sourceRefs.some((ref) => ref?.kind === legacySource.kind && ref?.source === legacySource.source);
    return {
      ...dimension,
      values: mergeDimensionValues("knowledge_base", dimension.values || [], strengths.values),
      evidence: safeEvidence([
        ...(Array.isArray(dimension.evidence) ? dimension.evidence : []),
        ...(Array.isArray(strengths.evidence) ? strengths.evidence : []),
        ...strengths.values.map(compact).filter(Boolean),
      ]),
      confidence: Math.max(
        typeof dimension.confidence === "number" ? dimension.confidence : 0.32,
        typeof strengths.confidence === "number" ? strengths.confidence : 0.58,
      ),
      sourceRefs: hasLegacySource ? sourceRefs : [...sourceRefs, legacySource],
      status: dimension.status === "stable" || strengths.status === "stable" ? "stable" : dimension.status,
      updatedAt: now,
    };
  });
}

function normalizeProfileProjection(rawProfile: any, studentId: string, now: string) {
  const existing = Array.isArray(rawProfile?.dimensions) ? rawProfile.dimensions : [];
  const byKey = new Map(existing.map((item) => [item?.key, item]));
  const dimensions = mergeLegacyStrengthsIntoKnowledgeBase(
    DIMENSION_KEYS.map((key) => makeDimension(key, now, byKey.get(key))),
    byKey,
    now,
  );
  return {
    ...(rawProfile || {}),
    schemaVersion: 2,
    studentId,
    updatedAt: rawProfile?.updatedAt || now,
    projection: rawProfile?.projection || {
      kind: "education_profile_projection",
      source: "hana_memory",
      factStore: "facts.db",
      structuredStore: "profile.json",
    },
    confidence: typeof rawProfile?.confidence === "number" ? rawProfile.confidence : 0.32,
    sourceRefs: Array.isArray(rawProfile?.sourceRefs) && rawProfile.sourceRefs.length > 0
      ? rawProfile.sourceRefs
      : [{ kind: "assessment", source: "assess-learning" }],
    dimensions,
  };
}

function updatePathFromAssessment(dataAccess: EducationDataAccess, studentId: string, pathId: string | null, assessment: any) {
  if (!pathId) return null;
  const wrapper = dataAccess.readLearningPath(studentId, pathId);
  if (!wrapper?.current) return null;
  const completedTopics = new Set(assessment.masteryUpdates.filter((item) => item.mastery >= 0.6).map((item) => item.topic));
  const steps = wrapper.current.steps.map((step) => {
    if (step.status === "completed") return step;
    return completedTopics.has(step.topic) || step.type === "review"
      ? { ...step, status: "completed" }
      : { ...step, status: "pending" };
  });
  const status = steps.every((step) => step.status === "completed") ? "completed" : "in_progress";
  const next = {
    ...wrapper.current,
    status,
    updatedAt: new Date().toISOString(),
    steps,
    todoItems: steps.map((step) => ({
      content: step.title,
      activeForm: step.activeForm,
      status: step.status,
    })),
  };
  dataAccess.writeLearningPath(next);
  return next;
}

export function assessLearning(dataAccess: EducationDataAccess, input: any = {}) {
  const studentId = compact(input.studentId);
  if (!studentId) throw new Error("studentId is required");
  const evidence = Array.isArray(input.evidence) ? input.evidence : [];
  const scoresByTopic = new Map<string, number[]>();
  const errorPatterns = [];

  for (const entry of evidence) {
    const topic = compact(entry?.topic || input.topic || "general");
    const score = scoreFromEvidence(entry);
    if (score !== null) {
      if (!scoresByTopic.has(topic)) scoresByTopic.set(topic, []);
      scoresByTopic.get(topic)!.push(score);
    }
    const errorPattern = compact(entry?.errorPattern);
    if (errorPattern) errorPatterns.push(errorPattern);
  }

  const masteryUpdates = [...scoresByTopic.entries()].map(([topic, scores]) => ({
    topic,
    mastery: Number(average(scores).toFixed(2)),
  }));
  const now = new Date().toISOString();
  const pathId = compact(input.pathId) || null;
  if (pathId) assertSafePathId(pathId);
  const assessment = {
    schemaVersion: 1,
    assessmentId: `assessment-${randomUUID()}`,
    studentId,
    pathId,
    createdAt: now,
    evidence,
    masteryUpdates,
    errorPatterns: [...new Set(errorPatterns)],
  };

  const profileWrapper = dataAccess.readProfile(studentId);
  let profile = normalizeProfileProjection(profileWrapper.current, studentId, now);
  if (masteryUpdates.length > 0) {
    profile = upsertDimension(profile, "mastery", masteryUpdates.map((item) => `${item.topic}: ${item.mastery}`));
  }
  if (assessment.errorPatterns.length > 0) {
    profile = upsertDimension(profile, "weaknesses", assessment.errorPatterns);
    profile = upsertDimension(profile, "error_patterns", assessment.errorPatterns);
  }
  dataAccess.writeProfile(profile);

  const learningPath = updatePathFromAssessment(dataAccess, studentId, assessment.pathId, assessment);
  return { assessment, learningPath };
}
