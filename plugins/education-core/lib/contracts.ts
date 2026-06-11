export const EDUCATION_CORE_CAPABILITIES = [
  "session",
  "agent",
  "model.sample",
  "usage.read",
  "bridge.send",
] as const;

export const EDUCATION_CORE_TOOL_NAMES = [
  "analyze-student-profile",
  "plan-learning-path",
  "assess-learning",
  "orchestrate-learning-pack",
] as const;

export type EducationCoreToolName = typeof EDUCATION_CORE_TOOL_NAMES[number];

export function createPlaceholderToolResult(toolName: EducationCoreToolName, extra: Record<string, unknown> = {}) {
  return {
    content: [{
      type: "text",
      text: `${toolName} interface is ready.`,
    }],
    details: {
      education: {
        tool: toolName,
        status: "interface_ready",
        ...extra,
      },
    },
  };
}
