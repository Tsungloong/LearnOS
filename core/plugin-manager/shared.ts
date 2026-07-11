import fs from "fs";
import path from "path";
import { createModuleLogger } from "../../lib/debug-log.ts";

export const log = createModuleLogger("plugin-manager");

export const KNOWN_CONTRIBUTION_DIRS = [
  "tools", "routes", "skills", "agents", "commands", "providers",
];

export const PLUGIN_SOURCE_EXTS = [".ts", ".js"];

export const DEFAULT_PLUGIN_LOAD_TIMEOUT_MS = 15_000;

const KNOWN_UI_HOST_CAPABILITIES = new Set([
  "external.open",
  "clipboard.writeText",
  "sessionFile.open",
]);

const PLUGIN_SOURCE_PRIORITY = Object.freeze({
  dev: 0,
  community: 1,
  builtin: 2,
});

export class PluginLoadTimeoutError extends Error {
  declare pluginId: any;
  declare stage: any;
  declare timeoutMs: any;

  constructor(pluginId, stage, ms) {
    super(`Plugin "${pluginId}" ${stage} timed out after ${ms}ms`);
    this.name = "PluginLoadTimeoutError";
    this.pluginId = pluginId;
    this.stage = stage;
    this.timeoutMs = ms;
  }
}

export function isPluginSourceFile(filename) {
  return PLUGIN_SOURCE_EXTS.some((ext) => filename.endsWith(ext));
}

export function resolvePluginEntry(pluginDir) {
  for (const ext of PLUGIN_SOURCE_EXTS) {
    const candidate = path.join(pluginDir, `index${ext}`);
    if (fs.existsSync(candidate)) return candidate;
  }
  return null;
}

export function stripPluginSourceExt(filename) {
  for (const ext of PLUGIN_SOURCE_EXTS) {
    if (filename.endsWith(ext)) return filename.slice(0, -ext.length);
  }
  return filename;
}

export function normalizePluginSource(source) {
  if (source === "builtin" || source === "dev" || source === "community") return source;
  return "community";
}

export function createPluginKey(source, pluginId) {
  return `${normalizePluginSource(source)}:${pluginId}`;
}

export function pluginSourcePriority(source) {
  return PLUGIN_SOURCE_PRIORITY[normalizePluginSource(source)] ?? 99;
}

export function pluginDataDirForEntry(rootDir, entry) {
  if (entry.source === "dev") return path.join(rootDir, "dev", entry.id);
  return path.join(rootDir, entry.id);
}

export function addContribution(contributions, name) {
  if (!contributions.includes(name)) contributions.push(name);
}

export function hasConfigProperties(schema) {
  return Object.keys(schema?.properties || {}).length > 0;
}

export function normalizeUiHostCapabilities(raw, pluginId) {
  if (!Array.isArray(raw)) return [];
  const result = [];
  const seen = new Set();
  for (const item of raw) {
    if (typeof item !== "string" || item.trim() === "") continue;
    const capability = item.trim();
    if (!KNOWN_UI_HOST_CAPABILITIES.has(capability)) {
      log.warn(`plugin "${pluginId}" declares unknown UI host capability "${capability}", ignoring`);
      continue;
    }
    if (seen.has(capability)) continue;
    seen.add(capability);
    result.push(capability);
  }
  return result;
}

export function normalizeActivationEvents(raw, hasLifecycle) {
  if (Array.isArray(raw)) {
    return [...new Set(raw.map((item) => String(item).trim()).filter(Boolean))];
  }
  return hasLifecycle ? ["onStartup"] : [];
}

export function normalizeCapabilityList(raw) {
  if (raw == null) return null;
  if (!Array.isArray(raw)) return [];
  return [...new Set(raw
    .map((item) => typeof item === "string" ? item.trim() : "")
    .filter(Boolean))];
}

export function normalizePluginAliases(raw, pluginId) {
  if (!Array.isArray(raw)) return [];
  return [...new Set(raw
    .map((item) => typeof item === "string" ? item.trim() : "")
    .filter((item) => item && item !== pluginId))];
}

export function pluginIdsForEntry(entry) {
  return [entry.id, ...(Array.isArray(entry.aliases) ? entry.aliases : [])];
}

export function activationMatches(events = [], reason: any = {}) {
  const event = reason.event || "";
  if (!event) return false;
  if (events.includes("*") || events.includes(event)) return true;
  if (event.startsWith("onToolCall:") && events.includes("onToolCall")) return true;
  if (event.startsWith("onBusRequest:") && events.includes("onBusRequest")) return true;
  return false;
}

export function normalizePluginToolResult(raw, pluginId) {
  let result;
  if (typeof raw === "string") {
    result = { content: [{ type: "text", text: raw }] };
  } else if (raw && raw.content) {
    result = raw;
  } else {
    result = { content: [{ type: "text", text: String(raw ?? "") }] };
  }
  if (result.details?.card && pluginId && !result.details.card.pluginId) {
    result.details.card.pluginId = pluginId;
  }
  return result;
}

export function getDynamicToolInvocationStyle(toolDef: any = {}) {
  const style = toolDef.invocationStyle || toolDef.metadata?.hanaInvocationStyle;
  return style === "pi_tool" ? "pi_tool" : "sdk_tool";
}

export function clonePlain(value) {
  return structuredClone(value);
}
