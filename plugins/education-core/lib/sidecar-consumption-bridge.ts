import { assertSafeStudentId } from "./education-ids.ts";
import {
  appendEducationSidecarEvent,
  buildThresholdEvent,
  readEducationSidecarState,
  setEducationSidecarStrategy,
} from "./sidecar-store.ts";

const SESSION_NEXT_TURN_CONTEXT_CONSUMED = "session.next_turn_context.consumed";

function textOrNull(value: unknown) {
  return typeof value === "string" && value.trim() ? value.trim() : null;
}

function eventMetadata(event: any) {
  return event?.metadata && typeof event.metadata === "object" && !Array.isArray(event.metadata)
    ? event.metadata
    : {};
}

export function handleEducationSidecarConsumptionEvent(ctx: any, event: any) {
  if (event?.type !== SESSION_NEXT_TURN_CONTEXT_CONSUMED) return null;
  const metadata = eventMetadata(event);
  const pluginId = ctx.pluginId || "education-core";
  if (event.ownerPluginId !== pluginId && metadata.pluginId !== pluginId) return null;
  if (event.kind !== "education-sidecar-strategy" && metadata.kind !== "education-sidecar-strategy") return null;

  const studentId = assertSafeStudentId(textOrNull(metadata.studentId) || "self");
  const strategyId = textOrNull(metadata.strategyId);
  const state = readEducationSidecarState(ctx, studentId);
  const strategy = state.activeStrategy;
  if (!strategy || strategy.status !== "active") return state;
  if (strategyId && strategy.id !== strategyId) return state;

  const nextState = setEducationSidecarStrategy(ctx, studentId, {
    ...strategy,
    status: "consumed",
  });
  return appendEducationSidecarEvent(ctx, studentId, buildThresholdEvent({
    type: "strategy_consumed",
    triggerSource: "next_turn_context_consumed",
    summary: "下一轮对话已经消费了一次性教育侧车策略，工作台状态已同步为已使用。",
    reasons: [
      "核心会话系统确认 next-turn context 已被当前轮次读取。",
      "策略保持一次性，只更新教育工作台审计状态，不改写 HanaAgent 人格或长期记忆。",
    ],
    resourceGateMode: nextState.resourceGateMode,
    level: "apply_once",
  }));
}

export function createEducationSidecarConsumptionBridge(ctx: any) {
  if (!ctx.bus?.subscribe) {
    ctx.log?.warn?.("education sidecar consumption bridge skipped: bus subscribe unavailable");
    return () => {};
  }
  return ctx.bus.subscribe((event) => {
    try {
      handleEducationSidecarConsumptionEvent(ctx, event);
    } catch (err: any) {
      ctx.log?.error?.(`education sidecar consumption bridge failed: ${err?.message || err}`);
    }
  }, { types: [SESSION_NEXT_TURN_CONTEXT_CONSUMED] });
}
