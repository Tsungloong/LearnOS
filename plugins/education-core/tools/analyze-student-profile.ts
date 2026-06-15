import { createPlaceholderToolResult } from "../lib/contracts.ts";
import { getEducationDataAccess } from "../lib/education-data-access.ts";
import { assertSafeStudentId } from "../lib/education-ids.ts";
import { EDUCATION_PROFILE_UPDATED } from "../lib/event-topics.ts";
import { extractStudentProfile } from "../lib/profile-extractor.ts";

export const name = "analyze-student-profile";
export const description = "Analyze a student's learning signals and return the stable profile contract.";
export const parameters = {
  type: "object",
  properties: {
    studentId: { type: "string" },
    conversationText: { type: "string" },
    summary: { type: "string" },
    assessmentResult: { type: "object" },
  },
  required: [],
};

function studentIdFromInput(value: unknown) {
  const studentId = String(value ?? "").replace(/\s+/g, " ").trim() || "self";
  return assertSafeStudentId(studentId);
}

export async function execute(input: any = {}, ctx: any = {}) {
  const dataAccess = getEducationDataAccess(ctx);
  const extracted = extractStudentProfile({
    studentId: studentIdFromInput(input.studentId),
    conversationText: input.conversationText,
    summary: input.summary,
    assessmentResult: input.assessmentResult,
  });
  dataAccess.writeProfile(extracted.profile);

  const facts = Array.isArray(extracted.memoryFacts)
    ? extracted.memoryFacts
    : extracted.factSummaries.map((fact) => ({
      fact,
      tags: ["education", "education.profile", `student:${extracted.profile.studentId}`],
    }));
  const syncResult = await ctx.bus?.request?.("agent:memory-write", {
    agentId: ctx.agentId,
    sessionPath: ctx.sessionPath || null,
    facts,
    pins: extracted.pinCandidates,
  });
  ctx.bus?.emit?.({
    type: EDUCATION_PROFILE_UPDATED,
    studentId: extracted.profile.studentId,
    agentId: ctx.agentId || null,
    sessionPath: ctx.sessionPath || null,
    profile: extracted.profile,
    factSummaries: extracted.factSummaries,
    memoryFacts: facts,
    pinCandidates: extracted.pinCandidates,
    memorySync: syncResult || null,
  }, ctx.sessionPath || null);

  return createPlaceholderToolResult("analyze-student-profile", {
    status: "profile_analyzed",
    profile: extracted.profile,
    factSummaries: extracted.factSummaries,
    memoryFacts: facts,
    pinCandidates: extracted.pinCandidates,
    memorySync: syncResult || null,
  });
}
