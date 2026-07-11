/** Shared bridge-session helpers. */
import fs from "fs";
import path from "path";
import { createAgentSession, SessionManager } from "../../lib/pi-sdk/index.ts";
import { createDefaultSettings } from ".././session-defaults.ts";
import { compactSessionWithCachePreservation } from ".././session-compactor.ts";
import { repairOrphanToolResultEntriesInFile } from ".././session-health.ts";
import { debugLog, createModuleLogger } from "../../lib/debug-log.ts";
import { t, getLocale } from "../../lib/i18n.ts";
import { atomicWriteSync, safeReadJSON } from "../../shared/safe-fs.ts";
import { findModel } from "../../shared/model-ref.ts";
import { teardownSessionResources } from ".././session-teardown.ts";
import {
  pruneSessionInlineMediaHistory,
  repairSessionInlineMediaEntriesInFile,
} from ".././session-inline-media-prune.ts";
import { isAbortLikeError, prepareVisionInputForTextOnlyModel } from ".././vision-prepare.ts";
import { prepareModelImageInputsForPrompt } from ".././model-image-preprocess.ts";
import { withVisionContextInjectionExtension } from ".././vision-context-injector.ts";
import { normalizeBridgePermissionMode, SESSION_PERMISSION_MODES } from ".././session-permission-mode.ts";
import { uniqueToolNames } from "../../shared/tool-categories.ts";
import { collectMediaItems } from "../../lib/tools/media-details.ts";
import { formatSettingsUpdateText } from "../../lib/tools/settings-update-result.ts";
import { materializeBridgeInboundFiles } from "../../lib/session-files/bridge-inbound-files.ts";
import {
  modelSupportsDirectAudioInput,
  modelSupportsAudioInput,
  modelSupportsDirectVideoInput,
  modelSupportsVideoInput,
} from "../../shared/model-capabilities.ts";
import {
  appendBridgePromptLine,
  bridgeContextIndexMeta,
  buildBridgeContext,
} from "../../lib/bridge/bridge-context.ts";
import {
  buildFreshCompactMetaPatch,
  buildFreshCompactSnapshot,
  getFreshCompactNoopReason,
  normalizeFreshCompactNoopReason,
  shouldRunFreshCompact,
} from "../../lib/fresh-compact/policy.ts";
import {
  buildSessionPromptSnapshot,
  createPromptSnapshotResourceLoader,
  normalizeSessionPromptSnapshot,
} from ".././session-prompt-snapshot.ts";
import {
  normalizeSessionThinkingLevel,
  resolveModelDefaultThinkingLevel,
} from ".././session-thinking-level.ts";
import { repairRestoredToolSnapshot, sameToolNames } from ".././tool-snapshot-repair.ts";
export const log = createModuleLogger("bridge-session");

export function assertVideoInputSupported(model, videos) {
  if (!videos?.length) return;
  if (!modelSupportsVideoInput(model)) {
    throw new Error("current model does not support video input");
  }
  if (!modelSupportsDirectVideoInput(model)) {
    throw new Error("current provider does not support direct video input");
  }
}

export function assertAudioInputSupported(model, audios) {
  if (!audios?.length) return;
  if (!modelSupportsAudioInput(model)) {
    throw new Error("current model does not support audio input");
  }
  if (!modelSupportsDirectAudioInput(model)) {
    throw new Error("current provider does not support direct audio input");
  }
}

export function buildPromptMediaOptions(opts) {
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

export function getProviderMessageEndError(event) {
  if (event?.type !== "message_end" || event.message?.stopReason !== "error") return null;
  return event.message.errorMessage || event.message.error?.message || "Unknown error";
}

export function valueText(value) {
  return typeof value === "string" ? value.trim() : "";
}

export function valueRecord(value) {
  return value && typeof value === "object" && !Array.isArray(value) ? value : {};
}

export function formatCronDaily(schedule) {
  const raw = valueText(schedule);
  const match = raw.match(/^(\d{1,2})\s+(\d{1,2})\s+\*\s+\*\s+\*$/);
  if (!match) return "";
  const minute = Number(match[1]);
  const hour = Number(match[2]);
  if (!Number.isInteger(minute) || !Number.isInteger(hour) || minute > 59 || hour > 23) return "";
  return `每天 ${String(hour).padStart(2, "0")}:${String(minute).padStart(2, "0")}`;
}

export function formatAutomationSchedule(jobData) {
  const type = valueText(jobData.type || jobData.scheduleType);
  const schedule = jobData.schedule;
  if (type === "cron") return formatCronDaily(schedule) || valueText(schedule);
  if (type === "every") {
    const ms = typeof schedule === "number" ? schedule : Number(schedule);
    if (Number.isFinite(ms) && ms > 0) {
      const minutes = Math.round(ms / 60_000);
      if (minutes > 0) return `每 ${minutes} 分钟`;
    }
  }
  if (type === "at") {
    const date = new Date(schedule);
    if (!Number.isNaN(date.getTime())) return date.toLocaleString("zh-CN", { hour12: false });
  }
  return valueText(schedule);
}

export function formatBridgePlatform(context) {
  const platform = valueText(context?.platform);
  if (platform === "wechat") return "微信";
  if (platform === "feishu") return "飞书";
  if (platform === "telegram") return "Telegram";
  if (platform === "qq") return "QQ";
  return platform;
}

export function resolveAutomationAgentLabel(jobData, deps) {
  const executor = valueRecord(jobData.executor);
  const agentId = valueText(jobData.actorAgentId) || valueText(executor.agentId);
  if (!agentId) return "";
  const agent = deps?.getAgentById?.(agentId);
  return valueText(agent?.agentName) || valueText(agent?.name) || agentId;
}

export function formatAutomationSuggestionText(payload, deps: any = {}) {
  const suggestions = (Array.isArray(payload) ? payload : [payload])
    .filter((item) => item && typeof item === "object");
  if (!suggestions.length) return "";

  const blocks = suggestions.map((suggestion, index) => {
    const jobData = valueRecord(suggestion.jobData);
    const title = valueText(jobData.label) || valueText(suggestion.title) || "未命名自动任务";
    const schedule = formatAutomationSchedule(jobData);
    const agentLabel = resolveAutomationAgentLabel(jobData, deps);
    const prompt = valueText(jobData.prompt) || valueText(suggestion.description);
    const shortCode = valueText(suggestion.shortCode) || valueText(suggestion.suggestionShortCode);
    const platform = formatBridgePlatform(deps.bridgeContext);
    const lines = suggestions.length > 1 ? [`${index + 1}.`] : [];
    lines.push(`标题：${title}`);
    if (schedule) lines.push(`时间：${schedule}`);
    if (agentLabel) lines.push(`执行助手：${agentLabel}`);
    if (platform) lines.push(`平台：${platform}`);
    if (prompt) lines.push(`任务内容：${prompt}`);
    if (shortCode) lines.push(`建议ID：${shortCode}`);
    return lines.join("\n");
  });

  if (suggestions.length === 1) {
    const shortCode = valueText(suggestions[0].shortCode) || valueText(suggestions[0].suggestionShortCode);
    return [
      "我准备了一项自动任务建议：",
      blocks[0],
      "",
      "回复 /apply 即可创建这个任务。",
      ...(shortCode ? [`也可以回复 /apply ${shortCode} 精确创建这一项。`] : []),
    ].join("\n");
  }

  return [
    `我准备了 ${suggestions.length} 项自动任务建议：`,
    blocks.join("\n\n"),
    "",
    "回复 /apply 创建最新这一项。",
    "也可以回复 /apply <建议ID> 精确创建。",
  ].join("\n");
}

export function recordBridgeAssistantUsage({ ledger, event, sessionPath, agent, model, bridgeContext }) {
  if (!ledger || event?.type !== "message_end" || event.message?.role !== "assistant") return null;
  const conversationType = bridgeContext?.chatType === "channel" ? "channel" : "dm";
  const conversationId = bridgeContext?.sessionKey || bridgeContext?.chatId || sessionPath || "unknown";
  const usageContext = bridgeContext?.isBridgeSession
    ? {
        source: {
          subsystem: "phone",
          operation: "reply",
          surface: conversationType,
          trigger: "user",
        },
        attribution: {
          kind: "phone_conversation",
          agentId: agent?.id || bridgeContext?.agentId || null,
          conversationId,
          conversationType,
          sessionPath,
        },
      }
    : {
        source: {
          subsystem: "session",
          operation: "reply",
          surface: "bridge",
          trigger: "user",
        },
        attribution: {
          kind: "session",
          agentId: agent?.id || null,
          sessionPath,
        },
      };
  const modelMeta = {
    provider: model?.provider ?? null,
    modelId: model?.id ?? null,
    api: model?.api ?? null,
  };
  if (event.message?.usage) {
    return ledger.record({
      model: modelMeta,
      usage: event.message.usage,
      usageContext,
      costRates: model?.cost,
    });
  }
  const errorMessage = getProviderMessageEndError(event);
  if (errorMessage) {
    const request = ledger.start({
      model: modelMeta,
      usageContext,
      costRates: model?.cost,
    });
    return ledger.recordError(request.requestId, new Error(errorMessage));
  }
  return null;
}

/**
 * 构造 executeExternalMessage 的结构化结果（#1607）。
 * 正文 / 错误 / 截断三者正交：provider/transport 出错不再吞掉已生成的 partial text。
 */
export function buildExternalMessageResult({ capturedText, toolMedia, error }) {
  const text = (capturedText || "").trim() || null;
  const normalizedError = error == null || error === "" ? null : String(error);
  return {
    text,
    toolMedia: Array.isArray(toolMedia) ? [...toolMedia] : [],
    error: normalizedError,
    // 有错误且已有可见正文 ⇒ 正文不可信为完整
    truncated: !!(normalizedError && text),
  };
}

export function zeroUsage() {
  return {
    input: 0,
    output: 0,
    cacheRead: 0,
    cacheWrite: 0,
    totalTokens: 0,
    cost: {
      input: 0,
      output: 0,
      cacheRead: 0,
      cacheWrite: 0,
      total: 0,
    },
  };
}

export function warnVisionContextInjection(entry) {
  if (typeof entry === "string") {
    log.warn(`${entry}`);
    return;
  }
  log.warn(`vision context injection diagnostic: ${JSON.stringify(entry)}`);
}

export function readLastJsonlEntry(filePath) {
  let raw = "";
  try {
    raw = fs.readFileSync(filePath, "utf-8");
  } catch {
    return null;
  }
  const lines = raw.trimEnd().split(/\r?\n/);
  for (let i = lines.length - 1; i >= 0; i--) {
    const line = lines[i]?.trim();
    if (!line) continue;
    try {
      return JSON.parse(line);
    } catch {
      return null;
    }
  }
  return null;
}

export function addAttachedImageMarkers(text, imageAttachmentPaths) {
  const promptText = text || "";
  const missing = Array.from(new Set(imageAttachmentPaths || []))
    .filter((filePath) => filePath && !promptText.includes(`[attached_image: ${filePath}]`));
  if (!missing.length) return promptText;
  const markerText = missing.map((filePath) => `[attached_image: ${filePath}]`).join("\n");
  return promptText ? `${markerText}\n${promptText}` : markerText;
}
