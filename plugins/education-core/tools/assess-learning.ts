import { createPlaceholderToolResult } from "../lib/contracts.ts";
import { assessLearning } from "../lib/assessment-engine.ts";
import { writeAssessment } from "../lib/assessment-store.ts";

export const name = "assess-learning";
export const description = "Assess learning evidence and return the stable assessment contract.";
export const parameters = {
  type: "object",
  properties: {
    studentId: { type: "string" },
    pathId: { type: "string" },
    topic: { type: "string" },
    evidence: {
      type: "array",
      items: { type: "object" },
    },
  },
  required: ["studentId"],
};

export async function execute(input: any = {}, ctx: any = {}) {
  const { assessment, learningPath } = assessLearning(ctx.dataDir, input);
  writeAssessment(ctx.dataDir, assessment);

  return createPlaceholderToolResult("assess-learning", {
    status: "learning_assessed",
    assessment,
    path: learningPath,
  });
}
