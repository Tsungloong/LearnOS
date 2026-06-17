import { EDUCATION_RESOURCE_PACK_READY } from "./event-topics.ts";
import { getEducationDataAccess } from "./education-data-access.ts";
import {
  buildNotifyPayload,
  collectFilesFromResult,
  normalizeStageFilesResult,
  uniqueFiles,
  uniqueStrings,
} from "./orchestration.ts";

const pendingPacks = new Map<string, any>();
const taskToPacks = new Map<string, Set<string>>();

function asRecord(value: unknown): Record<string, any> {
  return value && typeof value === "object" && !Array.isArray(value) ? value as Record<string, any> : {};
}

function textOrNull(value: unknown) {
  return typeof value === "string" && value.trim() ? value.trim() : null;
}

function makePackId(resourcePack: Record<string, any>, sessionPath?: string | null) {
  const title = textOrNull(resourcePack.title) || "pack";
  const session = textOrNull(sessionPath) || textOrNull(resourcePack.sessionPath) || "session";
  return `${session}:${title}:${Date.now()}:${Math.random().toString(36).slice(2, 8)}`;
}

function parseJsonResult(value: any) {
  if (typeof value !== "string") return value;
  const text = value.trim();
  if (!text || (text[0] !== "{" && text[0] !== "[")) return value;
  try { return JSON.parse(text); } catch { return value; }
}

function addTaskId(out: Set<string>, value: unknown) {
  const taskId = textOrNull(value);
  if (taskId) out.add(taskId);
}

export function extractDeferredTaskIds(value: any, out = new Set<string>()) {
  if (!value) return out;
  if (Array.isArray(value)) {
    for (const item of value) extractDeferredTaskIds(item, out);
    return out;
  }
  const record = asRecord(value);
  addTaskId(out, record.taskId);
  addTaskId(out, record.runId);
  addTaskId(out, record.details?.taskId);
  addTaskId(out, record.details?.runId);
  addTaskId(out, record.details?.result?.taskId);
  addTaskId(out, record.details?.result?.runId);
  extractDeferredTaskIds(record.childResults, out);
  extractDeferredTaskIds(record.result?.childResults, out);
  extractDeferredTaskIds(record.details?.result?.childResults, out);
  return out;
}

function notificationHandled(result: any) {
  if (!result || result.skipped === true || result.ok === false) return false;
  if (result.details?.sent === false) return false;
  return true;
}

function terminalStatus(status: unknown) {
  return status === "success" || status === "failed" || status === "aborted";
}

function pendingReason(record: any) {
  const failed = Array.from(record.results.values()).filter((event: any) => event.status !== "success");
  if (failed.length > 0) return "child_runs_finished_without_artifacts";
  return "no_files_to_stage";
}

async function invokeAdapter(adapters: Record<string, any>, name: string, payload: Record<string, any>) {
  const adapter = adapters?.[name];
  if (typeof adapter !== "function") {
    return {
      skipped: true,
      reason: "adapter_unavailable",
      tool: name === "stageFiles" ? "stage_files" : name,
      payload,
    };
  }
  try {
    return await adapter(payload);
  } catch (err) {
    return {
      ok: false,
      skipped: true,
      reason: "adapter_failed",
      tool: name === "stageFiles" ? "stage_files" : name,
      error: err?.message || String(err),
      payload,
    };
  }
}

async function finalizeRecord(record: any) {
  if (record.finalized) return;
  const allTerminal = Array.from(record.taskIds).every((taskId) => terminalStatus(record.results.get(taskId)?.status));
  if (!allTerminal) return;
  record.finalized = true;

  const filesForStaging = uniqueFiles(Array.from(record.results.values()).flatMap((event: any) => (
    event.status === "success" ? collectFilesFromResult(parseJsonResult(event.result)) : []
  )));
  const fileIds = uniqueStrings(filesForStaging.map((file) => file.fileId));
  const filepaths = uniqueStrings(filesForStaging.map((file) => file.filePath));
  const resourcePack = record.resourcePack;

  if (fileIds.length === 0 && filepaths.length === 0) {
    resourcePack.status = "pending_artifacts";
    resourcePack.delivery = {
      ...(resourcePack.delivery || {}),
      status: "pending_artifacts",
      ready: false,
      pendingReason: pendingReason(record),
    };
    record.bus?.emit?.({
      type: EDUCATION_RESOURCE_PACK_READY,
      studentId: resourcePack.studentId,
      status: resourcePack.status,
      agentId: record.agentId || null,
      sessionPath: record.sessionPath || null,
      resourcePack,
      notificationHandled: true,
    }, record.sessionPath || null);
    if (record.ctx?.educationDataAccess || (typeof record.dataDir === "string" && record.dataDir)) {
      getEducationDataAccess(record.ctx || { dataDir: record.dataDir }).writeResourcePack(resourcePack);
    }
    return;
  }

  const stagePayload = {
    ...(fileIds.length > 0 ? { fileIds } : {}),
    ...(filepaths.length > 0 ? { filepaths } : {}),
    label: resourcePack.title || "Learning resource suggestion",
  };
  const stageResult = await invokeAdapter(record.adapters, "stageFiles", stagePayload);
  const stageFiles = normalizeStageFilesResult(stageResult);
  const ready = stageFiles.length > 0;
  resourcePack.status = ready ? "ready" : "pending_artifacts";
  resourcePack.delivery = {
    ...(resourcePack.delivery || {}),
    status: resourcePack.status,
    ready,
    protocol: "stage_files",
    stageFiles,
    pendingReason: ready ? null : "no_staged_files",
  };

  const notifyPayload = buildNotifyPayload(resourcePack);
  const notifyResult = ready
    ? await invokeAdapter(record.adapters, "notify", notifyPayload)
    : { skipped: true, reason: "no_staged_files", tool: "notify", payload: notifyPayload };

  let bridgeSync = null;
  const bridgeTargets = Array.isArray(resourcePack.delivery?.bridgeTargets) ? resourcePack.delivery.bridgeTargets : [];
  if (ready && bridgeTargets.length > 0) {
    bridgeSync = await invokeAdapter(record.adapters, "bridgeSync", {
      sessionPath: record.sessionPath || null,
      agentId: record.agentId || null,
      targets: bridgeTargets,
      resourcePack,
      stageFiles,
    });
  } else if (bridgeTargets.length > 0) {
    bridgeSync = { skipped: true, reason: "no_staged_files", tool: "bridge.sync", targets: bridgeTargets };
  }

  record.bus?.emit?.({
    type: EDUCATION_RESOURCE_PACK_READY,
    studentId: resourcePack.studentId,
    status: resourcePack.status,
    agentId: record.agentId || null,
    sessionPath: record.sessionPath || null,
    resourcePack,
    delivery: {
      stageFiles,
      bridgeTargets,
      notify: notifyResult,
      bridgeSync,
    },
    notificationHandled: resourcePack.status !== "ready" || notificationHandled(notifyResult),
  }, record.sessionPath || null);
  if (record.ctx?.educationDataAccess || (typeof record.dataDir === "string" && record.dataDir)) {
    getEducationDataAccess(record.ctx || { dataDir: record.dataDir }).writeResourcePack(resourcePack);
  }
}

export function registerPendingResourcePack({
  resourcePack,
  adapters,
  bus,
  ctx = null,
  dataDir = null,
  agentId = null,
  sessionPath = null,
}: {
  resourcePack: any;
  adapters?: Record<string, any>;
  bus?: any;
  ctx?: any;
  dataDir?: string | null;
  agentId?: string | null;
  sessionPath?: string | null;
}) {
  const pack = asRecord(resourcePack);
  if (pack.status !== "pending_artifacts") {
    return { registered: false, reason: "resource_pack_not_pending", taskIds: [] };
  }
  const taskIds = Array.from(extractDeferredTaskIds(pack.orchestration?.childRuns));
  if (taskIds.length === 0) {
    return { registered: false, reason: "no_deferred_child_tasks", taskIds: [] };
  }

  const packId = makePackId(pack, sessionPath);
  const record = {
    packId,
    resourcePack: pack,
    adapters: adapters || {},
    bus,
    ctx,
    dataDir,
    agentId,
    sessionPath,
    taskIds: new Set(taskIds),
    results: new Map(),
    finalized: false,
  };
  pendingPacks.set(packId, record);
  for (const taskId of taskIds) {
    if (!taskToPacks.has(taskId)) taskToPacks.set(taskId, new Set());
    taskToPacks.get(taskId)?.add(packId);
  }
  return { registered: true, packId, taskIds };
}

export async function handleDeferredResourcePackResult(event: any, scopedSessionPath?: string | null) {
  const taskId = textOrNull(event?.taskId);
  if (!taskId || !terminalStatus(event?.status)) return;
  const packIds = taskToPacks.get(taskId);
  if (!packIds || packIds.size === 0) return;

  for (const packId of Array.from(packIds)) {
    const record = pendingPacks.get(packId);
    if (!record) continue;
    if (record.sessionPath && scopedSessionPath && record.sessionPath !== scopedSessionPath) continue;
    record.results.set(taskId, event);
    await finalizeRecord(record);
    if (record.finalized) {
      pendingPacks.delete(packId);
      for (const childTaskId of record.taskIds) {
        const owners = taskToPacks.get(childTaskId);
        owners?.delete(packId);
        if (owners && owners.size === 0) taskToPacks.delete(childTaskId);
      }
    }
  }
}

export function createEducationResourcePackConvergence(ctx: any) {
  if (!ctx.bus?.subscribe) {
    ctx.log?.warn?.("education resource pack convergence skipped: bus subscribe unavailable");
    return () => {};
  }
  return ctx.bus.subscribe((event, scopedSessionPath) => {
    void handleDeferredResourcePackResult(event, scopedSessionPath).catch((err) => {
      ctx.log?.error?.(`education resource pack convergence failed: ${err?.message || err}`);
    });
  }, { types: ["deferred_result"] });
}
