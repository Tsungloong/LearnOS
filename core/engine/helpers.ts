/** Shared constants and pure helpers for the HanaEngine layer chain. */
import { createModuleLogger } from "../../lib/debug-log.ts";
import { autoProjectIdForCwd, isAutoProjectId, normalizeSessionProjectId } from "../../shared/session-projects.ts";
/** 已知的外部 AI 工具技能目录（相对 $HOME） */
export const WELL_KNOWN_SKILL_PATHS = [
  { suffix: ".claude/skills",     label: "Claude Code" },
  { suffix: ".codex/skills",      label: "Codex" },
  { suffix: ".openclaw/skills",   label: "OpenClaw" },
  { suffix: ".pi/agent/skills",   label: "Pi" },
  { suffix: ".agents/skills",     label: "Agents" },
];

export function findUniqueModelById(models, id) {
  if (!id || !Array.isArray(models)) return null;
  const matches = models.filter(m => m.id === id);
  return matches.length === 1 ? matches[0] : null;
}

export function readSessionThinkingLevel(ctx) {
  try {
    const level = ctx?.sessionManager?.buildSessionContext?.()?.thinkingLevel;
    return typeof level === "string" ? level : null;
  } catch {
    return null;
  }
}

export function resolveRequestReasoningLevel(models, prefs, ctx) {
  const sessionThinkingLevel = readSessionThinkingLevel(ctx);
  const defaultThinkingLevel = typeof models.getModelDefaultThinkingLevel === "function"
    ? models.getModelDefaultThinkingLevel(ctx?.model || null, prefs.getThinkingLevel())
    : prefs.getThinkingLevel();
  const preferenceThinkingLevel = models.resolveThinkingLevel(defaultThinkingLevel);
  return preferenceThinkingLevel === "xhigh" && sessionThinkingLevel === "high"
    ? "xhigh"
    : (sessionThinkingLevel || preferenceThinkingLevel);
}

export function resolveChannelsEnabledForToolAvailability(engine) {
  try {
    if (
      Object.prototype.hasOwnProperty.call(engine, "isChannelsEnabled")
      && typeof engine.isChannelsEnabled === "function"
    ) {
      return engine.isChannelsEnabled();
    }
    if (typeof engine._configCoord?.getChannelsEnabled === "function") {
      return engine._configCoord.getChannelsEnabled();
    }
    if (typeof engine._prefs?.getChannelsEnabled === "function") {
      return engine._prefs.getChannelsEnabled();
    }
  } catch {
    return undefined;
  }
  return undefined;
}

export const EDUCATION_CORE_PLUGIN_ID = "education-core";
export const EDUCATION_BRIDGE_SYNC_REQUEST = "education:bridge-sync";

export function unavailableEducationHostTool(toolName, payload, reason = "tool_unavailable") {
  return {
    skipped: true,
    reason,
    tool: toolName,
    payload,
  };
}

export function jsonForWorkflowScript(value) {
  return JSON.stringify(value ?? null).replace(/</g, "\\u003c");
}

export function educationWorkflowScript(payload: any = {}) {
  const name = typeof payload.name === "string" && payload.name.trim()
    ? payload.name.trim()
    : "education resource pack";
  const subtasks = Array.isArray(payload.subtasks) ? payload.subtasks : [];
  return `export const meta = {
  name: ${jsonForWorkflowScript(name)},
  description: "Coordinate education resource subtasks and return artifacts for parent stage_files delivery."
}

const subtasks = ${jsonForWorkflowScript(subtasks)};
phase("Education resource pack");
const childResults = await parallel(subtasks.map((subtask) => async () => {
  return await agent(subtask.prompt, {
    label: subtask.label || subtask.kind || "education resource",
    toolFilter: { include: ["read", "write", "edit", "grep", "find", "ls", "web_search", "web_fetch"] },
  });
}));
return { childResults, deliveryProtocol: "stage_files" };
`;
}

export const moduleLog = createModuleLogger("engine");
export const toolAvailabilityLog = createModuleLogger("tool-availability");
export const win32SandboxCleanupLog = createModuleLogger("win32-sandbox-cleanup");

export function sessionBelongsToProject(projectId) {
  return (session) => {
    const explicitProjectId = normalizeSessionProjectId(session?.projectId);
    if (explicitProjectId) return explicitProjectId === projectId;
    if (!isAutoProjectId(projectId)) return false;
    return autoProjectIdForCwd(session?.cwd || null) === projectId;
  };
}
