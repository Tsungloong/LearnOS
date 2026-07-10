import { assertSafeStudentId } from "../lib/education-ids.ts";
import { EDUCATION_ERROR_CODE } from "../../../shared/education-contract.ts";
import { execute as analyzeStudentProfile } from "../tools/analyze-student-profile.ts";
import { execute as assessLearning } from "../tools/assess-learning.ts";
import { execute as orchestrateLearningPack } from "../tools/orchestrate-learning-pack.ts";
import { execute as planLearningPath } from "../tools/plan-learning-path.ts";
import {
  appendEducationSidecarEvent,
  buildThresholdEvent,
  readEducationSidecarState,
  updateEducationSidecarState,
} from "../lib/sidecar-store.ts";

function asRecord(value: unknown): Record<string, any> {
  return value && typeof value === "object" && !Array.isArray(value) ? value as Record<string, any> : {};
}

function compact(value: unknown, fallback = "") {
  const text = String(value ?? "").replace(/\s+/g, " ").trim();
  return text || fallback;
}

function evidenceItems(body: Record<string, any>) {
  return Array.isArray(body.evidence) ? body.evidence : [];
}

const REAL_SIGNAL_PLACEHOLDERS = new Set([
  "当前学习目标",
  "当前主题",
  "当前学习主题",
  "一次学习反思",
  "个人学习建议",
  "学习资源建议",
  "继续当前学习进度",
  "current learning goal",
  "current topic",
  "current learning topic",
  "one learning reflection",
  "personal learning recommendation",
  "learning resource suggestion",
  "continue current learning progress",
]);

function realSignalText(value: unknown) {
  const text = compact(value);
  if (!text) return "";
  if (REAL_SIGNAL_PLACEHOLDERS.has(text)) return "";
  if (REAL_SIGNAL_PLACEHOLDERS.has(text.toLowerCase())) return "";
  if (/^(?:\?|\uFFFD){2,}$/.test(text)) return "";
  if (/^(current|default|placeholder)$/i.test(text)) return "";
  return text;
}

function realEvidenceText(body: Record<string, any>) {
  return evidenceItems(body)
    .map((entry) => {
      if (typeof entry === "string") return realSignalText(entry);
      if (!entry || typeof entry !== "object" || Array.isArray(entry)) return "";
      return [
        entry.note,
        entry.summary,
        entry.errorPattern,
        entry.answer,
        entry.attempt,
        entry.reflection,
        entry.topic,
      ].map(realSignalText).filter(Boolean).join(" ");
    })
    .filter(Boolean)
    .join(" ");
}

function hasScoredEvidence(body: Record<string, any>) {
  return evidenceItems(body).some((entry) => {
    if (!entry || typeof entry !== "object" || Array.isArray(entry)) return false;
    if (typeof entry.score === "number") return true;
    if (entry.correct === true || entry.correct === false) return true;
    if (entry.passed === true || entry.passed === false) return true;
    return false;
  });
}

function realLearningSignalError(action: string, body: Record<string, any>) {
  const signal = realSignalText(body.learningSignal || body.conversationText || body.summary);
  const goal = realSignalText(body.courseGoal || body.goal);
  const topic = realSignalText(body.topic);
  const evidence = realEvidenceText(body);
  const scoredEvidence = hasScoredEvidence(body);
  const resourceTitle = realSignalText(body.resourceTitle || body.title);

  if (action === "profile" && !(signal || goal || topic || evidence)) {
    return "需要先输入真实学习信号、目标或证据，不能用空表单或默认占位更新学习画像。";
  }
  if (action === "path" && !(goal || topic || signal)) {
    return "生成路径需要明确学习目标、当前主题或真实学习信号。";
  }
  if (action === "assessment" && !(evidence || scoredEvidence || signal)) {
    return "记录评估需要练习结果、错题、笔记、分数或一句真实观察作为证据。";
  }
  if (action === "resource-pack" && !(resourceTitle && (topic || goal || signal || evidence))) {
    return "资源建议必须有明确标题，并绑定目标、主题或薄弱证据。";
  }
  if (action === "bootstrap" && !(signal && (goal || topic || evidence))) {
    return "一键更新需要同时提供真实学习信号，以及目标、主题或证据中的至少一项。";
  }
  return null;
}

function rejectInvalidAction(c: any, action: string, body: Record<string, any>) {
  const message = realLearningSignalError(action, body);
  if (!message) return null;
  return c.json({
    ok: false,
    error: {
      code: EDUCATION_ERROR_CODE.ACTION_REQUIRES_REAL_LEARNING_SIGNAL,
      action,
      message,
      rejectedPlaceholders: [
        "当前学习目标",
        "当前主题",
        "个人学习建议",
        "一次学习反思",
      ],
    },
  }, 400);
}

function resultEducation(result: any) {
  return asRecord(asRecord(result?.details).education);
}

async function readBody(c: any) {
  try {
    return asRecord(await c.req.json());
  } catch {
    return {};
  }
}

function localStageFiles(payload: any = {}) {
  const label = compact(payload.label, "Learning resource suggestion");
  const fileIds = Array.isArray(payload.fileIds) ? payload.fileIds : [];
  const filepaths = Array.isArray(payload.filepaths) ? payload.filepaths : [];
  const files = [
    ...fileIds.map((fileId) => ({
      fileId: String(fileId),
      label,
      source: "education-core",
    })),
    ...filepaths.map((filePath) => ({
      filePath: String(filePath),
      label,
      source: "education-core",
    })),
  ];
  return { ok: files.length > 0, files };
}

function localNotify(payload: any = {}) {
  return {
    ok: true,
    details: {
      sent: true,
      local: true,
      title: compact(payload.title, "Learning resource suggestion is ready"),
    },
  };
}

function withLocalDeliveryAdapters(ctx: any) {
  const adapters = {
    ...asRecord(ctx.orchestrationAdapters),
    ...asRecord(ctx.educationOrchestrationAdapters),
  };
  if (typeof adapters.stageFiles !== "function") {
    adapters.stageFiles = async (payload: any) => localStageFiles(payload);
  }
  if (typeof adapters.notify !== "function") {
    adapters.notify = async (payload: any) => localNotify(payload);
  }
  return {
    ...ctx,
    orchestrationAdapters: adapters,
    educationOrchestrationAdapters: adapters,
  };
}

function actionCtx(c: any, ctx: any, body: Record<string, any>) {
  const requestContext = asRecord(c.get?.("pluginRequestContext"));
  const agentId = compact(
    requestContext.agentId,
    compact(c.get?.("agentId"), compact(ctx.agentId, compact(body.agentId, ""))),
  ) || null;
  const sessionPath = compact(
    requestContext.sessionPath,
    compact(c.get?.("sessionPath"), compact(ctx.sessionPath, compact(body.sessionPath, ""))),
  ) || null;
  const baseCtx = withLocalDeliveryAdapters(ctx);
  return {
    ...baseCtx,
    ...requestContext,
    ...(agentId ? { agentId } : {}),
    ...(sessionPath ? { sessionPath } : {}),
  };
}

function studentIdFromBody(body: Record<string, any>) {
  return assertSafeStudentId(compact(body.studentId, "self"));
}

function realTopicFromBody(body: Record<string, any>) {
  return realSignalText(body.topic) || realSignalText(body.courseGoal) || realSignalText(body.goal);
}

function topicFromBody(body: Record<string, any>) {
  return compact(body.topic || body.courseGoal || body.goal, "当前学习主题");
}

function defaultEvidence(body: Record<string, any>) {
  if (Array.isArray(body.evidence) && body.evidence.length > 0) return body.evidence;
  const topic = realTopicFromBody(body);
  const learningSignal = realSignalText(body.learningSignal || body.conversationText || body.summary);
  return [{
    topic,
    score: 0,
    maxScore: 1,
    ...(learningSignal ? { note: learningSignal } : {}),
  }];
}

function defaultArtifacts(body: Record<string, any>, studentId: string) {
  if (Array.isArray(body.artifacts) && body.artifacts.length > 0) return body.artifacts;
  const title = realSignalText(body.resourceTitle || body.title);
  return [{
    kind: "lesson_doc",
    title,
    fileId: `education-${studentId}-${Date.now()}`,
  }];
}

function sidecarControls(body: Record<string, any>, fallbackTopic: string) {
  return {
    topic: realTopicFromBody(body),
    goal: realSignalText(body.courseGoal || body.goal) || realTopicFromBody(body) || fallbackTopic,
    thinkingIntensity: body.thinkingIntensity,
    resourceGateMode: body.resourceGateMode,
    memoryPolicy: body.memoryPolicy,
    suggestedTeacher: body.suggestedTeacher,
  };
}

function recordActionEvent(ctx: any, body: Record<string, any>, action: string, summary: string, reasons: string[]) {
  const studentId = studentIdFromBody(body);
  const controls = updateEducationSidecarState(ctx, studentId, {
    ...sidecarControls(body, action),
    pendingAction: action,
    triggerSource: `explicit_${action}`,
    triggerReasons: reasons,
  });
  return appendEducationSidecarEvent(ctx, studentId, buildThresholdEvent({
    type: action === "resource-pack" ? "resource_gate_suggested" : "observation_created",
    triggerSource: `explicit_${action}`,
    summary,
    reasons,
    resourceGateMode: controls.resourceGateMode,
    level: action === "resource-pack" || controls.resourceGateMode === "test_mode" ? "suggest" : "observe",
  }));
}

async function runProfile(c: any, ctx: any, body: Record<string, any>) {
  const studentId = studentIdFromBody(body);
  const result = await analyzeStudentProfile({
    studentId,
    conversationText: realSignalText(body.learningSignal || body.conversationText),
    summary: realSignalText(body.summary) || realSignalText(body.courseGoal || body.goal),
    assessmentResult: asRecord(body.assessmentResult),
    memoryPolicy: body.memoryPolicy,
    memoryConfirmed: body.memoryConfirmed === true,
  }, actionCtx(c, ctx, body));
  return { result, education: resultEducation(result) };
}

async function runPath(c: any, ctx: any, body: Record<string, any>, profile?: any) {
  const studentId = studentIdFromBody(body);
  const result = await planLearningPath({
    studentId,
    ...(profile ? { profile } : {}),
    courseGoal: realSignalText(body.courseGoal || body.goal) || realTopicFromBody(body),
    currentProgress: asRecord(body.currentProgress),
    subjects: Array.isArray(body.subjects) ? body.subjects : undefined,
  }, actionCtx(c, ctx, body));
  return { result, education: resultEducation(result) };
}

async function runAssessment(c: any, ctx: any, body: Record<string, any>, pathId?: string) {
  const studentId = studentIdFromBody(body);
  const result = await assessLearning({
    studentId,
    pathId: compact(body.pathId, pathId || ""),
    topic: realTopicFromBody(body),
    evidence: defaultEvidence(body),
  }, actionCtx(c, ctx, body));
  return { result, education: resultEducation(result) };
}

async function runResourcePack(c: any, ctx: any, body: Record<string, any>) {
  const studentId = studentIdFromBody(body);
  const topic = realTopicFromBody(body);
  const title = realSignalText(body.resourceTitle || body.title);
  const result = await orchestrateLearningPack({
    studentId,
    title,
    topic,
    courseGoal: realSignalText(body.courseGoal || body.goal),
    complexity: compact(body.complexity, "simple"),
    requestedArtifacts: Array.isArray(body.requestedArtifacts)
      ? body.requestedArtifacts
      : ["lesson_doc", "concept_map", "exercise_set", "reading_list", "coding_case"],
    artifacts: defaultArtifacts(body, studentId),
    bridgeTargets: Array.isArray(body.bridgeTargets) ? body.bridgeTargets : [],
  }, actionCtx(c, ctx, body));
  return { result, education: resultEducation(result) };
}

export default function registerEducationActionRoutes(app: any, ctx: any) {
  app.post("/actions/profile", async (c: any) => {
    const body = await readBody(c);
    const invalid = rejectInvalidAction(c, "profile", body);
    if (invalid) return invalid;
    recordActionEvent(ctx, body, "profile", "用户显式要求更新学习画像。", [
      "显式按钮触发，是 P0 可靠入口。",
      "画像更新只写 education-core 结构化画像投影，不默认改写底层助手设定。",
    ]);
    const { education } = await runProfile(c, ctx, body);
    return c.json({ ok: true, studentId: studentIdFromBody(body), result: education, sidecar: readEducationSidecarState(ctx, studentIdFromBody(body)) });
  });

  app.post("/actions/path", async (c: any) => {
    const body = await readBody(c);
    const invalid = rejectInvalidAction(c, "path", body);
    if (invalid) return invalid;
    recordActionEvent(ctx, body, "path", "用户显式要求生成学习路径。", [
      "显式按钮触发，是 P0 可靠入口。",
      "路径用于给用户自学下一步，不作为主对话人格改写。",
    ]);
    const { education } = await runPath(c, ctx, body);
    return c.json({ ok: true, studentId: studentIdFromBody(body), result: education, sidecar: readEducationSidecarState(ctx, studentIdFromBody(body)) });
  });

  app.post("/actions/assessment", async (c: any) => {
    const body = await readBody(c);
    const invalid = rejectInvalidAction(c, "assessment", body);
    if (invalid) return invalid;
    recordActionEvent(ctx, body, "assessment", "用户显式要求记录学习评估。", [
      "显式按钮触发，是 P0 可靠入口。",
      "评估结果用于画像和路径调整，不直接写入长期记忆。",
    ]);
    const { education } = await runAssessment(c, ctx, body);
    return c.json({ ok: true, studentId: studentIdFromBody(body), result: education, sidecar: readEducationSidecarState(ctx, studentIdFromBody(body)) });
  });

  app.post("/actions/resource-pack", async (c: any) => {
    const body = await readBody(c);
    const invalid = rejectInvalidAction(c, "resource-pack", body);
    if (invalid) return invalid;
    recordActionEvent(ctx, body, "resource-pack", "用户显式要求生成资源建议。", [
      "资源建议由显式按钮触发，不是自动推送。",
      "资源只是辅助教育的小机关，不是主产品中心。",
    ]);
    const { education } = await runResourcePack(c, ctx, body);
    return c.json({ ok: true, studentId: studentIdFromBody(body), result: education, sidecar: readEducationSidecarState(ctx, studentIdFromBody(body)) });
  });

  app.post("/actions/bootstrap", async (c: any) => {
    const body = await readBody(c);
    const invalid = rejectInvalidAction(c, "bootstrap", body);
    if (invalid) return invalid;
    recordActionEvent(ctx, body, "bootstrap", "用户显式要求一键更新教育工作台。", [
      "显式按钮触发，是 P0 可靠入口。",
      "同时更新画像、路径、评估和资源建议，但每一步仍保留教育侧车审计记录。",
    ]);
    const profile = await runProfile(c, ctx, body);
    const path = await runPath(c, ctx, body, profile.education.profile);
    const pathId = compact(path.education.path?.pathId);
    const assessment = await runAssessment(c, ctx, body, pathId);
    const resourcePack = await runResourcePack(c, ctx, body);

    return c.json({
      ok: true,
      studentId: studentIdFromBody(body),
      results: {
        profile: profile.education,
        path: path.education,
        assessment: assessment.education,
        resourcePack: resourcePack.education,
      },
      sidecar: readEducationSidecarState(ctx, studentIdFromBody(body)),
    });
  });
}
