const DEFAULT_RESOURCE_KINDS = [
  "lesson_doc",
  "concept_map",
  "exercise_set",
  "reading_list",
  "coding_case",
];

const RESOURCE_KIND_LABELS = {
  lesson_doc: "lesson document",
  lesson_plan: "lesson plan",
  concept_map: "concept map",
  exercise_set: "exercises",
  reading_list: "reading list",
  coding_case: "coding case",
  case_study: "cases",
  video_script: "video script",
  animation_storyboard: "animation storyboard",
};

function asRecord(value: unknown): Record<string, any> {
  return value && typeof value === "object" && !Array.isArray(value) ? value as Record<string, any> : {};
}

function textOrNull(value: unknown) {
  return typeof value === "string" && value.trim() ? value.trim() : null;
}

function normalizedText(value: unknown, fallback: string) {
  return textOrNull(value) || fallback;
}

export function uniqueStrings(values: unknown[]) {
  return Array.from(new Set(
    values
      .flatMap((value) => Array.isArray(value) ? value : [value])
      .map((value) => typeof value === "string" ? value.trim() : "")
      .filter(Boolean),
  ));
}

function normalizeKind(value: unknown) {
  const text = textOrNull(value);
  if (!text) return null;
  const normalized = text
    .toLowerCase()
    .replace(/[\s-]+/g, "_")
    .replace(/[^a-z0-9_]/g, "");
  const aliases: Record<string, string> = {
    lesson_plan: "lesson_doc",
    lesson: "lesson_doc",
    practice_set: "exercise_set",
    exercises: "exercise_set",
    case_study: "coding_case",
    code_case: "coding_case",
  };
  return aliases[normalized] || normalized;
}

function normalizeArtifact(raw: unknown) {
  const artifact = asRecord(raw);
  const kind = normalizeKind(artifact.kind || artifact.type) || "artifact";
  const fileId = textOrNull(artifact.fileId || artifact.id);
  const filePath = textOrNull(artifact.filePath || artifact.path);
  return {
    kind,
    title: normalizedText(artifact.title || artifact.label || artifact.name, RESOURCE_KIND_LABELS[kind] || kind),
    ...(fileId ? { fileId } : {}),
    ...(filePath ? { filePath } : {}),
    ...(artifact.mime ? { mime: artifact.mime } : {}),
    ...(artifact.description ? { description: artifact.description } : {}),
  };
}

function normalizeBridgeTargets(values: unknown) {
  if (!Array.isArray(values)) return [];
  return values
    .map((value) => asRecord(value))
    .map((target) => {
      const platform = textOrNull(target.platform);
      const chatId = textOrNull(target.chatId);
      const sessionKey = textOrNull(target.sessionKey);
      if (!platform || !chatId) return null;
      return {
        platform,
        chatId,
        ...(sessionKey ? { sessionKey } : {}),
        ...(target.agentId ? { agentId: target.agentId } : {}),
        ...(target.chatType ? { chatType: target.chatType } : {}),
      };
    })
    .filter(Boolean);
}

function buildSubtasks(input: Record<string, any>) {
  const requested = uniqueStrings(input.requestedArtifacts || input.resourceKinds || input.kinds || []);
  const artifactKinds = Array.isArray(input.artifacts)
    ? input.artifacts.map((artifact) => normalizeKind(asRecord(artifact).kind || asRecord(artifact).type)).filter(Boolean)
    : [];
  const kinds = uniqueStrings([
    requested.length > 0 ? requested.map(normalizeKind).filter(Boolean) : DEFAULT_RESOURCE_KINDS,
    artifactKinds,
  ]);
  return kinds.map((kind) => {
    const normalizedKind = normalizeKind(kind) || "artifact";
    const label = RESOURCE_KIND_LABELS[normalizedKind] || normalizedKind.replace(/_/g, " ");
    return {
      kind: normalizedKind,
      label,
      deliveryProtocol: "stage_files",
      prompt: buildSubtaskPrompt(input, normalizedKind, label),
    };
  });
}

function buildSubtaskPrompt(input: Record<string, any>, kind: string, label: string) {
  const title = normalizedText(input.title, "Learning resource suggestion");
  const learner = textOrNull(input.studentId) || "self";
  const topic = textOrNull(input.topic || input.courseGoal || input.goal) || title;
  const context = input.context || input.profile || input.path || null;
  return [
    `Prepare the ${label} portion of the learning suggestion "${title}".`,
    `Learner: ${learner}. Treat this as the current user when the id is "self".`,
    `Topic or goal: ${topic}.`,
    "Return concise self-study guidance the learner can use directly for reflection, practice, and the next learning step.",
    "Do not invent a delivery protocol, modify HanaAgent's main prompt, or send files externally; all final artifacts must be delivered by the parent through stage_files.",
    context ? `Context:\n${JSON.stringify(context, null, 2)}` : "",
    `Resource kind: ${kind}.`,
  ].filter(Boolean).join("\n\n");
}

function isComplexPack(input: Record<string, any>, subtasks: any[]) {
  const complexity = textOrNull(input.complexity || input.mode);
  if (complexity === "complex" || complexity === "workflow") return true;
  if (input.useWorkflow === true) return true;
  return subtasks.length > 6;
}

async function invokeAdapter(adapters: Record<string, any>, name: string, payload: Record<string, any>) {
  const adapter = adapters?.[name];
  if (typeof adapter !== "function") {
    return {
      skipped: true,
      reason: "adapter_unavailable",
      tool: adapterToolName(name),
      payload,
    };
  }
  return adapter(payload);
}

function adapterToolName(name: string) {
  if (name === "stageFiles") return "stage_files";
  if (name === "bridgeSync") return "bridge.sync";
  return name;
}

export function collectFilesFromResult(result: any) {
  const files = [];
  const push = (item) => {
    const file = asRecord(item);
    const fileId = textOrNull(file.fileId || file.id);
    const filePath = textOrNull(file.filePath || file.path || file.realPath);
    if (!fileId && !filePath) return;
    files.push({
      ...(fileId ? { fileId } : {}),
      ...(filePath ? { filePath } : {}),
      ...(file.label || file.displayName || file.filename ? { label: file.label || file.displayName || file.filename } : {}),
      ...(file.kind ? { kind: file.kind } : {}),
      ...(file.mime ? { mime: file.mime } : {}),
      ...(file.sessionPath ? { sessionPath: file.sessionPath } : {}),
    });
  };
  if (Array.isArray(result?.sessionFiles)) result.sessionFiles.forEach(push);
  if (Array.isArray(result?.files)) result.files.forEach(push);
  if (Array.isArray(result?.details?.files)) result.details.files.forEach(push);
  if (Array.isArray(result?.details?.media?.items)) result.details.media.items.forEach(push);
  if (Array.isArray(result?.childResults)) {
    for (const childResult of result.childResults) {
      files.push(...collectFilesFromResult(childResult));
    }
  }
  if (Array.isArray(result?.details?.result?.childResults)) {
    for (const childResult of result.details.result.childResults) {
      files.push(...collectFilesFromResult(childResult));
    }
  }
  if (Array.isArray(result?.result?.childResults)) {
    for (const childResult of result.result.childResults) {
      files.push(...collectFilesFromResult(childResult));
    }
  }
  return files;
}

export function uniqueFiles(files: any[]) {
  const seen = new Set();
  const out = [];
  for (const file of files) {
    const key = file.fileId ? `id:${file.fileId}` : `path:${file.filePath}`;
    if (!key || seen.has(key)) continue;
    seen.add(key);
    out.push(file);
  }
  return out;
}

export function normalizeStageFilesResult(result: any) {
  if (Array.isArray(result?.files)) return result.files;
  if (Array.isArray(result?.details?.files)) return result.details.files;
  return [];
}

function buildWorkflowPayload(input: Record<string, any>, subtasks: any[]) {
  const title = normalizedText(input.title, "Learning resource suggestion");
  return {
    name: `education resource suggestion: ${title}`,
    description: "Coordinate education resource suggestion subtasks and return artifacts for parent stage_files delivery.",
    subtasks,
    guidance: {
      deliveryProtocol: "stage_files",
      externalSync: "Bridge sync is a separate host responsibility; do not implement platform adapters in resource tasks.",
    },
  };
}

export function buildNotifyPayload(resourcePack: Record<string, any>) {
  const studentId = textOrNull(resourcePack.studentId) || "self";
  const title = normalizedText(resourcePack.title, "Learning resource suggestion");
  return {
    title: `${title} is ready`,
    body: `Learning resource suggestion for ${studentId} is ready for review or delivery.`,
    audience: "owner",
    contextPolicy: "record_when_delivered",
    resourcePack,
  };
}

export async function orchestrateLearningPack(input: any = {}, options: any = {}) {
  const normalizedInput = asRecord(input);
  const adapters = asRecord(options.adapters);
  const studentId = textOrNull(normalizedInput.studentId);
  const title = normalizedText(normalizedInput.title, "Learning resource suggestion");
  const subtasks = buildSubtasks(normalizedInput);
  const complex = isComplexPack(normalizedInput, subtasks);
  const artifacts = Array.isArray(normalizedInput.artifacts)
    ? normalizedInput.artifacts.map(normalizeArtifact)
    : [];
  const bridgeTargets = normalizeBridgeTargets(normalizedInput.bridgeTargets);
  const hostCalls = [];
  const childResults = [];
  const packId = normalizedText(
    normalizedInput.packId || normalizedInput.resourcePackId,
    `pack-${Date.now()}-${Math.random().toString(36).slice(2, 8)}`,
  );

  if (complex) {
    const payload = buildWorkflowPayload(normalizedInput, subtasks);
    const result = await invokeAdapter(adapters, "workflow", payload);
    childResults.push(result);
    hostCalls.push({ tool: "workflow", payload, result });
  } else {
    for (const subtask of subtasks) {
      const payload = {
        task: subtask.prompt,
        label: subtask.label,
        access: "write",
        ...(textOrNull(normalizedInput.agent) ? { agent: textOrNull(normalizedInput.agent) } : {}),
      };
      const result = await invokeAdapter(adapters, "subagent", payload);
      childResults.push(result);
      hostCalls.push({ tool: "subagent", payload, result });
    }
  }

  const filesForStaging = uniqueFiles([
    ...artifacts,
    ...childResults.flatMap(collectFilesFromResult),
  ]);
  const fileIds = uniqueStrings(filesForStaging.map((file) => file.fileId));
  const filepaths = uniqueStrings(filesForStaging.map((file) => file.filePath));
  const stagePayload = {
    ...(fileIds.length > 0 ? { fileIds } : {}),
    ...(filepaths.length > 0 ? { filepaths } : {}),
    label: title,
  };
  const shouldStage = fileIds.length > 0 || filepaths.length > 0;
  const stageResult = shouldStage
    ? await invokeAdapter(adapters, "stageFiles", stagePayload)
    : { skipped: true, reason: "no_files_to_stage", tool: "stage_files", payload: stagePayload };
  hostCalls.push({ tool: "stage_files", payload: stagePayload, result: stageResult });

  const stageFiles = normalizeStageFilesResult(stageResult);
  const deliveryStatus = stageFiles.length > 0 ? "ready" : "pending_artifacts";
  const pendingReason = shouldStage ? "no_staged_files" : "no_files_to_stage";
  const resourcePack: Record<string, any> = {
    schemaVersion: 1,
    packId,
    status: deliveryStatus,
    studentId,
    title,
    artifacts,
    orchestration: {
      engine: complex ? "workflow" : "subagent",
      subtasks,
      childRuns: childResults,
    },
    delivery: {
      status: deliveryStatus,
      ready: deliveryStatus === "ready",
      protocol: "stage_files",
      stageFiles,
      bridgeTargets,
    },
    updatedAt: new Date().toISOString(),
  };

  const notifyPayload = buildNotifyPayload(resourcePack);
  const notifyResult = deliveryStatus === "ready"
    ? await invokeAdapter(adapters, "notify", notifyPayload)
    : { skipped: true, reason: pendingReason, tool: "notify", payload: notifyPayload };
  hostCalls.push({ tool: "notify", payload: notifyPayload, result: notifyResult });

  let bridgeSync = null;
  if (bridgeTargets.length > 0 && deliveryStatus === "ready") {
    const bridgePayload = {
      sessionPath: options.sessionPath || null,
      agentId: options.agentId || null,
      targets: bridgeTargets,
      resourcePack,
      stageFiles,
    };
    bridgeSync = await invokeAdapter(adapters, "bridgeSync", bridgePayload);
    hostCalls.push({ tool: "bridge.sync", payload: bridgePayload, result: bridgeSync });
  } else if (bridgeTargets.length > 0) {
    const bridgePayload = {
      sessionPath: options.sessionPath || null,
      agentId: options.agentId || null,
      targets: bridgeTargets,
      resourcePack,
      stageFiles,
    };
    bridgeSync = { skipped: true, reason: pendingReason, tool: "bridge.sync", payload: bridgePayload };
    hostCalls.push({ tool: "bridge.sync", payload: bridgePayload, result: bridgeSync });
  }

  return {
    resourcePack,
    plan: {
      engine: complex ? "workflow" : "subagent",
      subtasks,
      deliveryProtocol: "stage_files",
    },
    delivery: {
      stageFiles,
      bridgeTargets,
      notify: notifyResult,
      bridgeSync,
    },
    hostCalls,
  };
}
