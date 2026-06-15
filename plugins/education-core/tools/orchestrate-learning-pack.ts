import { createPlaceholderToolResult } from "../lib/contracts.ts";
import { maybeGetEducationDataAccess } from "../lib/education-data-access.ts";
import { assertSafeStudentId } from "../lib/education-ids.ts";
import { EDUCATION_RESOURCE_PACK_READY } from "../lib/event-topics.ts";
import { orchestrateLearningPack } from "../lib/orchestration.ts";
import { registerPendingResourcePack } from "../lib/resource-pack-convergence.ts";

export const name = "orchestrate-learning-pack";
export const description = "Orchestrate personalized learning resource suggestions through subagents/workflow and normalize delivery through stage_files.";
export const parameters = {
  type: "object",
  properties: {
    studentId: { type: "string" },
    title: { type: "string" },
    topic: { type: "string" },
    courseGoal: { type: "string" },
    complexity: { type: "string", enum: ["simple", "standard", "complex", "workflow"] },
    requestedArtifacts: {
      type: "array",
      items: { type: "string" },
    },
    artifacts: {
      type: "array",
      items: { type: "object" },
    },
    bridgeTargets: {
      type: "array",
      items: { type: "object" },
    },
  },
  required: [],
};

function notificationHandled(result: any) {
  if (!result || result.skipped === true || result.ok === false) return false;
  if (result.details?.sent === false) return false;
  return true;
}

function withDefaultStudentId(input: any = {}) {
  const studentId = String(input.studentId ?? "").replace(/\s+/g, " ").trim() || "self";
  return { ...input, studentId: assertSafeStudentId(studentId) };
}

export async function execute(input: any = {}, ctx: any = {}) {
  const orchestration = await orchestrateLearningPack(withDefaultStudentId(input), {
    agentId: ctx.agentId || null,
    sessionPath: ctx.sessionPath || null,
    adapters: ctx.educationOrchestrationAdapters || ctx.orchestrationAdapters || {},
  });
  const resourcePack = orchestration.resourcePack;
  maybeGetEducationDataAccess(ctx)?.writeResourcePack(resourcePack);
  const adapters = ctx.educationOrchestrationAdapters || ctx.orchestrationAdapters || {};
  const convergence = registerPendingResourcePack({
    resourcePack,
    adapters,
    bus: ctx.bus,
    ctx,
    dataDir: ctx.dataDir || null,
    agentId: ctx.agentId || null,
    sessionPath: ctx.sessionPath || null,
  });
  ctx.bus?.emit?.({
    type: EDUCATION_RESOURCE_PACK_READY,
    studentId: resourcePack.studentId,
    status: resourcePack.status,
    agentId: ctx.agentId || null,
    sessionPath: ctx.sessionPath || null,
    resourcePack,
    convergence,
    notificationHandled: resourcePack.status !== "ready" || notificationHandled(orchestration.delivery?.notify),
  }, ctx.sessionPath || null);

  return createPlaceholderToolResult("orchestrate-learning-pack", {
    status: "resource_pack_orchestrated",
    resourcePack,
    plan: orchestration.plan,
    delivery: orchestration.delivery,
    convergence,
    hostCalls: orchestration.hostCalls,
  });
}
