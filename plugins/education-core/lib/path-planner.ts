import { randomUUID } from "node:crypto";
import type { EducationDataAccess } from "./education-data-access.ts";

function compact(value: unknown) {
  return String(value ?? "").replace(/\s+/g, " ").trim();
}

function dimensionValues(profile: any, key: string) {
  const dimension = profile?.dimensions?.find?.((item) => item.key === key);
  return Array.isArray(dimension?.values) ? dimension.values.map(compact).filter(Boolean) : [];
}

function unique(values: string[]) {
  return [...new Set(values.map(compact).filter(Boolean))];
}

function todoItem(step: any) {
  return {
    content: step.title,
    activeForm: step.activeForm,
    status: step.status,
  };
}

export function planLearningPath(dataAccess: EducationDataAccess, input: any = {}) {
  const studentId = compact(input.studentId);
  if (!studentId) throw new Error("studentId is required");

  const stored = dataAccess.readProfile(studentId);
  const profile = input.profile || stored.current || { dimensions: [] };
  const courseGoal = compact(input.courseGoal || input.goal || dimensionValues(profile, "goals")[0] || "Continue learning progress");
  const weakTopics = unique([
    ...(Array.isArray(input.currentProgress?.weakTopics) ? input.currentProgress.weakTopics : []),
    ...dimensionValues(profile, "weaknesses"),
  ]);
  const subjects = unique([
    ...(Array.isArray(input.subjects) ? input.subjects : []),
    ...dimensionValues(profile, "subjects"),
  ]);
  const focus = weakTopics[0] || subjects[0] || courseGoal;
  const now = new Date().toISOString();
  const steps = [
    {
      stepId: "step-1",
      title: `Review prerequisites for ${courseGoal}`,
      activeForm: `Review prerequisites for ${courseGoal}`,
      status: "pending",
      type: "review",
      topic: subjects[0] || courseGoal,
    },
    {
      stepId: "step-2",
      title: `Practice ${focus}`,
      activeForm: `Practice ${focus}`,
      status: "pending",
      type: "practice",
      topic: focus,
    },
    {
      stepId: "step-3",
      title: `Assess progress on ${courseGoal}`,
      activeForm: `Assess progress on ${courseGoal}`,
      status: "pending",
      type: "assessment",
      topic: courseGoal,
    },
  ];
  const learningPath = {
    schemaVersion: 1,
    pathId: `path-${randomUUID()}`,
    studentId,
    courseGoal,
    status: "planned",
    createdAt: now,
    updatedAt: now,
    profileVersion: stored.version || 1,
    dependencies: {
      profile: { kind: "student_profile", studentId },
      assessments: { kind: "student_assessments", studentId },
    },
    steps,
    todoItems: steps.map(todoItem),
  };
  return learningPath;
}

export function todoItemsForPath(learningPath: any) {
  return Array.isArray(learningPath?.steps) ? learningPath.steps.map(todoItem) : [];
}
