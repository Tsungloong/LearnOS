import fs from "fs";
import os from "os";
import path from "path";
import { Hono } from "hono";
import { afterEach, describe, expect, it, vi } from "vitest";

import {
  LEARNOS_MESSAGE_CITATION_LIMITS,
  LEARNOS_MESSAGE_CITATIONS_RECORD_TYPE,
  buildLearnOSMessageCitationsByAssistantEntryId,
  captureLearnOSMessageCitationTurn,
  commitLearnOSMessageCitationTurn,
  normalizeLearnOSSourceRefs,
  parseLearnOSMessageCitationsRecord,
} from "../core/learnos-message-citations.ts";
import {
  LEARNOS_MESSAGE_CITATION_LIMITS as SHARED_LEARNOS_MESSAGE_CITATION_LIMITS,
  normalizeLearnOSSourceRefs as normalizeSharedLearnOSSourceRefs,
} from "../shared/learnos-message-citations.ts";
import {
  submitDesktopSessionInterjection,
  submitDesktopSessionMessage,
} from "../core/desktop-session-submit.ts";
import { loadSessionHistoryMessages } from "../core/message-utils.ts";
import { SessionManager } from "../lib/pi-sdk/index.ts";
import { createSessionsRoute } from "../server/routes/sessions.ts";

const tempDirs: string[] = [];

afterEach(() => {
  vi.restoreAllMocks();
  for (const tempDir of tempDirs.splice(0)) {
    fs.rmSync(tempDir, { recursive: true, force: true });
  }
});

function makeRef(overrides: Record<string, any> = {}) {
  const sourceId = overrides.sourceId ?? "source-attention";
  const chunkId = overrides.chunkId ?? "chunk-attention-0";
  return {
    sourceId,
    chunkId,
    title: "Attention Notes",
    kind: "markdown",
    excerpt: "QKV attention connects tokens.",
    confidence: 0.9,
    locator: "# Attention",
    anchor: {
      sourceId,
      chunkId,
      startOffset: 0,
      endOffset: 32,
      heading: "Attention",
      textHash: "hash-attention",
    },
    ...overrides,
  };
}

function makeRecord(assistantEntryId: string, refs = [makeRef()]) {
  return {
    schemaVersion: 1,
    assistantEntryId,
    refs,
    timestamp: "2026-07-11T08:00:00.000Z",
  };
}

function makeSessionManager(entries: any[], leafId: string | null) {
  return {
    getLeafId: vi.fn(() => leafId),
    getBranch: vi.fn(() => [...entries]),
    appendCustomEntry: vi.fn(() => "citation-entry"),
  };
}

function makeSubmitSession(sessionManager: any) {
  return {
    sessionManager,
    subscribe: vi.fn(() => () => {}),
  };
}

describe("LearnOS citation normalization", () => {
  it("re-exports the browser-safe shared normalization API from core", () => {
    expect(LEARNOS_MESSAGE_CITATION_LIMITS).toBe(SHARED_LEARNOS_MESSAGE_CITATION_LIMITS);
    expect(normalizeLearnOSSourceRefs).toBe(normalizeSharedLearnOSSourceRefs);
  });

  it("bounds untrusted refs, removes duplicates, and drops structurally invalid refs", () => {
    const longExcerpt = "x".repeat(LEARNOS_MESSAGE_CITATION_LIMITS.excerpt + 100);
    const first = makeRef({
      title: "  Attention Notes  ",
      excerpt: longExcerpt,
      confidence: 4,
      extra: { shouldNotSurvive: true },
    });
    const invalidAnchor = makeRef({
      sourceId: "source-bad",
      anchor: {
        sourceId: "different-source",
        chunkId: "chunk-attention-0",
        startOffset: 0,
        endOffset: 1,
        textHash: "hash",
      },
    });
    const manyRefs = Array.from({ length: 30 }, (_, index) => makeRef({
      sourceId: `source-${index}`,
      chunkId: `chunk-${index}`,
      anchor: {
        sourceId: `source-${index}`,
        chunkId: `chunk-${index}`,
        startOffset: index,
        endOffset: index + 1,
        textHash: `hash-${index}`,
      },
    }));

    const normalized = normalizeLearnOSSourceRefs([
      first,
      { ...first },
      invalidAnchor,
      ...manyRefs,
    ]);

    expect(normalized).toHaveLength(LEARNOS_MESSAGE_CITATION_LIMITS.refs);
    expect(normalized[0]).toEqual(expect.objectContaining({
      sourceId: "source-attention",
      chunkId: "chunk-attention-0",
      title: "Attention Notes",
      confidence: 1,
    }));
    expect(normalized[0].excerpt).toHaveLength(LEARNOS_MESSAGE_CITATION_LIMITS.excerpt);
    expect(normalized[0]).not.toHaveProperty("extra");
    expect(normalized.some((ref) => ref.sourceId === "source-bad")).toBe(false);
  });

  it("silently rejects old or corrupt records and indexes only exact assistant ids", () => {
    expect(parseLearnOSMessageCitationsRecord({ ...makeRecord("assistant-a"), schemaVersion: 0 })).toBeNull();
    expect(parseLearnOSMessageCitationsRecord({ ...makeRecord("assistant-a"), timestamp: "not-a-date" })).toBeNull();
    expect(parseLearnOSMessageCitationsRecord({ ...makeRecord("assistant-a"), refs: [{ nope: true }] })).toBeNull();

    const refsA = [makeRef({ sourceId: "source-a", chunkId: "chunk-a", anchor: {
      sourceId: "source-a",
      chunkId: "chunk-a",
      startOffset: 0,
      endOffset: 1,
      textHash: "hash-a",
    } })];
    const index = buildLearnOSMessageCitationsByAssistantEntryId([
      { role: "assistant", id: "assistant-a" },
      { role: "assistant", id: "assistant-b" },
      {
        role: "custom",
        customType: LEARNOS_MESSAGE_CITATIONS_RECORD_TYPE,
        data: makeRecord("assistant-a", refsA),
      },
      {
        role: "custom",
        customType: LEARNOS_MESSAGE_CITATIONS_RECORD_TYPE,
        data: { ...makeRecord("assistant-b"), schemaVersion: 99 },
      },
    ]);

    expect(index.get("assistant-a")?.[0]).toMatchObject({ sourceId: "source-a", chunkId: "chunk-a" });
    expect(index.has("assistant-b")).toBe(false);
  });
});

describe("LearnOS citation submission commit", () => {
  it("commits every assistant in the original user segment across a tool loop", () => {
    const entries = [
      { type: "message", id: "assistant-before", message: { role: "assistant" } },
    ];
    const sessionManager = makeSessionManager(entries, "assistant-before");
    const capture = captureLearnOSMessageCitationTurn(
      { sessionManager },
      [makeRef()],
    );
    entries.push(
      { type: "message", id: "user-new", message: { role: "user" } },
      { type: "message", id: "assistant-tool-call", message: { role: "assistant" } },
      { type: "message", id: "tool-result", message: { role: "toolResult" } },
      { type: "message", id: "assistant-final", message: { role: "assistant" } },
    );

    const result = commitLearnOSMessageCitationTurn(capture, {
      now: () => new Date("2026-07-11T08:30:00.000Z"),
    });

    expect(result).toMatchObject({
      status: "committed",
      assistantEntryId: "assistant-final",
      assistantEntryIds: ["assistant-tool-call", "assistant-final"],
    });
    expect(sessionManager.appendCustomEntry).toHaveBeenCalledTimes(2);
    expect(sessionManager.appendCustomEntry.mock.calls).toEqual([
      [
        LEARNOS_MESSAGE_CITATIONS_RECORD_TYPE,
        expect.objectContaining({
          schemaVersion: 1,
          assistantEntryId: "assistant-tool-call",
          timestamp: "2026-07-11T08:30:00.000Z",
          refs: [expect.objectContaining({ sourceId: "source-attention" })],
        }),
      ],
      [
        LEARNOS_MESSAGE_CITATIONS_RECORD_TYPE,
        expect.objectContaining({
          schemaVersion: 1,
          assistantEntryId: "assistant-final",
          timestamp: "2026-07-11T08:30:00.000Z",
          refs: [expect.objectContaining({ sourceId: "source-attention" })],
        }),
      ],
    ]);

    expect(commitLearnOSMessageCitationTurn(capture)).toEqual({
      status: "skipped",
      reason: "already_committed",
    });
  });

  it("stops the citation segment at a second user/interjection boundary", () => {
    const entries = [
      { type: "message", id: "assistant-before", message: { role: "assistant" } },
    ];
    const sessionManager = makeSessionManager(entries, "assistant-before");
    const capture = captureLearnOSMessageCitationTurn({ sessionManager }, [makeRef()]);
    entries.push(
      { type: "message", id: "user-original", message: { role: "user" } },
      { type: "message", id: "assistant-original", message: { role: "assistant" } },
      { type: "message", id: "user-interject", message: { role: "user" } },
      { type: "message", id: "assistant-after-interject", message: { role: "assistant" } },
    );

    const result = commitLearnOSMessageCitationTurn(capture);

    expect(result).toMatchObject({
      status: "committed",
      assistantEntryIds: ["assistant-original"],
    });
    expect(sessionManager.appendCustomEntry).toHaveBeenCalledTimes(1);
    expect(sessionManager.appendCustomEntry).toHaveBeenCalledWith(
      LEARNOS_MESSAGE_CITATIONS_RECORD_TYPE,
      expect.objectContaining({ assistantEntryId: "assistant-original" }),
    );
  });

  it("wires normalized refs into the live event and commits only after prompt success", async () => {
    const entries = [
      { type: "message", id: "assistant-before", message: { role: "assistant" } },
    ];
    const sessionManager = makeSessionManager(entries, "assistant-before");
    const session = makeSubmitSession(sessionManager);
    const emitEvent = vi.fn();
    const engine = {
      ensureSessionLoaded: vi.fn(async () => session),
      promptSession: vi.fn(async () => {
        entries.push(
          { type: "message", id: "user-new", message: { role: "user" } },
          { type: "message", id: "assistant-new", message: { role: "assistant" } },
        );
      }),
      emitEvent,
    };

    await submitDesktopSessionMessage(engine, {
      sessionPath: "/tmp/citation-success.jsonl",
      text: "Explain attention",
      displayMessage: {
        text: "Explain attention",
        learnOSSourceRefs: [makeRef({ confidence: 2 })],
      },
    });

    expect(emitEvent).toHaveBeenCalledWith(
      expect.objectContaining({
        type: "session_user_message",
        message: expect.objectContaining({
          learnOSSourceRefs: [expect.objectContaining({
            sourceId: "source-attention",
            confidence: 1,
          })],
        }),
      }),
      "/tmp/citation-success.jsonl",
    );
    expect(sessionManager.appendCustomEntry).toHaveBeenCalledWith(
      LEARNOS_MESSAGE_CITATIONS_RECORD_TYPE,
      expect.objectContaining({ assistantEntryId: "assistant-new" }),
    );
  });

  it("commits an exact record when promptSession fails after a partial assistant persists", async () => {
    const entries = [
      { type: "message", id: "assistant-before", message: { role: "assistant" } },
    ];
    const sessionManager = makeSessionManager(entries, "assistant-before");
    const session = makeSubmitSession(sessionManager);
    const engine = {
      ensureSessionLoaded: vi.fn(async () => session),
      promptSession: vi.fn(async () => {
        entries.push(
          { type: "message", id: "user-partial", message: { role: "user" } },
          { type: "message", id: "assistant-partial", message: { role: "assistant" } },
        );
        throw new Error("prompt aborted");
      }),
      emitEvent: vi.fn(),
    };

    await expect(submitDesktopSessionMessage(engine, {
      sessionPath: "/tmp/citation-failure.jsonl",
      text: "Explain attention",
      displayMessage: {
        text: "Explain attention",
        learnOSSourceRefs: [makeRef()],
      },
    })).rejects.toThrow("prompt aborted");

    expect(sessionManager.appendCustomEntry).toHaveBeenCalledTimes(1);
    expect(sessionManager.appendCustomEntry).toHaveBeenCalledWith(
      LEARNOS_MESSAGE_CITATIONS_RECORD_TYPE,
      expect.objectContaining({ assistantEntryId: "assistant-partial" }),
    );
  });

  it("writes no record when promptSession fails before an assistant persists", async () => {
    const entries = [
      { type: "message", id: "assistant-before", message: { role: "assistant" } },
    ];
    const sessionManager = makeSessionManager(entries, "assistant-before");
    const session = makeSubmitSession(sessionManager);
    const engine = {
      ensureSessionLoaded: vi.fn(async () => session),
      promptSession: vi.fn(async () => {
        entries.push({ type: "message", id: "user-partial", message: { role: "user" } });
        throw new Error("prompt failed before assistant");
      }),
      emitEvent: vi.fn(),
    };

    await expect(submitDesktopSessionMessage(engine, {
      sessionPath: "/tmp/citation-failure-before-assistant.jsonl",
      text: "Explain attention",
      displayMessage: {
        text: "Explain attention",
        learnOSSourceRefs: [makeRef()],
      },
    })).rejects.toThrow("prompt failed before assistant");

    expect(sessionManager.appendCustomEntry).not.toHaveBeenCalled();
  });

  it("does not mask the original prompt error when citation persistence also fails", async () => {
    const entries = [
      { type: "message", id: "assistant-before", message: { role: "assistant" } },
    ];
    const sessionManager = makeSessionManager(entries, "assistant-before");
    sessionManager.appendCustomEntry.mockImplementation(() => {
      throw new Error("citation disk failure");
    });
    const engine = {
      ensureSessionLoaded: vi.fn(async () => makeSubmitSession(sessionManager)),
      promptSession: vi.fn(async () => {
        entries.push(
          { type: "message", id: "user-partial", message: { role: "user" } },
          { type: "message", id: "assistant-partial", message: { role: "assistant" } },
        );
        throw new Error("original prompt failure");
      }),
      emitEvent: vi.fn(),
    };
    vi.spyOn(console, "warn").mockImplementation(() => {});

    await expect(submitDesktopSessionMessage(engine, {
      sessionPath: "/tmp/citation-double-failure.jsonl",
      text: "Explain attention",
      displayMessage: {
        text: "Explain attention",
        learnOSSourceRefs: [makeRef()],
      },
    })).rejects.toThrow("original prompt failure");

    expect(sessionManager.appendCustomEntry).toHaveBeenCalledWith(
      LEARNOS_MESSAGE_CITATIONS_RECORD_TYPE,
      expect.objectContaining({ assistantEntryId: "assistant-partial" }),
    );
  });

  it("does not let an interjection inherit or persist supplied turn refs", async () => {
    const entries = [
      { type: "message", id: "assistant-streaming", message: { role: "assistant" } },
    ];
    const sessionManager = makeSessionManager(entries, "assistant-streaming");
    const emitEvent = vi.fn();
    const engine = {
      ensureSessionLoaded: vi.fn(async () => makeSubmitSession(sessionManager)),
      isSessionStreaming: vi.fn(() => true),
      steerSession: vi.fn(() => true),
      emitEvent,
    };

    await submitDesktopSessionInterjection(engine, {
      sessionPath: "/tmp/citation-interjection.jsonl",
      text: "One more detail",
      displayMessage: {
        text: "One more detail",
        learnOSSourceRefs: [makeRef()],
      },
    });

    expect(emitEvent).toHaveBeenCalledWith(
      expect.objectContaining({
        type: "session_user_message",
        message: expect.objectContaining({ learnOSSourceRefs: [] }),
      }),
      "/tmp/citation-interjection.jsonl",
    );
    expect(sessionManager.appendCustomEntry).not.toHaveBeenCalled();
  });
});

describe("LearnOS citation history projection", () => {
  it("recovers an assistant-child citation after branching directly from that assistant", async () => {
    const tempDir = fs.mkdtempSync(path.join(os.tmpdir(), "learnos-citation-branch-"));
    tempDirs.push(tempDir);
    const manager = SessionManager.create(tempDir, path.join(tempDir, "sessions"));
    const assistantId = manager.appendMessage({
      role: "assistant",
      content: [{ type: "text", text: "Original answer" }],
    } as any);
    const citationEntryId = manager.appendCustomEntry(
      LEARNOS_MESSAGE_CITATIONS_RECORD_TYPE,
      makeRecord(assistantId),
    );
    manager.branch(assistantId);
    manager.appendMessage({
      role: "user",
      content: [{ type: "text", text: "Branch here" }],
    } as any);

    const messages = await loadSessionHistoryMessages({}, manager.getSessionFile());
    const recoveredCitation = messages.find((message) => (
      message.role === "custom"
      && message.customType === LEARNOS_MESSAGE_CITATIONS_RECORD_TYPE
    ));

    expect(recoveredCitation).toMatchObject({
      id: citationEntryId,
      data: expect.objectContaining({ assistantEntryId: assistantId }),
      display: false,
    });
    expect(buildLearnOSMessageCitationsByAssistantEntryId(messages).get(assistantId)?.[0]).toMatchObject({
      sourceId: "source-attention",
    });
  });

  it("projects refs by exact assistant entry id on both sides of history pagination", async () => {
    const tempDir = fs.mkdtempSync(path.join(os.tmpdir(), "learnos-citation-route-"));
    tempDirs.push(tempDir);
    const agentsDir = path.join(tempDir, "agents");
    const manager = SessionManager.create(tempDir, path.join(agentsDir, "hana", "sessions"));
    manager.appendMessage({ role: "user", content: [{ type: "text", text: "First question" }] } as any);
    const firstAssistantId = manager.appendMessage({
      role: "assistant",
      content: [{ type: "text", text: "First answer" }],
    } as any);
    manager.appendCustomEntry(
      LEARNOS_MESSAGE_CITATIONS_RECORD_TYPE,
      makeRecord(firstAssistantId, [makeRef({
        sourceId: "source-first",
        chunkId: "chunk-first",
        anchor: {
          sourceId: "source-first",
          chunkId: "chunk-first",
          startOffset: 0,
          endOffset: 1,
          textHash: "hash-first",
        },
      })]),
    );
    manager.appendMessage({ role: "user", content: [{ type: "text", text: "Second question" }] } as any);
    const secondAssistantId = manager.appendMessage({
      role: "assistant",
      content: [{ type: "text", text: "Second answer" }],
    } as any);
    manager.appendCustomEntry(
      LEARNOS_MESSAGE_CITATIONS_RECORD_TYPE,
      makeRecord(secondAssistantId, [makeRef({
        sourceId: "source-second",
        chunkId: "chunk-second",
        anchor: {
          sourceId: "source-second",
          chunkId: "chunk-second",
          startOffset: 1,
          endOffset: 2,
          textHash: "hash-second",
        },
      })]),
    );

    const app = new Hono();
    app.route("/api", createSessionsRoute({
      agentsDir,
      currentSessionPath: manager.getSessionFile(),
      deferredResults: null,
      subagentRuns: null,
    }));

    const newestResponse = await app.request(
      `/api/sessions/messages?path=${encodeURIComponent(manager.getSessionFile())}&limit=2`,
    );
    const newest = await newestResponse.json();
    expect(newestResponse.status).toBe(200);
    expect(newest.messages).toEqual([
      expect.objectContaining({ role: "user", content: "Second question" }),
      expect.objectContaining({
        role: "assistant",
        entryId: secondAssistantId,
        content: "Second answer",
        learnOSSourceRefs: [expect.objectContaining({ sourceId: "source-second" })],
      }),
    ]);

    const olderResponse = await app.request(
      `/api/sessions/messages?path=${encodeURIComponent(manager.getSessionFile())}&before=2&limit=2`,
    );
    const older = await olderResponse.json();
    expect(olderResponse.status).toBe(200);
    expect(older.messages).toEqual([
      expect.objectContaining({ role: "user", content: "First question" }),
      expect.objectContaining({
        role: "assistant",
        entryId: firstAssistantId,
        content: "First answer",
        learnOSSourceRefs: [expect.objectContaining({ sourceId: "source-first" })],
      }),
    ]);
    expect(older.messages[1].learnOSSourceRefs).not.toEqual(newest.messages[1].learnOSSourceRefs);
  });
});
