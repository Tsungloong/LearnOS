import { assertSafeStudentId } from "../lib/education-ids.ts";
import { execute as analyzeStudentProfile } from "../tools/analyze-student-profile.ts";
import { execute as assessLearning } from "../tools/assess-learning.ts";
import { execute as orchestrateLearningPack } from "../tools/orchestrate-learning-pack.ts";
import { execute as planLearningPath } from "../tools/plan-learning-path.ts";

function asRecord(value: unknown): Record<string, any> {
  return value && typeof value === "object" && !Array.isArray(value) ? value as Record<string, any> : {};
}

function compact(value: unknown, fallback = "") {
  const text = String(value ?? "").replace(/\s+/g, " ").trim();
  return text || fallback;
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
  const agentId = compact(body.agentId, compact(c.get?.("agentId"), compact(ctx.agentId, ""))) || null;
  const sessionPath = compact(body.sessionPath, compact(ctx.sessionPath, "")) || null;
  const baseCtx = withLocalDeliveryAdapters(ctx);
  return {
    ...baseCtx,
    ...(agentId ? { agentId } : {}),
    ...(sessionPath ? { sessionPath } : {}),
  };
}

function studentIdFromBody(body: Record<string, any>) {
  return assertSafeStudentId(compact(body.studentId, "self"));
}

function topicFromBody(body: Record<string, any>) {
  return compact(body.topic || body.courseGoal || body.goal, "当前学习主题");
}

function defaultEvidence(body: Record<string, any>) {
  if (Array.isArray(body.evidence) && body.evidence.length > 0) return body.evidence;
  const topic = topicFromBody(body);
  const learningSignal = compact(body.learningSignal || body.conversationText || body.summary);
  return [{
    topic,
    score: 0,
    maxScore: 1,
    ...(learningSignal ? { note: learningSignal } : {}),
  }];
}

function defaultArtifacts(body: Record<string, any>, studentId: string) {
  if (Array.isArray(body.artifacts) && body.artifacts.length > 0) return body.artifacts;
  return [{
    kind: "lesson_doc",
    title: compact(body.resourceTitle || body.title, "学习资源建议"),
    fileId: `education-${studentId}-${Date.now()}`,
  }];
}

async function runProfile(c: any, ctx: any, body: Record<string, any>) {
  const studentId = studentIdFromBody(body);
  const result = await analyzeStudentProfile({
    studentId,
    conversationText: compact(body.learningSignal || body.conversationText),
    summary: compact(body.summary || body.courseGoal || body.goal),
    assessmentResult: asRecord(body.assessmentResult),
  }, actionCtx(c, ctx, body));
  return { result, education: resultEducation(result) };
}

async function runPath(c: any, ctx: any, body: Record<string, any>, profile?: any) {
  const studentId = studentIdFromBody(body);
  const result = await planLearningPath({
    studentId,
    ...(profile ? { profile } : {}),
    courseGoal: compact(body.courseGoal || body.goal, "继续当前学习进度"),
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
    topic: topicFromBody(body),
    evidence: defaultEvidence(body),
  }, actionCtx(c, ctx, body));
  return { result, education: resultEducation(result) };
}

async function runResourcePack(c: any, ctx: any, body: Record<string, any>) {
  const studentId = studentIdFromBody(body);
  const result = await orchestrateLearningPack({
    studentId,
    title: compact(body.resourceTitle || body.title, `${topicFromBody(body)}资源建议`),
    topic: topicFromBody(body),
    courseGoal: compact(body.courseGoal || body.goal),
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
    const { education } = await runProfile(c, ctx, body);
    return c.json({ ok: true, studentId: studentIdFromBody(body), result: education });
  });

  app.post("/actions/path", async (c: any) => {
    const body = await readBody(c);
    const { education } = await runPath(c, ctx, body);
    return c.json({ ok: true, studentId: studentIdFromBody(body), result: education });
  });

  app.post("/actions/assessment", async (c: any) => {
    const body = await readBody(c);
    const { education } = await runAssessment(c, ctx, body);
    return c.json({ ok: true, studentId: studentIdFromBody(body), result: education });
  });

  app.post("/actions/resource-pack", async (c: any) => {
    const body = await readBody(c);
    const { education } = await runResourcePack(c, ctx, body);
    return c.json({ ok: true, studentId: studentIdFromBody(body), result: education });
  });

  app.post("/actions/bootstrap", async (c: any) => {
    const body = await readBody(c);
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
    });
  });
}
