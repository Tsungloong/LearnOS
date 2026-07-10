import { getEducationDataAccess } from "./education-data-access.ts";
import { buildQualityCollection } from "./education-record-quality.ts";
import { readEducationSidecarState } from "./sidecar-store.ts";

// Phase 1 stays file-backed through the default access adapter. When a unified
// database/content layer lands, replace the data-access implementation instead
// of rewriting routes or plugin page code.

export function readProfileView(ctx: any, studentId: string) {
  return getEducationDataAccess(ctx).readProfile(studentId);
}

export function listPathViews(ctx: any, studentId: string) {
  return buildQualityCollection(getEducationDataAccess(ctx).listPathViews(studentId), "path");
}

export function listAssessmentViews(ctx: any, studentId: string) {
  return buildQualityCollection(getEducationDataAccess(ctx).listAssessmentViews(studentId), "assessment");
}

export function listResourcePackViews(ctx: any, studentId: string) {
  return buildQualityCollection(getEducationDataAccess(ctx).listResourcePackViews(studentId), "resource_pack");
}

function compact(value: unknown, fallback = "") {
  const text = String(value ?? "").replace(/\s+/g, " ").trim();
  return text || fallback;
}

function currentOf(wrapper: any) {
  return wrapper && typeof wrapper === "object" ? wrapper.current : null;
}

function latestCurrent(items: any[]) {
  const first = Array.isArray(items) ? items[0] : null;
  return currentOf(first);
}

function dimensionsFromProfile(profileWrapper: any) {
  const current = currentOf(profileWrapper);
  return Array.isArray(current?.dimensions) ? current.dimensions : [];
}

function dimensionByKey(dimensions: any[], keys: string[]) {
  const wanted = new Set(keys);
  return dimensions.find((dimension) => dimension && wanted.has(dimension.key)) || null;
}

function dimensionText(dimensions: any[], keys: string[], fallback = "") {
  const dimension = dimensionByKey(dimensions, keys);
  const values = Array.isArray(dimension?.values) ? dimension.values : [];
  const evidence = Array.isArray(dimension?.evidence) ? dimension.evidence : [];
  return compact(values[0] || evidence[0], fallback);
}

function evidenceFor(dimensions: any[], keys: string[], fallback: string[] = []) {
  const dimension = dimensionByKey(dimensions, keys);
  const values = Array.isArray(dimension?.values) ? dimension.values : [];
  const evidence = Array.isArray(dimension?.evidence) ? dimension.evidence : [];
  return [...values, ...evidence].map((item) => compact(item)).filter(Boolean).slice(0, 3).concat(fallback).slice(0, 3);
}

function firstPendingStep(path: any) {
  const steps = Array.isArray(path?.steps) ? path.steps : [];
  return steps.find((step) => step && step.status !== "completed") || steps[0] || null;
}

function masteryScore(assessment: any) {
  const updates = Array.isArray(assessment?.masteryUpdates) ? assessment.masteryUpdates : [];
  const scores = updates
    .map((item) => typeof item?.mastery === "number" ? item.mastery : null)
    .filter((value) => value !== null) as number[];
  if (scores.length === 0) return null;
  return scores.reduce((sum, value) => sum + value, 0) / scores.length;
}

function clampLevel(value: number) {
  return Math.max(8, Math.min(96, Math.round(value)));
}

function abilityStatus(level: number, evidenceCount: number) {
  if (evidenceCount === 0 || level < 34) return "observing";
  if (level < 68) return "emerging";
  return "stable";
}

function ability(key: string, label: string, level: number, evidence: string[], hint: string) {
  const cleanedEvidence = evidence.map((item) => compact(item)).filter(Boolean).slice(0, 3);
  const clamped = clampLevel(level);
  return {
    key,
    label,
    level: clamped,
    status: abilityStatus(clamped, cleanedEvidence.length),
    evidence: cleanedEvidence,
    hint,
  };
}

function latestEventSummary(sidecar: any) {
  const event = Array.isArray(sidecar?.events) ? sidecar.events[0] : null;
  return compact(event?.summary || sidecar?.lastTriggerReasons?.[0], "仍在观察，没有触发强介入。");
}

function activeStrategyText(sidecar: any) {
  const strategy = sidecar?.activeStrategy;
  if (!strategy) return "没有待用的一次性对话策略。";
  if (strategy.status === "active") return "已有一次性策略等待下一轮对话使用。";
  if (strategy.status === "consumed") return "最近一次策略已经被消费，保留在事件流中审查。";
  return `最近一次策略状态：${strategy.status}`;
}

function resourceGateText(mode: string) {
  if (mode === "test_mode") return "测试模式已开启：阈值降低，但必须显式标注。";
  if (mode === "strict_review") return "严格审查：只有明确学习意图和薄弱证据同时出现时才建议资源。";
  if (mode === "off") return "资源机关关闭：只保留学习观察和反思。";
  return "手动模式：资源只作为小信号，由用户决定是否采纳。";
}

function memoryPolicyText(policy: string) {
  if (policy === "temporary_only") return "只保留临时建议，不写入画像或长期记忆。";
  if (policy === "confirm_long_term") return "长期记忆必须显式确认，教育工作台只给候选事实。";
  return "写入教育画像投影，但不直接改写底层助手长期记忆。";
}

function thinkingIntensityText(intensity: string) {
  if (intensity === "light") return "轻量";
  if (intensity === "deep") return "深入";
  return "正常";
}

function pathStatusText(status: string) {
  if (status === "completed") return "已完成";
  if (status === "failed") return "失败";
  return "已规划";
}

function buildBubble(params: {
  topic: string;
  weakness: string;
  nextStep: string;
  resourceGateMode: string;
}) {
  const topic = compact(params.topic, "当前学习主题");
  const weakness = compact(params.weakness, "还没有稳定薄弱点证据");
  const nextStep = compact(params.nextStep, "先补一条可验证的学习证据");
  const gate = params.resourceGateMode === "test_mode"
    ? "现在是测试模式，建议更容易出现，但界面会把它标出来。"
    : params.resourceGateMode === "strict_review"
      ? "资源建议会保持高阈值，不会因为几句话就打断对话。"
      : "资源只会作为旁路信号，采纳后才影响下一轮。";
  return `从第三者视角看，你现在的主线是「${topic}」。真正需要保护的是不要急着堆资源，而是先确认「${weakness}」是不是持续出现。下一步更适合做成一个小动作：${nextStep}。${gate}`;
}

export function readReflectionView(ctx: any, studentId: string) {
  const dataAccess = getEducationDataAccess(ctx);
  const profile = dataAccess.readProfile(studentId);
  const paths = listPathViews(ctx, studentId);
  const assessments = listAssessmentViews(ctx, studentId);
  const resourcePacks = listResourcePackViews(ctx, studentId);
  const sidecar = readEducationSidecarState(ctx, studentId);

  const dimensions = dimensionsFromProfile(profile);
  const latestPath = latestCurrent(paths);
  const latestAssessment = latestCurrent(assessments);
  const latestPack = latestCurrent(resourcePacks);
  const pendingStep = firstPendingStep(latestPath);
  const mastery = masteryScore(latestAssessment);
  const profileConfidence = typeof profile?.current?.confidence === "number" ? profile.current.confidence : 0.24;
  const completedSteps = Array.isArray(latestPath?.steps)
    ? latestPath.steps.filter((step: any) => step?.status === "completed").length
    : 0;
  const totalSteps = Array.isArray(latestPath?.steps) ? latestPath.steps.length : 0;
  const pathProgress = totalSteps > 0 ? completedSteps / totalSteps : 0;
  const eventCount = Array.isArray(sidecar.events) ? sidecar.events.length : 0;

  const topic = compact(
    sidecar.topic
    || latestPath?.courseGoal
    || latestAssessment?.topic
    || latestPack?.title
    || dimensionText(dimensions, ["subjects", "goals"]),
    "当前学习主题",
  );
  const weakness = compact(
    dimensionText(dimensions, ["weaknesses", "error_patterns"])
    || (Array.isArray(latestAssessment?.errorPatterns) ? latestAssessment.errorPatterns[0] : ""),
    "薄弱点仍在观察",
  );
  const nextStep = compact(
    pendingStep?.title || pendingStep?.topic || latestPack?.title,
    "补充一次练习、错题或自我解释证据",
  );

  const abilities = [
    ability(
      "understanding",
      "概念理解",
      28 + profileConfidence * 48 + (mastery ?? 0) * 18,
      evidenceFor(dimensions, ["knowledge_base", "mastery"]),
      "看你能否稳定复述概念、边界和前置知识。",
    ),
    ability(
      "application",
      "实践迁移",
      24 + pathProgress * 42 + (latestPack?.status === "ready" ? 12 : 0),
      [
        compact(pendingStep?.title || pendingStep?.topic),
        compact(latestPack?.title),
      ],
      "看知识是否能进入项目、练习或真实任务。",
    ),
    ability(
      "debugging",
      "纠错能力",
      22 + (Array.isArray(latestAssessment?.errorPatterns) && latestAssessment.errorPatterns.length > 0 ? 32 : 0) + eventCount * 2,
      [
        ...(Array.isArray(latestAssessment?.errorPatterns) ? latestAssessment.errorPatterns : []),
        ...evidenceFor(dimensions, ["error_patterns", "weaknesses"]),
      ],
      "看错误是否被记录、归因，并转成下一次练习。",
    ),
    ability(
      "expression",
      "表达复盘",
      20 + (dimensionText(dimensions, ["cognitive_style", "preferences"]) ? 26 : 0) + Math.min(eventCount * 3, 18),
      evidenceFor(dimensions, ["cognitive_style", "preferences"]),
      "看你是否能说清楚自己如何理解、如何卡住。",
    ),
    ability(
      "pace",
      "学习节奏",
      sidecar.thinkingIntensity === "deep" ? 62 : sidecar.thinkingIntensity === "light" ? 44 : 54,
      [
        `思考强度：${thinkingIntensityText(sidecar.thinkingIntensity)}`,
        latestPath?.status ? `路径状态：${pathStatusText(latestPath.status)}` : "",
      ],
      "看当前问题适合轻量推进、正常解释还是深入审查。",
    ),
    ability(
      "stability",
      "长期稳定性",
      18 + Math.min(dimensions.length * 5, 36) + Math.min(eventCount * 3, 24),
      [
        `画像维度：${dimensions.length}`,
        `事件记录：${eventCount}`,
      ],
      "看画像、评估和事件是否已经形成可追踪轨迹。",
    ),
  ];

  return {
    studentId,
    bubble: {
      stance: "third_person",
      tone: "warm_rational",
      text: buildBubble({
        topic,
        weakness,
        nextStep,
        resourceGateMode: sidecar.resourceGateMode,
      }),
    },
    abilities,
    reasonChain: [
      { label: "当前主题", value: topic },
      { label: "薄弱信号", value: weakness },
      { label: "下一步", value: nextStep },
      { label: "资源机关", value: resourceGateText(sidecar.resourceGateMode) },
      { label: "对话介入", value: activeStrategyText(sidecar) },
      { label: "最近证据", value: latestEventSummary(sidecar) },
    ],
    boundary: {
      memoryPolicy: sidecar.memoryPolicy,
      memoryText: memoryPolicyText(sidecar.memoryPolicy),
      resourceGateMode: sidecar.resourceGateMode,
      resourceText: resourceGateText(sidecar.resourceGateMode),
      nextTurnAffects: sidecar.activeStrategy?.status === "active" ? "accepted_once" : "none",
      text: "学习反思镜只读取教育画像、路径、评估、资源机关和事件流；它不直接改写底层助手设定，也不自动写入长期记忆。",
    },
    meta: {
      pluginId: ctx.pluginId,
      schemaVersion: 1,
      sourceCounts: {
        profileDimensions: dimensions.length,
        paths: paths.length,
        assessments: assessments.length,
        resourcePacks: resourcePacks.length,
        events: eventCount,
      },
    },
  };
}
