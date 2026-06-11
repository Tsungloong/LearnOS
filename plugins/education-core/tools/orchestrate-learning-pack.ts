import { createPlaceholderToolResult } from "../lib/contracts.ts";
import { EDUCATION_RESOURCE_PACK_READY } from "../lib/event-topics.ts";

export const name = "orchestrate-learning-pack";
export const description = "Prepare a learning resource pack orchestration contract.";
export const parameters = {
  type: "object",
  properties: {
    studentId: { type: "string" },
    title: { type: "string" },
  },
  required: [],
};

export async function execute(input: any = {}, ctx: any = {}) {
  const resourcePack = {
    schemaVersion: 1,
    studentId: typeof input.studentId === "string" && input.studentId.trim() ? input.studentId.trim() : null,
    title: typeof input.title === "string" && input.title.trim() ? input.title.trim() : "Learning resource pack",
    artifacts: [],
    delivery: {
      stageFiles: [],
      bridgeTargets: [],
    },
  };
  ctx.bus?.emit?.({
    type: EDUCATION_RESOURCE_PACK_READY,
    studentId: resourcePack.studentId,
    agentId: ctx.agentId || null,
    sessionPath: ctx.sessionPath || null,
    resourcePack,
  }, ctx.sessionPath || null);

  return createPlaceholderToolResult("orchestrate-learning-pack", {
    resourcePack,
  });
}
