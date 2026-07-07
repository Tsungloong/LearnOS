import { describe, expect, it } from "vitest";
import { runLearnOSTurn, type LearnOSTurnInput } from "../plugins/education-core/lib/learnos-control/dynamic-loop.ts";
import { replayLearnOSTraces } from "../plugins/education-core/lib/learnos-replay.ts";
import type { LearnOSTraceEntry } from "../plugins/education-core/lib/learnos-trace-store.ts";

function input(overrides: Partial<LearnOSTurnInput> = {}): LearnOSTurnInput {
  return {
    studentId: "self",
    message: "I am learning QKV attention.",
    topic: "Transformer QKV",
    resourceGateMode: "strict_review",
    repeatedConfusionCount: 0,
    recentOfferCount: 0,
    evidenceCount: 1,
    userConfirmedProfile: false,
    ...overrides,
  };
}

function trace(traceId: string, turnInput: LearnOSTurnInput): LearnOSTraceEntry {
  const result = runLearnOSTurn(turnInput);
  const primarySpecId = result.offer.allowed ? "resource_offer" : "turn_observation";
  return {
    schemaVersion: 1,
    policyVersion: "learnos-control-v1",
    traceId,
    studentId: turnInput.studentId,
    createdAt: `2026-07-07T00:00:0${traceId.slice(-1)}.000Z`,
    route: "turn",
    primarySpecId,
    involvedSpecIds: ["turn_observation", "profile_candidate", primarySpecId],
    inputSnapshot: turnInput,
    decisionSnapshot: {
      observation: result.observation,
      profileWrite: result.profileWrite,
      offer: result.offer,
      stateEvent: result.stateEvent,
    },
    reasonChain: [`offer.reasonCode=${result.offer.reasonCode}`],
    handoff: [],
    sourceContext: null,
  };
}

describe("LearnOS replay", () => {
  it("replays three unchanged traces with zero drift", () => {
    const entries = [
      trace("ltr-1", input()),
      trace("ltr-2", input({ repeatedConfusionCount: 2, evidenceCount: 2 })),
      trace("ltr-3", input({ explicitResourceRequest: true, evidenceCount: 2 })),
    ];

    const replay = replayLearnOSTraces(entries);

    expect(replay.summary).toMatchObject({
      total: 3,
      drifted: 0,
      driftRate: 0,
      gateDistribution: {
        insufficient_signal: 1,
        repeated_confusion: 1,
        explicit_request: 1,
      },
    });
    expect(replay.rounds).toHaveLength(3);
    expect(replay.rounds.every((round: any) => round.diff.changed === false)).toBe(true);
  });

  it("reports drift when recorded decisions are changed", () => {
    const entry = trace("ltr-1", input());
    entry.decisionSnapshot.offer.allowed = true;

    const replay = replayLearnOSTraces([entry]);

    expect(replay.summary.drifted).toBe(1);
    expect(replay.summary.driftRate).toBe(1);
    expect((replay.rounds[0] as any).diff).toMatchObject({
      changed: true,
      fields: [
        {
          field: "offer.allowed",
          recorded: true,
          replayed: false,
        },
      ],
    });
  });

  it("skips old or incomplete entries without failing the whole replay", () => {
    const replay = replayLearnOSTraces([
      {
        schemaVersion: 0,
        traceId: "old-entry",
        route: "turn",
      },
    ]);

    expect(replay.summary).toMatchObject({
      total: 1,
      drifted: 0,
      driftRate: 0,
      gateDistribution: {},
    });
    expect(replay.rounds).toEqual([
      expect.objectContaining({
        traceId: "old-entry",
        route: "turn",
        skipped: true,
      }),
    ]);
  });
});
