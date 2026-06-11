import { createPlaceholderToolResult } from "../lib/contracts.ts";
import { planLearningPath } from "../lib/path-planner.ts";
import { writeLearningPath } from "../lib/path-store.ts";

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
  const learningPath = planLearningPath(ctx.dataDir, input);
  writeLearningPath(ctx.dataDir, learningPath);

  return createPlaceholderToolResult("plan-learning-path", {
    status: "path_planned",
    path: learningPath,
  });
}
