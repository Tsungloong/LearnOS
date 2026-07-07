import { runLearnOSTurn, type LearnOSTurnInput } from "./learnos-control/dynamic-loop.ts";
import { LEARNOS_TRACE_POLICY_VERSION, LEARNOS_TRACE_SCHEMA_VERSION, type LearnOSTracePrimarySpecId } from "./learnos-trace-store.ts";

const RESOURCE_GATE_MODES = new Set(["off", "manual", "strict_review", "test_mode"]);

const DRIFT_FIELDS = [
  "offer.allowed",
  "offer.reasonCode",
  "profileWrite.status",
  "stateEvent.type",
  "stateEvent.level",
  "primarySpecId",
];

function asRecord(value: unknown): Record<string, any> {
  return value && typeof value === "object" && !Array.isArray(value) ? value as Record<string, any> : {};
}

function compact(value: unknown, fallback = "") {
  const text = String(value ?? "").replace(/\s+/g, " ").trim();
  return text || fallback;
}

function isValidTurnInput(value: Record<string, any>) {
  return compact(value.studentId)
    && typeof value.message === "string"
    && RESOURCE_GATE_MODES.has(value.resourceGateMode)
    && Number.isFinite(Number(value.repeatedConfusionCount))
    && Number.isFinite(Number(value.recentOfferCount))
    && Number.isFinite(Number(value.evidenceCount))
    && typeof value.userConfirmedProfile === "boolean";
}

function toTurnInput(value: Record<string, any>): LearnOSTurnInput {
  return {
    studentId: compact(value.studentId, "self"),
    message: compact(value.message),
    topic: typeof value.topic === "string" ? value.topic : undefined,
    resourceGateMode: value.resourceGateMode,
    repeatedConfusionCount: Number(value.repeatedConfusionCount),
    recentOfferCount: Number(value.recentOfferCount),
    evidenceCount: Number(value.evidenceCount),
    userConfirmedProfile: value.userConfirmedProfile === true,
    explicitResourceRequest: value.explicitResourceRequest === true,
    practiceFailed: value.practiceFailed === true,
    pathRequiresResource: value.pathRequiresResource === true,
    sourceContext: value.sourceContext ?? null,
  };
}

function primarySpecIdFor(route: string, input: Record<string, any>, result: ReturnType<typeof runLearnOSTurn>): LearnOSTracePrimarySpecId {
  if (route === "resource_choice") {
    return compact(input.choiceId) === "continue_dialogue" ? "resource_offer" : "resource_generation";
  }
  return result.offer.allowed ? "resource_offer" : "turn_observation";
}

function decisionView(entry: Record<string, any>, replayedResult?: ReturnType<typeof runLearnOSTurn>) {
  if (replayedResult) {
    return {
      offer: {
        allowed: replayedResult.offer.allowed,
        reasonCode: replayedResult.offer.reasonCode,
      },
      profileWrite: {
        status: replayedResult.profileWrite.status,
      },
      stateEvent: {
        type: replayedResult.stateEvent.type,
        level: replayedResult.stateEvent.level,
      },
      primarySpecId: primarySpecIdFor(compact(entry.route), asRecord(entry.inputSnapshot), replayedResult),
    };
  }
  const decision = asRecord(entry.decisionSnapshot);
  return {
    offer: {
      allowed: asRecord(decision.offer).allowed,
      reasonCode: asRecord(decision.offer).reasonCode,
    },
    profileWrite: {
      status: asRecord(decision.profileWrite).status,
    },
    stateEvent: {
      type: asRecord(decision.stateEvent).type,
      level: asRecord(decision.stateEvent).level,
    },
    primarySpecId: entry.primarySpecId,
  };
}

function valueAt(view: Record<string, any>, field: string) {
  return field.split(".").reduce((current, key) => asRecord(current)[key], view);
}

function diffDecisions(recorded: Record<string, any>, replayed: Record<string, any>) {
  const fields = DRIFT_FIELDS
    .map((field) => ({
      field,
      recorded: valueAt(recorded, field),
      replayed: valueAt(replayed, field),
    }))
    .filter((diff) => diff.recorded !== diff.replayed);
  return {
    changed: fields.length > 0,
    fields,
  };
}

function skipRound(entry: Record<string, any>, reason: string) {
  return {
    traceId: compact(entry.traceId, "unknown"),
    route: compact(entry.route, "unknown"),
    skipped: true,
    reason,
  };
}

function replayable(entry: Record<string, any>) {
  if (entry.schemaVersion !== LEARNOS_TRACE_SCHEMA_VERSION || entry.policyVersion !== LEARNOS_TRACE_POLICY_VERSION) {
    return "unsupported_schema";
  }
  if (entry.route !== "turn" && entry.route !== "resource_choice") return "invalid_route";
  if (!isValidTurnInput(asRecord(entry.inputSnapshot))) return "invalid_input_snapshot";
  if (!Object.keys(asRecord(entry.decisionSnapshot)).length) return "invalid_decision_snapshot";
  return "";
}

export function replayLearnOSTraces(entriesInput: any[] = []) {
  const entries = Array.isArray(entriesInput) ? entriesInput : [];
  const gateDistribution: Record<string, number> = {};
  let drifted = 0;
  let replayedCount = 0;
  const rounds = entries.map((rawEntry) => {
    const entry = asRecord(rawEntry);
    const skipReason = replayable(entry);
    if (skipReason) return skipRound(entry, skipReason);

    const replayedResult = runLearnOSTurn(toTurnInput(asRecord(entry.inputSnapshot)));
    const recorded = decisionView(entry);
    const replayed = decisionView(entry, replayedResult);
    const diff = diffDecisions(recorded, replayed);
    if (diff.changed) drifted += 1;
    replayedCount += 1;
    const reasonCode = replayed.offer.reasonCode;
    gateDistribution[reasonCode] = (gateDistribution[reasonCode] || 0) + 1;
    return {
      traceId: compact(entry.traceId),
      route: compact(entry.route),
      diff,
      recorded,
      replayed,
    };
  });

  return {
    summary: {
      total: entries.length,
      drifted,
      driftRate: replayedCount > 0 ? drifted / replayedCount : 0,
      gateDistribution,
    },
    rounds,
  };
}
