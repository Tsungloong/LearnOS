/** Pure helpers and shared constants for SessionCoordinator implementations. */
/** Pure helpers and shared constants for SessionCoordinator implementations. */
import fs from "fs";
import path from "path";
import { SessionManager } from "../../lib/pi-sdk/index.ts";
import { createModuleLogger } from "../../lib/debug-log.ts";
import { getLocale } from "../../lib/i18n.ts";
import { formatWorkspaceScopePrompt } from "../../shared/workspace-scope.ts";
import { DEEPSEEK_ROLEPLAY_REASONING_PATCH_EXPERIMENT_ID, getResolvedExperimentValue } from "../../lib/experiments/registry.ts";
import { normalizePlainDescription } from "../../lib/text/internal-narration.ts";
import { modelSupportsDirectAudioInput, modelSupportsAudioInput, modelSupportsDirectVideoInput, modelSupportsVideoInput } from "../../shared/model-capabilities.ts";
import { normalizeStringArray } from ".././session-prompt-snapshot.ts";
export const log = createModuleLogger("session");
export const SESSION_META_PAYLOAD_DIR = "session-meta-payloads";
export const SESSION_META_PAYLOAD_FIELDS = ["promptSnapshot", "memoryReflectionSnapshot"];
export const SESSION_META_PAYLOAD_INLINE_LIMIT_BYTES = 256 * 1024;
export const SESSION_META_INDEX_MAX_BYTES = 1024 * 1024;

/** 巡检/定时任务默认工具白名单（"*" = 与 chat 一致，全部放行） */
export const PATROL_TOOLS_DEFAULT = "*";

export function isPathInsideDir(parentDir: any, childPath: any) {
  if (!parentDir || !childPath) return false;
  const rel = path.relative(path.resolve(parentDir), path.resolve(childPath));
  return rel === "" || (!!rel && !rel.startsWith("..") && !path.isAbsolute(rel));
}

export function cacheContractDebugEnabled() {
  return process.env.HANA_CACHE_CONTRACT_DEBUG === "1";
}

export function assertVideoInputSupported(model: any, videos: any) {
  if (!videos?.length) return;
  if (!modelSupportsVideoInput(model)) {
    throw new Error("current model does not support video input");
  }
  if (!modelSupportsDirectVideoInput(model)) {
    throw new Error("current provider does not support direct video input");
  }
}

export function assertAudioInputSupported(model: any, audios: any) {
  if (!audios?.length) return;
  if (!modelSupportsAudioInput(model)) {
    throw new Error("current model does not support audio input");
  }
  if (!modelSupportsDirectAudioInput(model)) {
    throw new Error("current provider does not support direct audio input");
  }
}

export function buildPromptMediaOptions(opts: any) {
  const media = [
    ...(opts?.images || []),
    ...(opts?.videos || []),
    ...(opts?.audios || []),
  ];
  if (!media.length) return undefined;
  return {
    images: media,
    ...(opts.imageAttachmentPaths?.length ? { imageAttachmentPaths: opts.imageAttachmentPaths } : {}),
    ...(opts.videoAttachmentPaths?.length ? { videoAttachmentPaths: opts.videoAttachmentPaths } : {}),
    ...(opts.audioAttachmentPaths?.length ? { audioAttachmentPaths: opts.audioAttachmentPaths } : {}),
  };
}

export function normalizePluginSessionMeta({ ownerPluginId, sessionKind, sessionVisibility }: any = {}) {
  const pluginId = typeof ownerPluginId === "string" && ownerPluginId.trim()
    ? ownerPluginId.trim()
    : null;
  const kind = typeof sessionKind === "string" && sessionKind.trim()
    ? sessionKind.trim()
    : null;
  const visibility = typeof sessionVisibility === "string" && sessionVisibility.trim()
    ? sessionVisibility.trim()
    : null;
  if (!pluginId && !kind && !visibility) return null;
  return {
    ownerPluginId: pluginId,
    kind,
    visibility: visibility || "public",
  };
}

export function sessionMatchesListOptions(sessionLike, options: any = {}) {
  const ownerPluginId = typeof options.ownerPluginId === "string" && options.ownerPluginId.trim()
    ? options.ownerPluginId.trim()
    : null;
  const includePluginPrivate = options.includePluginPrivate === true;
  const sessionOwnerPluginId = sessionLike?.ownerPluginId || null;
  const visibility = sessionLike?.visibility || sessionLike?.sessionVisibility || "public";
  if (ownerPluginId && sessionOwnerPluginId !== ownerPluginId) return false;
  if (
    (visibility === "plugin_private" || visibility === "private")
    && !includePluginPrivate
    && sessionOwnerPluginId !== ownerPluginId
  ) {
    return false;
  }
  return true;
}

export function extractPlainTextFromContent(content: any, { stripThink = false } = {}) {
  let text = "";
  if (typeof content === "string") {
    text = content;
  } else if (Array.isArray(content)) {
    text = content
      .filter(block => block?.type === "text" && typeof block.text === "string")
      .map(block => block.text)
      .join("");
  }
  if (!stripThink) return text;
  return text.replace(/<think(?:ing)?>([\s\S]*?)<\/think(?:ing)?>\n*/g, "");
}

export function timestampFromHistoryMessage(message: any, fallback = Date.now()) {
  if (typeof message?.timestamp === "number" && Number.isFinite(message.timestamp)) return message.timestamp;
  if (typeof message?.timestamp === "string") {
    const parsed = Date.parse(message.timestamp);
    if (Number.isFinite(parsed)) return parsed;
  }
  return fallback;
}

export function activeToolDefinitionsFromSnapshot(allToolObjects: any, snapshotToolNames: any) {
  const allowed = snapshotToolNames === null ? null : new Set(snapshotToolNames || []);
  return (allToolObjects || [])
    .filter((tool) => tool?.name && (allowed === null || allowed.has(tool.name)))
    .map((tool) => ({
      name: tool.name,
      description: tool.description ?? "",
      parameters: tool.parameters ?? tool.input_schema ?? tool.schema ?? null,
    }));
}

export function normalizeDeletedAgentTranscriptMessage(message: any) {
  if (!message || typeof message !== "object") return null;
  if (message.role !== "user" && message.role !== "assistant") return null;
  const text = extractPlainTextFromContent(message.content, { stripThink: message.role === "assistant" }).trim();
  if (!text) return null;
  return {
    role: message.role,
    content: [{ type: "text", text }],
    timestamp: timestampFromHistoryMessage(message),
  };
}

export function readSessionBranchMessages(sessionPath: any) {
  const manager = SessionManager.open(sessionPath, path.dirname(sessionPath));
  const branch = manager.getBranch();
  return branch
    .filter(entry => entry?.type === "message" && (entry as any).message)
    .map(entry => ({
      ...(entry as any).message,
      timestamp: (entry as any).message.timestamp ?? entry.timestamp ?? null,
    }));
}

export function textOrNull(value: any) {
  return typeof value === "string" && value.trim() ? value.trim() : null;
}

export function modelIdFromModel(model: any) {
  return textOrNull(model?.id ?? model?.modelId);
}

export function resolveAssistantUsageModel(modelMeta: any, fallbackModel: any, resolveModel: any) {
  if (!modelMeta?.provider || !modelMeta?.modelId) return fallbackModel || null;
  if (
    fallbackModel?.provider === modelMeta.provider
    && modelIdFromModel(fallbackModel) === modelMeta.modelId
  ) {
    return fallbackModel;
  }
  try {
    const resolved = resolveModel?.({ id: modelMeta.modelId, provider: modelMeta.provider });
    return resolved?.model || resolved || null;
  } catch {
    return null;
  }
}

export function modelMetaForAssistantUsage(message: any, fallbackModel: any, resolvedModel: any) {
  return {
    provider: textOrNull(message?.provider) ?? textOrNull(fallbackModel?.provider),
    modelId: textOrNull(message?.model) ?? modelIdFromModel(fallbackModel),
    api: textOrNull(message?.api) ?? textOrNull(resolvedModel?.api) ?? textOrNull(fallbackModel?.api),
  };
}

export function costRatesForAssistantUsage({ modelMeta, resolvedModel, fallbackModel }: any) {
  if (!modelMeta?.provider || !modelMeta?.modelId) return fallbackModel?.cost ?? null;
  return resolvedModel?.cost ?? null;
}

export function recordAssistantUsage({ ledger, event, sessionPath, agentId, model, source, attribution, resolveModel }: any) {
  if (!ledger || event?.type !== "message_end" || event.message?.role !== "assistant") return null;
  const initialModelMeta = {
    provider: textOrNull(event.message?.provider) ?? textOrNull(model?.provider),
    modelId: textOrNull(event.message?.model) ?? modelIdFromModel(model),
  };
  const resolvedModel = resolveAssistantUsageModel(initialModelMeta, model, resolveModel);
  const modelMeta = modelMetaForAssistantUsage(event.message, model, resolvedModel);
  const costRates = costRatesForAssistantUsage({ modelMeta, resolvedModel, fallbackModel: model });
  const usageContext = {
    source,
    attribution: attribution || {
      kind: "session",
      agentId: agentId || null,
      sessionPath,
    },
  };
  if (event.message?.usage) {
    return ledger.record({
      model: modelMeta,
      usage: event.message.usage,
      usageContext,
      costRates,
    });
  }
  const errorMessage = event.message?.errorMessage || event.message?.error?.message || null;
  if (event.message?.stopReason === "error" || errorMessage) {
    const request = ledger.start({
      model: modelMeta,
      usageContext,
      costRates,
    });
    return ledger.recordError(request.requestId, new Error(errorMessage || "provider request failed"));
  }
  return null;
}

export function collectAssistantTextFromMessage(message: any) {
  if (!message) return "";
  if (typeof message.text === "string") return message.text;
  if (typeof message.content === "string") return message.content;
  if (!Array.isArray(message.content)) return "";
  return message.content
    .map((part) => {
      if (!part || typeof part !== "object") return "";
      if (typeof part.text === "string") return part.text;
      if (typeof part.content === "string") return part.content;
      return "";
    })
    .filter(Boolean)
    .join("");
}

export function addUniqueSessionFile(target: any[], file: any) {
  if (!file || typeof file !== "object") return;
  const key = file.id || file.fileId || file.filePath || file.path || file.realPath || JSON.stringify(file);
  if (target.some((existing) => (
    (existing.id || existing.fileId || existing.filePath || existing.path || existing.realPath || JSON.stringify(existing)) === key
  ))) {
    return;
  }
  target.push(file);
}

export function collectSessionFilesFromToolResult(result: any) {
  const files = [];
  const details = result?.details;
  addUniqueSessionFile(files, details?.sessionFile);
  if (Array.isArray(details?.sessionFiles)) {
    for (const file of details.sessionFiles) addUniqueSessionFile(files, file);
  }
  return files;
}

export function toolErrorSummary(event: any) {
  const toolName = event?.toolName || event?.name || "tool";
  const raw = event?.error || event?.result?.error || event?.result?.message || event?.message;
  const message = typeof raw === "string" ? raw : raw?.message || "";
  return message ? `${toolName}: ${message}` : `${toolName}: failed`;
}

export function isolatedCompletionError(stopReason: any, errorMessage: any) {
  if (!stopReason || stopReason === "stop") return null;
  const message = typeof errorMessage === "string" ? errorMessage : errorMessage?.message;
  if (stopReason === "error") {
    return message || "assistant message ended with stopReason=error";
  }
  if (stopReason === "length") {
    return "assistant message ended with stopReason=length (output limit reached)";
  }
  return `assistant message ended with stopReason=${stopReason}`;
}

export const MAX_CACHED_SESSIONS = 20;
export const MiB = 1024 * 1024;
export const DEFAULT_RUNTIME_PRESSURE_THRESHOLDS = Object.freeze({
  checkDelayMs: 1500,
  minRetainedBytes: 16 * MiB,
  highPayloadBytes: 64 * MiB,
  highRssBytes: 1536 * MiB,
  highExternalBytes: 512 * MiB,
});

export function normalizeMemoryPressureOptions(raw: any) {
  if (raw === false || raw?.enabled === false) {
    return {
      enabled: false,
      getMemoryUsage: () => process.memoryUsage(),
      thresholds: DEFAULT_RUNTIME_PRESSURE_THRESHOLDS,
    };
  }
  return {
    enabled: true,
    getMemoryUsage: typeof raw?.getMemoryUsage === "function"
      ? raw.getMemoryUsage
      : () => process.memoryUsage(),
    thresholds: {
      ...DEFAULT_RUNTIME_PRESSURE_THRESHOLDS,
      ...(raw?.thresholds || {}),
    },
  };
}

export function estimateSessionRuntimeRetainedBytes(session: any) {
  const seen = new WeakSet();
  const stateMessages = session?.agent?.state?.messages;
  const messages = Array.isArray(session?.messages)
    ? session.messages
    : Array.isArray(stateMessages)
      ? stateMessages
      : [];
  return estimateRetainedValueBytes(messages, seen, { count: 0 });
}

export function estimateRetainedValueBytes(value: any, seen: WeakSet<any>, budget: any, depth = 0) {
  if (value == null || depth > 10 || budget.count > 20_000) return 0;
  budget.count += 1;

  if (typeof value === "string") {
    return value.length >= 8192 ? value.length : 0;
  }
  if (typeof value !== "object") return 0;
  if (seen.has(value)) return 0;
  seen.add(value);

  let total = 0;
  if (Array.isArray(value)) {
    for (const item of value) total += estimateRetainedValueBytes(item, seen, budget, depth + 1);
    return total;
  }

  if ((value.type === "image" || value.type === "video") && typeof value.data === "string") {
    total += value.data.length;
  }
  if ((value.type === "image" || value.type === "video") && typeof value.source?.data === "string") {
    total += value.source.data.length;
  }

  for (const [key, child] of Object.entries(value)) {
    if ((value.type === "image" || value.type === "video") && (key === "data" || key === "source")) {
      continue;
    }
    total += estimateRetainedValueBytes(child, seen, budget, depth + 1);
  }
  return total;
}

export function makeBackgroundTaskPrompt(locale: any) {
  const isZh = String(locale || "").startsWith("zh");
  return isZh
    ? `## 后台任务

派出 subagent 或其他后台任务后：

1. 先继续做手头还没做完的工作，不要立刻停下来等
2. 手头工作做完后，调 check_pending_tasks 查看后台任务状态
3. 如果还有任务未完成，不要轮询等待；告知用户任务仍在后台运行，完成后会自动处理
4. 只有需要你继续处理的后台任务，系统才会以 <hana-background-result> 消息送达结果；媒体生成成功由界面和 Bridge 自动处理，不要等待或主动追问。媒体生成失败可能会以 <hana-background-result> 送达：只说明失败原因，并询问用户是否要你新生成一张；原地重新生成只由用户在 UI 中操作`
    : `## Background Tasks

After dispatching subagent or other background tasks:

1. Continue with any remaining work first — do not stop immediately to wait
2. Once your other work is done, call check_pending_tasks to check status
3. If tasks are still pending, do not poll or wait; tell the user the task is still running and will be handled in the background
4. Only background tasks that need your follow-up are delivered via <hana-background-result> messages. Successful media generation is handled by the UI and Bridge automatically; do not wait for it or ask about it again. Failed media generation may be delivered via <hana-background-result>: explain only why it failed, then ask whether the user wants you to create a new image. In-place regeneration is a UI-only action for the user`;
}

export function buildAppendSystemPromptSnapshot({
  baseAppend,
  providerPromptPatches,
  hasDeferredResultStore,
  locale,
  workspaceScope,
}: any) {
  const parts = [
    ...(Array.isArray(baseAppend) ? baseAppend : []),
    ...(Array.isArray(providerPromptPatches) ? providerPromptPatches : []),
  ];
  if (hasDeferredResultStore) {
    parts.push(makeBackgroundTaskPrompt(locale));
  }
  const workspacePrompt = formatWorkspaceScopePrompt({
    primaryCwd: workspaceScope.primaryCwd,
    workspaceFolders: workspaceScope.workspaceFolders,
    locale,
  });
  if (workspacePrompt) parts.push(workspacePrompt);
  return normalizeStringArray(parts);
}

export function readDeepSeekRoleplayExperimentFlag(prefs: any) {
  return getResolvedExperimentValue(prefs, DEEPSEEK_ROLEPLAY_REASONING_PATCH_EXPERIMENT_ID) === true;
}

export function normalizeOptionalText(value: any) {
  return typeof value === "string" ? value.trim() : "";
}

export function normalizeDeepSeekRoleplayReasoningContext(value: any) {
  if (!value || typeof value !== "object" || Array.isArray(value)) return null;
  const locale = normalizeOptionalText(value.locale);
  const agentName = normalizeOptionalText(value.agentName);
  const agentDescription = normalizePlainDescription(value.agentDescription || "", 160);
  if (!locale && !agentName && !agentDescription) return null;
  return {
    ...(locale ? { locale } : {}),
    ...(agentName ? { agentName } : {}),
    ...(agentDescription ? { agentDescription } : {}),
  };
}

export function readAgentRosterDescription(agent: any) {
  if (agent?.agentDir) {
    try {
      const raw = fs.readFileSync(path.join(agent.agentDir, "description.md"), "utf-8");
      const withoutHash = raw.split(/\r?\n/)
        .filter((line) => !line.trim().startsWith("<!--"))
        .join("\n");
      const description = normalizePlainDescription(withoutHash, 160);
      if (description) return description;
    } catch {}
  }
  return "";
}

export function buildDeepSeekRoleplayReasoningContext(agent: any) {
  return normalizeDeepSeekRoleplayReasoningContext({
    locale: agent?.config?.locale || getLocale(),
    agentName: agent?.agentName || agent?.name || agent?.config?.agent?.name || agent?.id,
    agentDescription: readAgentRosterDescription(agent),
  });
}

export function normalizeSessionExperimentFlags(value: any) {
  const context = normalizeDeepSeekRoleplayReasoningContext(value?.deepseekRoleplayReasoningContext);
  return {
    deepseekRoleplayReasoningPatch: value?.deepseekRoleplayReasoningPatch === true,
    ...(context ? { deepseekRoleplayReasoningContext: context } : {}),
  };
}

export function sessionExperimentFlagsForMeta(value: any) {
  const flags = normalizeSessionExperimentFlags(value);
  return flags.deepseekRoleplayReasoningPatch === true ? flags : null;
}

export function hasSessionPermissionModeFields(value: any) {
  return !!value && typeof value === "object" && (
    typeof value.permissionMode === "string"
    || typeof value.accessMode === "string"
    || value.planMode === true
  );
}

export function normalizeSessionWorkspaceMount(value: any) {
  const mountId = typeof value?.workspaceMountId === "string" && value.workspaceMountId.trim()
    ? value.workspaceMountId.trim()
    : (typeof value?.mountId === "string" && value.mountId.trim() ? value.mountId.trim() : null);
  if (!mountId) return null;
  const label = typeof value?.workspaceLabel === "string" && value.workspaceLabel.trim()
    ? value.workspaceLabel.trim()
    : (typeof value?.label === "string" && value.label.trim() ? value.label.trim() : null);
  return {
    mountId,
    label,
  };
}
