import { describe, expect, it, vi } from "vitest";
import { SessionManager } from "../lib/pi-sdk/index.ts";
import { LEARNOS_MESSAGE_CITATIONS_RECORD_TYPE } from "../core/learnos-message-citations.ts";
import { replayLatestUserTurn } from "../core/session-turn-actions.ts";

function makeNavigableSession(manager) {
  return {
    sessionManager: manager,
    navigateTree: vi.fn(async (entryId) => {
      const entry = manager.getEntry(entryId);
      if (!entry) throw new Error(`Entry ${entryId} not found`);
      if (entry.parentId) manager.branch(entry.parentId);
      else manager.resetLeaf();
      return { cancelled: false };
    }),
  };
}

function appendCitationRecord(manager, assistantEntryId: string) {
  const sourceId = "source-grounded";
  const chunkId = "chunk-grounded";
  return manager.appendCustomEntry(LEARNOS_MESSAGE_CITATIONS_RECORD_TYPE, {
    schemaVersion: 1,
    assistantEntryId,
    refs: [{
      sourceId,
      chunkId,
      title: "Grounded source",
      kind: "markdown",
      excerpt: "Evidence for the grounded answer.",
      confidence: 0.95,
      anchor: {
        sourceId,
        chunkId,
        startOffset: 0,
        endOffset: 12,
        textHash: "hash-grounded",
      },
    }],
    timestamp: "2026-07-11T08:00:00.000Z",
  });
}

describe("replayLatestUserTurn", () => {
  it("branches before the latest user message and replays the original prompt", async () => {
    const manager = SessionManager.inMemory("/workspace");
    const priorUserId = manager.appendMessage({ role: "user", content: [{ type: "text", text: "old" }] } as any);
    const priorAssistantId = manager.appendMessage({ role: "assistant", content: [{ type: "text", text: "old answer" }] } as any);
    const latestUserId = manager.appendMessage({ role: "user", content: [{ type: "text", text: "try again" }] } as any);
    manager.appendMessage({ role: "assistant", content: [{ type: "text", text: "bad answer" }] } as any);
    const session = makeNavigableSession(manager);
    const submit = vi.fn(async () => ({ text: "new answer", toolMedia: [] }));
    const engine = {
      ensureSessionLoaded: vi.fn(async () => session),
      isSessionStreaming: vi.fn(() => false),
      emitEvent: vi.fn(),
    };

    await replayLatestUserTurn(engine, {
      sessionPath: "/tmp/main.jsonl",
      sourceEntryId: latestUserId,
      clientMessageId: "client-user",
      displayMessage: { text: "try again" },
    }, { submit });

    expect(session.navigateTree).not.toHaveBeenCalled();
    expect(manager.getBranch().map(entry => entry.id)).toEqual([priorUserId, priorAssistantId]);
    expect(engine.emitEvent).toHaveBeenCalledWith({
      type: "session_branch_reset",
      messageId: latestUserId,
      clientMessageId: "client-user",
    }, "/tmp/main.jsonl");
    expect(submit).toHaveBeenCalledWith(engine, expect.objectContaining({
      sessionPath: "/tmp/main.jsonl",
      text: "try again",
      displayMessage: expect.objectContaining({ text: "try again" }),
    }));
  });

  it("replaces only the visible text when editing and preserves attachment markers", async () => {
    const manager = SessionManager.inMemory("/workspace");
    const latestUserId = manager.appendMessage({
      role: "user",
      content: [{ type: "text", text: "[attached_image: /tmp/a.png]\nold text" }],
    } as any);
    manager.appendMessage({ role: "assistant", content: [{ type: "text", text: "bad answer" }] } as any);
    const session = makeNavigableSession(manager);
    const submit = vi.fn(async () => ({ text: "new answer", toolMedia: [] }));
    const readFile = vi.fn(async () => Buffer.from("png-by-filename"));
    const engine = {
      ensureSessionLoaded: vi.fn(async () => session),
      isSessionStreaming: vi.fn(() => false),
      emitEvent: vi.fn(),
    };

    await replayLatestUserTurn(engine, {
      sessionPath: "/tmp/main.jsonl",
      sourceEntryId: latestUserId,
      replacementText: "new text",
      displayMessage: { text: "new text" },
    }, { submit, readFile });

    expect(submit).toHaveBeenCalledWith(engine, expect.objectContaining({
      text: "[attached_image: /tmp/a.png]\nnew text",
      images: [{ type: "image", data: Buffer.from("png-by-filename").toString("base64"), mimeType: "image/png" }],
      imageAttachmentPaths: ["/tmp/a.png"],
      displayMessage: expect.objectContaining({ text: "new text" }),
    }));
  });

  it("branches before the latest user when editing a leaf user message", async () => {
    const manager = SessionManager.inMemory("/workspace");
    const priorUserId = manager.appendMessage({ role: "user", content: [{ type: "text", text: "context" }] } as any);
    const priorAssistantId = manager.appendMessage({ role: "assistant", content: [{ type: "text", text: "context answer" }] } as any);
    const latestUserId = manager.appendMessage({ role: "user", content: [{ type: "text", text: "old leaf text" }] } as any);
    const session = makeNavigableSession(manager);
    session.navigateTree = vi.fn(async (entryId) => {
      if (entryId === manager.getLeafId?.()) return { cancelled: false };
      const entry = manager.getEntry(entryId);
      if (!entry) throw new Error(`Entry ${entryId} not found`);
      if (entry.parentId) manager.branch(entry.parentId);
      else manager.resetLeaf();
      return { cancelled: false };
    });
    const submit = vi.fn(async () => ({ text: "new answer", toolMedia: [] }));
    const engine = {
      ensureSessionLoaded: vi.fn(async () => session),
      isSessionStreaming: vi.fn(() => false),
      emitEvent: vi.fn(),
    };

    await replayLatestUserTurn(engine, {
      sessionPath: "/tmp/main.jsonl",
      sourceEntryId: latestUserId,
      replacementText: "new leaf text",
      displayMessage: { text: "new leaf text" },
    }, { submit });

    expect(manager.getBranch().map(entry => entry.id)).toEqual([priorUserId, priorAssistantId]);
    expect(submit).toHaveBeenCalledWith(engine, expect.objectContaining({
      text: "new leaf text",
      displayMessage: expect.objectContaining({ text: "new leaf text" }),
    }));
  });

  it("rehydrates pruned attached image markers when replaying a turn", async () => {
    const manager = SessionManager.inMemory("/workspace");
    const latestUserId = manager.appendMessage({
      role: "user",
      content: [{ type: "text", text: "[attached_image: /tmp/a.png]\nold text" }],
    } as any);
    manager.appendMessage({ role: "assistant", content: [{ type: "text", text: "bad answer" }] } as any);
    const session = makeNavigableSession(manager);
    const submit = vi.fn(async () => ({ text: "new answer", toolMedia: [] }));
    const readFile = vi.fn(async () => Buffer.from("png-by-filename"));
    const engine = {
      ensureSessionLoaded: vi.fn(async () => session),
      isSessionStreaming: vi.fn(() => false),
      emitEvent: vi.fn(),
    };

    await replayLatestUserTurn(engine, {
      sessionPath: "/tmp/main.jsonl",
      sourceEntryId: latestUserId,
      displayMessage: { text: "old text" },
    }, { submit, readFile });

    expect(readFile).toHaveBeenCalledWith("/tmp/a.png");
    expect(submit).toHaveBeenCalledWith(engine, expect.objectContaining({
      images: [{ type: "image", data: Buffer.from("png-by-filename").toString("base64"), mimeType: "image/png" }],
      imageAttachmentPaths: ["/tmp/a.png"],
    }));
  });

  it("keeps existing inline image payloads on replay without rereading the path", async () => {
    const manager = SessionManager.inMemory("/workspace");
    const latestUserId = manager.appendMessage({
      role: "user",
      content: [
        { type: "text", text: "[attached_image: /tmp/a.png]\nold text" },
        { type: "image", data: "BASE64_A", mimeType: "image/png" },
      ],
    } as any);
    manager.appendMessage({ role: "assistant", content: [{ type: "text", text: "bad answer" }] } as any);
    const session = makeNavigableSession(manager);
    const submit = vi.fn(async () => ({ text: "new answer", toolMedia: [] }));
    const readFile = vi.fn();
    const engine = {
      ensureSessionLoaded: vi.fn(async () => session),
      isSessionStreaming: vi.fn(() => false),
      emitEvent: vi.fn(),
    };

    await replayLatestUserTurn(engine, {
      sessionPath: "/tmp/main.jsonl",
      sourceEntryId: latestUserId,
      displayMessage: { text: "old text" },
    }, { submit, readFile });

    expect(readFile).not.toHaveBeenCalled();
    expect(submit).toHaveBeenCalledWith(engine, expect.objectContaining({
      images: [{ type: "image", data: "BASE64_A", mimeType: "image/png" }],
      imageAttachmentPaths: ["/tmp/a.png"],
    }));
  });

  it("rejects a stale source entry instead of replaying the wrong turn", async () => {
    const manager = SessionManager.inMemory("/workspace");
    const staleUserId = manager.appendMessage({ role: "user", content: [{ type: "text", text: "first" }] } as any);
    manager.appendMessage({ role: "assistant", content: [{ type: "text", text: "first answer" }] } as any);
    manager.appendMessage({ role: "user", content: [{ type: "text", text: "latest" }] } as any);
    const session = makeNavigableSession(manager);
    const submit = vi.fn();
    const engine = {
      ensureSessionLoaded: vi.fn(async () => session),
      isSessionStreaming: vi.fn(() => false),
      emitEvent: vi.fn(),
    };

    await expect(replayLatestUserTurn(engine, {
      sessionPath: "/tmp/main.jsonl",
      sourceEntryId: staleUserId,
    }, { submit })).rejects.toThrow("latest user message");

    expect(submit).not.toHaveBeenCalled();
  });

  it("blocks replay of a grounded latest assistant before mutating the branch or submitting", async () => {
    const manager = SessionManager.inMemory("/workspace");
    const latestUserId = manager.appendMessage({
      role: "user",
      content: [{ type: "text", text: "ground this" }],
    } as any);
    const latestAssistantId = manager.appendMessage({
      role: "assistant",
      content: [{ type: "text", text: "grounded answer" }],
    } as any);
    appendCitationRecord(manager, latestAssistantId);
    const branchBeforeReplay = manager.getBranch().map(entry => entry.id);
    const leafBeforeReplay = manager.getLeafId();
    const branchSpy = vi.spyOn(manager, "branch");
    const resetLeafSpy = vi.spyOn(manager, "resetLeaf");
    const submit = vi.fn();
    const engine = {
      ensureSessionLoaded: vi.fn(async () => makeNavigableSession(manager)),
      isSessionStreaming: vi.fn(() => false),
      emitEvent: vi.fn(),
    };

    await expect(replayLatestUserTurn(engine, {
      sessionPath: "/tmp/grounded.jsonl",
      sourceEntryId: latestUserId,
    }, { submit })).rejects.toThrow("grounded_turn_replay_requires_preparation");

    expect(branchSpy).not.toHaveBeenCalled();
    expect(resetLeafSpy).not.toHaveBeenCalled();
    expect(manager.getLeafId()).toBe(leafBeforeReplay);
    expect(manager.getBranch().map(entry => entry.id)).toEqual(branchBeforeReplay);
    expect(engine.emitEvent).not.toHaveBeenCalled();
    expect(submit).not.toHaveBeenCalled();
  });

  it("does not let a citation for an older assistant block the latest ordinary turn", async () => {
    const manager = SessionManager.inMemory("/workspace");
    manager.appendMessage({ role: "user", content: [{ type: "text", text: "first" }] } as any);
    const olderAssistantId = manager.appendMessage({
      role: "assistant",
      content: [{ type: "text", text: "grounded first answer" }],
    } as any);
    appendCitationRecord(manager, olderAssistantId);
    const latestUserId = manager.appendMessage({
      role: "user",
      content: [{ type: "text", text: "ordinary latest" }],
    } as any);
    manager.appendMessage({
      role: "assistant",
      content: [{ type: "text", text: "ordinary answer" }],
    } as any);
    const submit = vi.fn(async () => ({ text: "replacement", toolMedia: [] }));
    const engine = {
      ensureSessionLoaded: vi.fn(async () => makeNavigableSession(manager)),
      isSessionStreaming: vi.fn(() => false),
      emitEvent: vi.fn(),
    };

    await replayLatestUserTurn(engine, {
      sessionPath: "/tmp/ordinary-latest.jsonl",
      sourceEntryId: latestUserId,
    }, { submit });

    expect(submit).toHaveBeenCalledWith(engine, expect.objectContaining({
      text: "ordinary latest",
    }));
  });

  it("blocks when the latest assistant's exact citation entry is detached from the active branch", async () => {
    const manager = SessionManager.inMemory("/workspace");
    const latestUserId = manager.appendMessage({
      role: "user",
      content: [{ type: "text", text: "ground this" }],
    } as any);
    const latestAssistantId = manager.appendMessage({
      role: "assistant",
      content: [{ type: "text", text: "grounded answer" }],
    } as any);
    const citationEntryId = appendCitationRecord(manager, latestAssistantId);
    manager.branch(latestAssistantId);
    expect(manager.getBranch().map(entry => entry.id)).not.toContain(citationEntryId);
    expect(manager.getEntries().map(entry => entry.id)).toContain(citationEntryId);
    const branchBeforeReplay = manager.getBranch().map(entry => entry.id);
    const submit = vi.fn();
    const engine = {
      ensureSessionLoaded: vi.fn(async () => makeNavigableSession(manager)),
      isSessionStreaming: vi.fn(() => false),
      emitEvent: vi.fn(),
    };

    await expect(replayLatestUserTurn(engine, {
      sessionPath: "/tmp/detached-grounded.jsonl",
      sourceEntryId: latestUserId,
    }, { submit })).rejects.toThrow("grounded_turn_replay_requires_preparation");

    expect(manager.getBranch().map(entry => entry.id)).toEqual(branchBeforeReplay);
    expect(engine.emitEvent).not.toHaveBeenCalled();
    expect(submit).not.toHaveBeenCalled();
  });
});
