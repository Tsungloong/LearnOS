import fs from "fs";
import path from "path";
import { freshImport } from "../fresh-import.ts";
import { getToolSessionPath, normalizeToolRuntimeContext } from "../../lib/tools/tool-session.ts";
import {
  getDynamicToolInvocationStyle,
  isPluginSourceFile,
  log,
  normalizePluginSource,
  normalizePluginToolResult,
  pluginIdsForEntry,
} from "./shared.ts";

export async function loadTools(this: any, entry) {
  const toolsDir = path.join(entry.pluginDir, "tools");
  if (!fs.existsSync(toolsDir)) return;
  const files = fs.readdirSync(toolsDir).filter(isPluginSourceFile);
  const ctx = entry.ctx;
  for (const file of files) {
    const filePath = path.join(toolsDir, file);
    try {
      const mod = await freshImport(filePath);
      if (!mod.name || !mod.description || typeof mod.execute !== "function") continue;
      const origExecute = mod.execute;
      const execute = async (_toolCallId, params, signalOrRuntimeCtx, _onUpdate, piCtx) => {
        await this.activatePlugin(entry.id, { event: `onToolCall:${mod.name}`, toolName: mod.name }, { pluginKey: entry.pluginKey });
        const { ctx: runtimeCtx, hasExplicitCtx } = normalizeToolRuntimeContext(signalOrRuntimeCtx, piCtx);
        const sessionPath = runtimeCtx?.sessionPath
          || getToolSessionPath(runtimeCtx)
          || (!hasExplicitCtx ? this._getSessionPath?.() : null)
          || null;
        const sessionCtx = { sessionPath };
        const mergedCtx = hasExplicitCtx
          ? { ...ctx, ...runtimeCtx, ...sessionCtx }
          : { ...ctx, ...sessionCtx };
        const raw = await origExecute(params, mergedCtx);
        return normalizePluginToolResult(raw, ctx.pluginId);
      };
      for (const pluginId of pluginIdsForEntry(entry)) {
        this._tools.push({
          name: `${pluginId}_${mod.name}`,
          description: mod.description,
          parameters: mod.parameters ?? {},
          ...(mod.promptSnippet ? { promptSnippet: mod.promptSnippet } : {}),
          ...(mod.promptGuidelines ? { promptGuidelines: mod.promptGuidelines } : {}),
          ...(typeof mod.isEnabledForAgentConfig === "function" ? { isEnabledForAgentConfig: mod.isEnabledForAgentConfig } : {}),
          execute,
          _pluginId: pluginId,
          _pluginKey: entry.pluginKey,
          _pluginSource: entry.source,
        });
      }
    } catch (err) {
      log.error(`tool "${file}" in "${entry.id}" failed to load: ${err.message}`);
    }
  }
}

export function addTool(this: any, pluginId, toolDef, options: any = {}) {
  const source = options.source ? normalizePluginSource(options.source) : null;
  const pluginKey = options.pluginKey || null;
  const invocationStyle = getDynamicToolInvocationStyle(toolDef);
  const origExecute = toolDef.execute;
  const tool: any = {
    name: `${pluginId}_${toolDef.name}`,
    description: toolDef.description || "",
    parameters: toolDef.parameters || { type: "object", properties: {} },
    execute: async (toolCallId, params, signalOrRuntimeCtx, onUpdate, piCtx) => {
      const { ctx: runtimeCtx } = normalizeToolRuntimeContext(signalOrRuntimeCtx, piCtx);
      const sessionPath = runtimeCtx?.sessionPath || getToolSessionPath(runtimeCtx) || null;
      const mergedCtx = sessionPath ? { ...runtimeCtx, sessionPath } : runtimeCtx;
      const raw = invocationStyle === "pi_tool"
        ? origExecute.length >= 5
          ? await origExecute(toolCallId, params, signalOrRuntimeCtx, onUpdate, mergedCtx)
          : await origExecute(toolCallId, params, mergedCtx)
        : await origExecute(params, mergedCtx);
      return normalizePluginToolResult(raw, pluginId);
    },
    _pluginId: pluginId,
    _pluginKey: pluginKey,
    ...(pluginKey ? { _pluginKey: pluginKey } : {}),
    ...(source ? { _pluginSource: source } : {}),
    _dynamic: true,
    _dynamicInvocationStyle: invocationStyle,
  };
  if (typeof toolDef.isEnabledForAgentConfig === "function") {
    tool.isEnabledForAgentConfig = toolDef.isEnabledForAgentConfig;
  }
  if (toolDef.metadata && typeof toolDef.metadata === "object") {
    tool.metadata = { ...toolDef.metadata };
  }
  this._tools.push(tool);
  return () => {
    const idx = this._tools.indexOf(tool);
    if (idx !== -1) this._tools.splice(idx, 1);
  };
}

export function getPluginTool(this: any, pluginId, toolName, options: any = {}) {
  this.reconcileMissingPluginDirectories();
  const entry = options.entry || this._resolvePluginEntry(pluginId, options);
  if (!entry || !toolName) return null;
  const requestedToolName = String(toolName).trim();
  if (!requestedToolName) return null;
  const prefixedToolName = `${entry.id}_${requestedToolName}`;
  return this.getAllTools({ includeShadowed: options.includeShadowed === true }).find((candidate) => (
    candidate?._pluginKey === entry.pluginKey
    && (candidate.name === prefixedToolName || candidate.name === requestedToolName)
  )) || null;
}

export async function executePluginTool(this: any, tool, { toolCallId, input = {}, runtimeCtx = {} }: any = {}) {
  if (!tool || typeof tool.execute !== "function") {
    throw new Error("plugin tool is not executable");
  }
  const callId = toolCallId || `plugin-tool-${Date.now()}`;
  const raw = await tool.execute(callId, input, runtimeCtx);
  return normalizePluginToolResult(raw, tool._pluginId);
}

export function getAllTools(this: any, options: any = {}) {
  this.reconcileMissingPluginDirectories();
  const includeShadowed = options.includeShadowed === true;
  return this._tools.filter((tool) => (
    includeShadowed || !tool._pluginKey || this._isPluginKeyRuntimeActive(tool._pluginKey)
  ));
}

export async function loadSkillPaths(this: any, entry) {
  const skillsDir = path.join(entry.pluginDir, "skills");
  if (!fs.existsSync(skillsDir)) return;
  this._skillPaths.push({
    dirPath: skillsDir,
    label: `plugin:${entry.id}`,
    pluginId: entry.id,
    pluginKey: entry.pluginKey,
    source: entry.source,
    builtin: entry.source === "builtin",
  });
}

export function getSkillPaths(this: any, options: any = {}) {
  this.reconcileMissingPluginDirectories();
  const includeShadowed = options.includeShadowed === true;
  return this._skillPaths.filter((skillPath) => (
    includeShadowed || this._isPluginKeyRuntimeActive(skillPath.pluginKey)
  ));
}

export async function loadCommands(this: any, entry) {
  const cmdsDir = path.join(entry.pluginDir, "commands");
  if (!fs.existsSync(cmdsDir)) return;
  const files = fs.readdirSync(cmdsDir).filter(isPluginSourceFile);
  for (const file of files) {
    const filePath = path.join(cmdsDir, file);
    try {
      const mod = await freshImport(filePath);
      if (!mod.name) continue;
      const hasHandler = typeof mod.handler === "function";
      const hasExecute = typeof mod.execute === "function";
      if (!hasHandler && !hasExecute) continue;

      if (hasHandler) {
        if (entry.accessLevel !== "full-access") {
          log.warn(
            `"${entry.id}/${file}" declares slash handler but plugin is restricted; skipped. ` +
            `Requires builtin source or manifest.trust="full-access".`,
          );
          continue;
        }
        if (this._slashRegistry) {
          this._slashRegistry.registerCommand(
            {
              name: mod.name,
              aliases: Array.isArray(mod.aliases) ? mod.aliases : [],
              description: mod.description ?? "",
              scope: mod.scope || "session",
              permission: mod.permission || "owner",
              handler: mod.handler,
              usage: mod.usage,
            },
            { source: "plugin", sourceId: entry.pluginKey },
          );
        }
      } else {
        this._commands.push({
          name: `${entry.id}.${mod.name}`,
          description: mod.description ?? "",
          execute: mod.execute,
          _pluginId: entry.id,
          _pluginKey: entry.pluginKey,
          _pluginSource: entry.source,
        });
      }
    } catch (err) {
      log.error(`command "${file}" in "${entry.id}" failed to load: ${err.message}`);
    }
  }
}

export function getAllCommands(this: any, options: any = {}) {
  const includeShadowed = options.includeShadowed === true;
  return this._commands.filter((command) => (
    includeShadowed || this._isPluginKeyRuntimeActive(command._pluginKey)
  ));
}

export async function loadAgentTemplates(this: any, entry) {
  const agentsDir = path.join(entry.pluginDir, "agents");
  if (!fs.existsSync(agentsDir)) return;
  const files = fs.readdirSync(agentsDir).filter((file) => file.endsWith(".json"));
  for (const file of files) {
    const filePath = path.join(agentsDir, file);
    try {
      const template = JSON.parse(fs.readFileSync(filePath, "utf-8"));
      template._pluginId = entry.id;
      template._pluginKey = entry.pluginKey;
      template._pluginSource = entry.source;
      this._agentTemplates.push(template);
    } catch (err) {
      log.error(`agent template "${file}" in "${entry.id}" failed to load: ${err.message}`);
    }
  }
}

export function getAgentTemplates(this: any, options: any = {}) {
  this.reconcileMissingPluginDirectories();
  const includeShadowed = options.includeShadowed === true;
  return this._agentTemplates.filter((template) => (
    includeShadowed || this._isPluginKeyRuntimeActive(template._pluginKey)
  ));
}

export async function loadProviders(this: any, entry) {
  const providersDir = path.join(entry.pluginDir, "providers");
  if (!fs.existsSync(providersDir)) return;
  const files = fs.readdirSync(providersDir).filter(isPluginSourceFile);
  for (const file of files) {
    const filePath = path.join(providersDir, file);
    try {
      const mod = await freshImport(filePath);
      if (!mod.id) continue;
      this._providerPlugins.push({
        ...mod,
        _pluginId: entry.id,
        _pluginKey: entry.pluginKey,
        _pluginSource: entry.source,
      });
    } catch (err) {
      log.error(`provider "${file}" in "${entry.id}" failed to load: ${err.message}`);
    }
  }
}

export function getProviderPlugins(this: any, options: any = {}) {
  this.reconcileMissingPluginDirectories();
  const includeShadowed = options.includeShadowed === true;
  return this._providerPlugins.filter((provider) => (
    includeShadowed || this._isPluginKeyRuntimeActive(provider._pluginKey)
  ));
}
