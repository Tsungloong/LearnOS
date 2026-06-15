import { createPlaceholderToolResult } from "../lib/contracts.ts";
import { getEducationDataAccess } from "../lib/education-data-access.ts";
import { assertSafeStudentId } from "../lib/education-ids.ts";
import { assessLearning } from "../lib/assessment-engine.ts";
import { EDUCATION_ASSESSMENT_DONE } from "../lib/event-topics.ts";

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
  required: [],
};

function withDefaultStudentId(input: any = {}) {
  const studentId = String(input.studentId ?? "").replace(/\s+/g, " ").trim() || "self";
  return { ...input, studentId: assertSafeStudentId(studentId) };
}

export async function execute(input: any = {}, ctx: any = {}) {
  const dataAccess = getEducationDataAccess(ctx);
  const { assessment, learningPath } = assessLearning(dataAccess, withDefaultStudentId(input));
  dataAccess.writeAssessment(assessment);
  ctx.bus?.emit?.({
    type: EDUCATION_ASSESSMENT_DONE,
    studentId: assessment.studentId,
    agentId: ctx.agentId || null,
    sessionPath: ctx.sessionPath || null,
    assessment,
    path: learningPath,
  }, ctx.sessionPath || null);

  return createPlaceholderToolResult("assess-learning", {
    status: "learning_assessed",
    assessment,
    path: learningPath,
  });
}
