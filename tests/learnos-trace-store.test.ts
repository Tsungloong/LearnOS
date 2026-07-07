import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { describe, expect, it } from "vitest";
import {
  appendLearnOSTraceEntry,
  readLearnOSTraceEntries,
  type LearnOSTraceEntryDraft,
} from "../plugins/education-core/lib/learnos-trace-store.ts";

function tempDataDir() {
  return fs.mkdtempSync(path.join(os.tmpdir(), "learnos-trace-store-"));
}

function draft(index: number, overrides: Partial<LearnOSTraceEntryDraft> = {}): LearnOSTraceEntryDraft {
  return {
    route: "turn",
    primarySpecId: "turn_observation",
    involvedSpecIds: ["turn_observation"],
    inputSnapshot: {
      studentId: "self",
      message: `message ${index}`,
      resourceGateMode: "strict_review",
      repeatedConfusionCount: 0,
      recentOfferCount: 0,
      evidenceCount: 1,
      userConfirmedProfile: false,
    },
    decisionSnapshot: {
      observation: { text: `observation ${index}`, source: "rule", confidence: 0.5 },
      profileWrite: { allowed: true, status: "candidate", reason: "single_conversation_evidence_stays_candidate" },
      offer: { allowed: false, reasonCode: "insufficient_signal", summary: "keep observing", choices: [] },
      stateEvent: { type: "observation_created", studentId: "self", summary: "observe", reasons: [], level: "observe" },
    },
    reasonChain: ["offer.reasonCode=insufficient_signal"],
    handoff: [],
    sourceContext: null,
    ...overrides,
  };
}

describe("LearnOS trace store", () => {
  it("degrades to a no-op when ctx has no dataDir", () => {
    const result = appendLearnOSTraceEntry({}, "self", draft(1));

    expect(result).toEqual({ recorded: false, reason: "data_dir_unavailable" });
    expect(readLearnOSTraceEntries({}, "self")).toEqual({ total: 0, entries: [] });
  });

  it("persists traces per student with schema metadata and ascending reads", () => {
    const dataDir = tempDataDir();
    try {
      const first = appendLearnOSTraceEntry({ dataDir }, "self", draft(1));
      const second = appendLearnOSTraceEntry({ dataDir }, "self", draft(2, { primarySpecId: "resource_offer" }));

      expect(first.recorded).toBe(true);
      expect(second.recorded).toBe(true);

      const read = readLearnOSTraceEntries({ dataDir }, "self");
      expect(read.total).toBe(2);
      expect(read.entries.map((entry) => entry.primarySpecId)).toEqual(["turn_observation", "resource_offer"]);
      expect(read.entries[0]).toMatchObject({
        schemaVersion: 1,
        policyVersion: "learnos-control-v1",
        studentId: "self",
        route: "turn",
      });
      expect(read.entries[0].traceId).toMatch(/^ltr-/);
    } finally {
      fs.rmSync(dataDir, { recursive: true, force: true });
    }
  });

  it("caps stored entries at 500 FIFO and returns the newest limited window in ascending order", () => {
    const dataDir = tempDataDir();
    try {
      for (let index = 0; index < 505; index += 1) {
        appendLearnOSTraceEntry({ dataDir }, "self", draft(index, {
          inputSnapshot: {
            ...draft(index).inputSnapshot,
            message: `message ${index}`,
          },
        }));
      }

      const all = readLearnOSTraceEntries({ dataDir }, "self");
      const limited = readLearnOSTraceEntries({ dataDir }, "self", { limit: 3 });

      expect(all.total).toBe(500);
      expect(all.entries[0].inputSnapshot.message).toBe("message 5");
      expect(limited.total).toBe(500);
      expect(limited.entries.map((entry) => entry.inputSnapshot.message)).toEqual(["message 502", "message 503", "message 504"]);
    } finally {
      fs.rmSync(dataDir, { recursive: true, force: true });
    }
  });

  it("clamps message and excerpt fields to 2000 characters", () => {
    const dataDir = tempDataDir();
    try {
      appendLearnOSTraceEntry({ dataDir }, "self", draft(1, {
        inputSnapshot: {
          ...draft(1).inputSnapshot,
          message: "m".repeat(2100),
        },
        sourceContext: {
          injected: true,
          refs: [{ title: "Long source", excerpt: "e".repeat(2100) }],
        },
      }));

      const read = readLearnOSTraceEntries({ dataDir }, "self");
      expect(read.entries[0].inputSnapshot.message).toHaveLength(2000);
      expect(read.entries[0].sourceContext.refs[0].excerpt).toHaveLength(2000);
    } finally {
      fs.rmSync(dataDir, { recursive: true, force: true });
    }
  });

  it("rejects unsafe student ids before touching storage", () => {
    expect(() => appendLearnOSTraceEntry({ dataDir: tempDataDir() }, "../bad", draft(1))).toThrow("studentId must be a safe path segment");
  });
});
