import { randomUUID } from "node:crypto";
import { readStudentProfile, writeStudentProfile } from "./profile-store.ts";
import { assertSafePathId, readLearningPath, writeLearningPath } from "./path-store.ts";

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

function upsertDimension(profile: any, key: string, values: string[]) {
  const dimensions = Array.isArray(profile.dimensions) ? [...profile.dimensions] : [];
  const index = dimensions.findIndex((item) => item.key === key);
  const now = new Date().toISOString();
  const current = index >= 0 ? dimensions[index] : { key, values: [], evidence: [], updatedAt: now };
  const merged = mergeDimensionValues(key, Array.isArray(current.values) ? current.values : [], values);
  const next = { ...current, values: merged, updatedAt: now };
  if (index >= 0) dimensions[index] = next;
  else dimensions.push(next);
  return { ...profile, dimensions, updatedAt: now };
}

function updatePathFromAssessment(dataDir: string, studentId: string, pathId: string | null, assessment: any) {
  if (!pathId) return null;
  const wrapper = readLearningPath(dataDir, studentId, pathId);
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
  writeLearningPath(dataDir, next);
  return next;
}

export function assessLearning(dataDir: string, input: any = {}) {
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

  const profileWrapper = readStudentProfile(dataDir, studentId);
  let profile = profileWrapper.current || {
    schemaVersion: 1,
    studentId,
    updatedAt: now,
    dimensions: [],
  };
  if (masteryUpdates.length > 0) {
    profile = upsertDimension(profile, "mastery", masteryUpdates.map((item) => `${item.topic}: ${item.mastery}`));
  }
  if (assessment.errorPatterns.length > 0) {
    profile = upsertDimension(profile, "weaknesses", assessment.errorPatterns);
  }
  writeStudentProfile(dataDir, profile);

  const learningPath = updatePathFromAssessment(dataDir, studentId, assessment.pathId, assessment);
  return { assessment, learningPath };
}
