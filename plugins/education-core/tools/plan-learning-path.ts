import { createPlaceholderToolResult } from "../lib/contracts.ts";

export const name = "plan-learning-path";
export const description = "Plan an executable learning path from a student profile, goals, and progress.";
export const parameters = {
  type: "object",
  properties: {},
  required: [],
};

export async function execute() {
  return createPlaceholderToolResult("plan-learning-path", {
    path: {
      schemaVersion: 1,
      steps: [],
      todoItems: [],
    },
  });
}
