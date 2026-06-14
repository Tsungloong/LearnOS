import { createPlaceholderToolResult } from "../lib/contracts.ts";
import { getEducationDataAccess } from "../lib/education-data-access.ts";
import { planLearningPath } from "../lib/path-planner.ts";

export const name = "plan-learning-path";
export const description = "Plan an executable learning path from a student profile, goals, and progress.";
export const parameters = {
  type: "object",
  properties: {
    studentId: { type: "string" },
    profile: { type: "object" },
    courseGoal: { type: "string" },
    currentProgress: { type: "object" },
    subjects: { type: "array", items: { type: "string" } },
  },
  required: ["studentId"],
};

export async function execute(input: any = {}, ctx: any = {}) {
  const dataAccess = getEducationDataAccess(ctx);
  const learningPath = planLearningPath(dataAccess, input);
  dataAccess.writeLearningPath(learningPath);

  return createPlaceholderToolResult("plan-learning-path", {
    status: "path_planned",
    path: learningPath,
  });
}
