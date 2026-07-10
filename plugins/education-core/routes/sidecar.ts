import {
  EDUCATION_ERROR_CODE,
  type EducationSidecarResponse,
} from "../../../shared/education-contract.ts";
import { assertSafeStudentId } from "../lib/education-ids.ts";
import {
  appendEducationSidecarEvent,
  buildThresholdEvent,
  type EducationSidecarStrategy,
  readEducationSidecarState,
  setEducationSidecarStrategy,
  updateEducationSidecarState,
} from "../lib/sidecar-store.ts";

function compact(value: unknown, fallback = "") {
  const text = String(value ?? "").replace(/\s+/g, " ").trim();
  return text || fallback;
}

const NON_SIGNALS = [
  "当前学习目标",
  "当前主题",
  "当前学习主题",
  "个人学习建议",
  "学习资源建议",
  "一次学习反思",
  "current learning goal",
  "current topic",
  "personal learning recommendation",
  "learning resource suggestion",
];

function realSignal(value: unknown) {
  const text = compact(value);
  if (!text) return "";
  const lower = text.toLowerCase();
  if (NON_SIGNALS.some((item) => lower === item.toLowerCase())) return "";
  if (/^(current|default|placeholder|todo)$/i.test(text)) return "";
  if (/^(?:\?|\uFFFD){2,}$/.test(text)) return "";
  return text;
}

function realEvidence(body: Record<string, any>) {
  const evidence = Array.isArray(body.evidence) ? body.evidence : [];
  return evidence
    .map((entry) => {
      if (typeof entry === "string") return realSignal(entry);
      if (!entry || typeof entry !== "object" || Array.isArray(entry)) return "";
      return [
        entry.note,
        entry.summary,
        entry.errorPattern,
        entry.answer,
        entry.attempt,
        entry.reflection,
        entry.topic,
      ].map(realSignal).filter(Boolean).join(" ");
    })
    .filter(Boolean)
    .join(" ");
}

function sidecarSuggestionError(body: Record<string, any>, currentState: any) {
  if (body.action !== "accept") return "";
  const signal = realSignal(body.learningSignal || body.conversationText || body.summary);
  const goal = realSignal(body.goal || body.courseGoal || currentState?.goal);
  const topic = realSignal(body.topic || currentState?.topic);
  const evidence = realEvidence(body);
  if (signal && (goal || topic || evidence)) return "";
  return "采纳教育建议需要真实学习信号，并且至少绑定目标、主题或证据；不能从默认卡片直接生成下一轮策略。";
}

function requireStudentId(c: any) {
  const studentId = c.req.query("studentId") || "self";
  try {
    return { studentId: assertSafeStudentId(studentId) };
  } catch {
    return { error: c.json({ error: EDUCATION_ERROR_CODE.INVALID_STUDENT_ID }, 400) };
  }
}

async function readBody(c: any) {
  try {
    const body = await c.req.json();
    return body && typeof body === "object" && !Array.isArray(body) ? body : {};
  } catch {
    return {};
  }
}

function addMinutesIso(minutes: number) {
  return new Date(Date.now() + minutes * 60 * 1000).toISOString();
}

function requestSessionPath(c: any, body: any) {
  try {
    const bound = compact(c.get?.("sessionPath"));
    if (bound) return bound;
  } catch {}
  try {
    const requestContext = c.get?.("pluginRequestContext");
    const bound = compact(requestContext?.sessionPath);
    if (bound) return bound;
  } catch {}
  return compact(body?.sessionPath);
}

function teacherRole(name: string) {
  const map: Record<string, string> = {
    "砚": "审题拆题",
    "衡": "评估纠错",
    "岚": "类比图解",
    "启": "微练习",
    "舟": "项目实操",
    "灯": "复盘日志",
    "隅": "对抗审查",
  };
  return map[name] || "学习辅导";
}

function buildStrategyText(state: any) {
  const teacher = compact(state.suggestedTeacher, "衡");
  const topic = compact(state.topic, "当前学习主题");
  const goal = compact(state.goal, topic);
  const role = teacherRole(teacher);
  const intensity = state.thinkingIntensity === "deep"
    ? "深入追问关键概念、边界和证据。"
    : state.thinkingIntensity === "light"
      ? "轻量处理，只给一个小步骤。"
      : "保持正常节奏，先解释再练习。";
  const resourceRule = state.resourceGateMode === "test_mode"
    ? "当前为测试模式，降低阈值但必须显式标注。"
    : state.resourceGateMode === "strict_review"
      ? "资源建议必须经过严格审查，只在确有薄弱点和明确学习意图时提出。"
      : state.resourceGateMode === "off"
        ? "本轮不主动提出资源建议。"
        : "资源只作为辅助信号，不作为主产品中心。";
  const memoryRule = state.memoryPolicy === "confirm_long_term"
    ? "长期记忆需要用户再次显式确认。"
    : state.memoryPolicy === "temporary_only"
      ? "只作为临时建议，不写入画像或长期记忆。"
      : "可更新教育画像投影，但不直接写底层助手长期记忆。";

  return [
    "教育侧车下一轮策略（一次性）：",
    `主题：${topic}`,
    `目标：${goal}`,
    `建议视角：${teacher}（${role}）`,
    `执行方式：先用一两句话复述我卡住的位置，再给一个可执行的小步骤；${intensity}`,
    `资源规则：${resourceRule}`,
    `记忆规则：${memoryRule}`,
    "边界：这是教育辅助策略，不改写底层助手设定；除非我明确要求，不要自动扩展成资源包或长期记忆。",
  ].join("\n");
}

function buildActiveStrategy(state: any, sourceEventId: string) {
  const createdAt = new Date().toISOString();
  return {
    id: `strategy-${Date.now()}-${Math.random().toString(36).slice(2, 8)}`,
    createdAt,
    expiresAt: addMinutesIso(30),
    status: "active" as const,
    sourceEventId,
    teacher: compact(state.suggestedTeacher, "衡"),
    topic: compact(state.topic, "当前学习主题"),
    goal: compact(state.goal, compact(state.topic, "当前学习主题")),
    text: buildStrategyText(state),
    audit: {
      triggerSource: compact(state.lastTriggerSource, "suggestion_accept"),
      reasons: Array.isArray(state.lastTriggerReasons) ? state.lastTriggerReasons : [],
      memoryPolicy: state.memoryPolicy,
      resourceGateMode: state.resourceGateMode,
    },
  };
}

async function registerNextTurnStrategy(ctx: any, body: any, strategy: any, sessionPath: string) {
  if (!sessionPath || !strategy?.text || !ctx.bus?.request) {
    return { registered: false, reason: "session_path_unavailable" };
  }
  try {
    return await ctx.bus.request("session:set-next-turn-context", {
      sessionPath,
      context: {
        beforeUser: {
          label: "education-sidecar",
          text: strategy.text,
        },
        metadata: {
          pluginId: ctx.pluginId || "education-core",
          kind: "education-sidecar-strategy",
          studentId: compact(body.studentId, "self"),
          strategyId: strategy.id,
        },
      },
      ownerPluginId: ctx.pluginId || "education-core",
      kind: "education-sidecar-strategy",
      ttlMs: 30 * 60 * 1000,
    });
  } catch (error: any) {
    ctx.log?.warn?.(`education next-turn strategy registration failed: ${error?.message || error}`);
    return { registered: false, reason: error?.message || "registration_failed" };
  }
}

export default function registerEducationSidecarRoutes(app: any, ctx: any) {
  app.get("/sidecar", (c: any) => {
    const parsed = requireStudentId(c);
    if (parsed.error) return parsed.error;
    const state = readEducationSidecarState(ctx, parsed.studentId);
    const response = {
      studentId: parsed.studentId,
      state,
      meta: {
        pluginId: ctx.pluginId,
        schemaVersion: 1,
      },
    } satisfies EducationSidecarResponse;
    return c.json(response);
  });

  app.post("/sidecar/state", async (c: any) => {
    const body = await readBody(c);
    const studentId = assertSafeStudentId(compact(body.studentId, "self"));
    const state = updateEducationSidecarState(ctx, studentId, {
      topic: body.topic,
      goal: body.goal,
      thinkingIntensity: body.thinkingIntensity,
      resourceGateMode: body.resourceGateMode,
      memoryPolicy: body.memoryPolicy,
      suggestedTeacher: body.suggestedTeacher,
      pendingAction: body.pendingAction,
      triggerSource: compact(body.triggerSource, "workbench_state"),
      triggerReasons: Array.isArray(body.triggerReasons) ? body.triggerReasons : ["用户调整了教育工作台控制项。"],
    });
    const eventState = appendEducationSidecarEvent(ctx, studentId, buildThresholdEvent({
      type: "threshold_checked",
      triggerSource: "workbench_state",
      summary: "教育工作台控制项已更新。",
      reasons: state.lastTriggerReasons.length ? state.lastTriggerReasons : ["用户显式调整了教育策略。"],
      resourceGateMode: state.resourceGateMode,
      level: state.resourceGateMode === "test_mode" ? "suggest" : "observe",
    }));
    const response = {
      ok: true,
      studentId,
      state: eventState,
      meta: { pluginId: ctx.pluginId, schemaVersion: 1 },
    } satisfies EducationSidecarResponse & { ok: true };
    return c.json(response);
  });

  app.post("/sidecar/suggestion", async (c: any) => {
    const body = await readBody(c);
    const studentId = assertSafeStudentId(compact(body.studentId, "self"));
    const accepted = body.action === "accept";
    const currentState = readEducationSidecarState(ctx, studentId);
    const invalidSuggestion = sidecarSuggestionError(body, currentState);
    if (invalidSuggestion) {
      return c.json({
        ok: false,
        error: {
          code: EDUCATION_ERROR_CODE.SUGGESTION_REQUIRES_REAL_SIGNAL,
          message: invalidSuggestion,
        },
      }, 400);
    }
    const state = updateEducationSidecarState(ctx, studentId, {
      topic: body.topic,
      goal: body.goal || body.courseGoal,
      thinkingIntensity: body.thinkingIntensity,
      resourceGateMode: body.resourceGateMode,
      memoryPolicy: body.memoryPolicy,
      suggestedTeacher: body.suggestedTeacher,
      acceptedSuggestion: accepted,
      pendingAction: accepted ? "ask_to_apply" : "",
      triggerSource: accepted ? "suggestion_accept" : "suggestion_dismiss",
      triggerReasons: accepted
        ? ["用户显式采纳建议，只允许产生一次性短策略。"]
        : ["用户暂不使用建议，同类建议应进入冷却或降权。"],
    });
    const eventState = appendEducationSidecarEvent(ctx, studentId, buildThresholdEvent({
      type: accepted ? "teacher_suggested" : "threshold_checked",
      triggerSource: accepted ? "suggestion_accept" : "suggestion_dismiss",
      summary: accepted
        ? "用户采纳了一次教育建议，已生成下一轮一次性学习策略。"
        : "用户暂不使用当前建议，教育侧车继续观察。",
      reasons: state.lastTriggerReasons,
      resourceGateMode: state.resourceGateMode,
      level: accepted ? "ask_to_apply" : "observe",
    }));
    const next = accepted
      ? setEducationSidecarStrategy(ctx, studentId, buildActiveStrategy(eventState, eventState.events[0]?.id || ""))
      : setEducationSidecarStrategy(ctx, studentId, null);
    const nextTurn = accepted
      ? await registerNextTurnStrategy(ctx, body, next.activeStrategy, requestSessionPath(c, body))
      : { registered: false, reason: "suggestion_dismissed" };
    const response = {
      ok: true,
      studentId,
      state: next,
      strategy: next.activeStrategy,
      nextTurn,
      meta: { pluginId: ctx.pluginId, schemaVersion: 1 },
    } satisfies EducationSidecarResponse & {
      ok: true;
      strategy: typeof next.activeStrategy;
      nextTurn: typeof nextTurn;
    };
    return c.json(response);
  });

  app.get("/sidecar/strategy", (c: any) => {
    const parsed = requireStudentId(c);
    if (parsed.error) return parsed.error;
    const state = readEducationSidecarState(ctx, parsed.studentId);
    const response = {
      ok: true,
      studentId: parsed.studentId,
      strategy: state.activeStrategy,
      state,
      meta: { pluginId: ctx.pluginId, schemaVersion: 1 },
    } satisfies EducationSidecarResponse & { ok: true; strategy: typeof state.activeStrategy };
    return c.json(response);
  });

  app.post("/sidecar/strategy", async (c: any) => {
    const body = await readBody(c);
    const studentId = assertSafeStudentId(compact(body.studentId, "self"));
    const action = compact(body.action, "consume");
    const state = readEducationSidecarState(ctx, studentId);
    const strategy = state.activeStrategy;
    if (!strategy) {
      const response = {
        ok: true,
        studentId,
        strategy: null,
        state,
        meta: { pluginId: ctx.pluginId, schemaVersion: 1 },
      } satisfies EducationSidecarResponse & { ok: true; strategy: null };
      return c.json(response);
    }
    const status: EducationSidecarStrategy["status"] = action === "dismiss"
      ? "dismissed"
      : action === "expire"
        ? "expired"
        : "consumed";
    const nextStrategy = { ...strategy, status };
    const nextState = setEducationSidecarStrategy(ctx, studentId, nextStrategy);
    const eventState = appendEducationSidecarEvent(ctx, studentId, buildThresholdEvent({
      type: status === "consumed" ? "strategy_consumed" : "threshold_checked",
      triggerSource: `strategy_${status}`,
      summary: status === "consumed"
        ? "一次性教育策略已被标记为用于下一轮对话。"
        : "一次性教育策略已退出当前待用状态。",
      reasons: [
        "策略只影响一次后续学习行动，不改写底层助手设定。",
        "事件流保留采纳、消费或撤销原因，便于审查。",
      ],
      resourceGateMode: nextState.resourceGateMode,
      level: status === "consumed" ? "apply_once" : "observe",
    }));
    const response = {
      ok: true,
      studentId,
      strategy: nextStrategy,
      state: eventState,
      meta: { pluginId: ctx.pluginId, schemaVersion: 1 },
    } satisfies EducationSidecarResponse & { ok: true; strategy: typeof nextStrategy };
    return c.json(response);
  });
}
