import { describe, expect, it, vi } from "vitest";
import { EventBus } from "../hub/event-bus.ts";
import {
  EDUCATION_ASSESSMENT_DONE,
  EDUCATION_PROFILE_UPDATED,
  EDUCATION_RESOURCE_PACK_READY,
} from "../plugins/education-core/lib/event-topics.ts";
import { createEducationAutomationBridge } from "../plugins/education-core/lib/education-automation.ts";
import { execute as orchestrateLearningPack } from "../plugins/education-core/tools/orchestrate-learning-pack.ts";

function deferred<T = unknown>() {
  let resolve!: (value: T) => void;
  const promise = new Promise<T>((done) => {
    resolve = done;
  });
  return { promise, resolve };
}

function makeCtx(bus = new EventBus()) {
  return {
    pluginId: "education-core",
    dataDir: "/tmp/education-core",
    bus,
    log: {
      info: vi.fn(),
      warn: vi.fn(),
      error: vi.fn(),
    },
  };
}

describe("education-core event-driven automation bridge", () => {
  it("turns assessment events into a private background Agent session run", async () => {
    const bus = new EventBus();
    const ctx = makeCtx(bus);
    const createdSessions: any[] = [];
    const sentMessages: any[] = [];
    const sent = deferred<void>();
    bus.handle("session:create", async (payload) => {
      createdSessions.push(payload);
      return { ok: true, sessionPath: "/agents/hana/sessions/education-auto.jsonl", agentId: payload.agentId || "hana" };
    });
    bus.handle("session:send", async (payload) => {
      sentMessages.push(payload);
      sent.resolve();
      return { accepted: true, sessionPath: payload.sessionPath };
    });

    const dispose = createEducationAutomationBridge(ctx as any);
    try {
      bus.emit({
        type: EDUCATION_ASSESSMENT_DONE,
        studentId: "stu-001",
        agentId: "hana",
        sessionPath: "/agents/hana/sessions/source.jsonl",
        assessment: {
          assessmentId: "assessment-1",
          topic: "recursion",
          masteryUpdates: [{ topic: "recursion", mastery: 0.42 }],
          errorPatterns: ["missing base case"],
        },
      }, "/agents/hana/sessions/source.jsonl");
      await sent.promise;

      expect(createdSessions).toEqual([expect.objectContaining({
        agentId: "hana",
        ownerPluginId: "education-core",
        kind: "education-automation",
        visibility: "plugin_private",
        permissionMode: "operate",
      })]);
      expect(createdSessions[0]).not.toHaveProperty("cwd");
      expect(sentMessages).toEqual([expect.objectContaining({
        sessionPath: "/agents/hana/sessions/education-auto.jsonl",
        text: expect.stringContaining("stu-001"),
        context: expect.objectContaining({
          metadata: expect.objectContaining({
            sourceEventType: EDUCATION_ASSESSMENT_DONE,
            sourceSessionPath: "/agents/hana/sessions/source.jsonl",
          }),
        }),
      })]);
      expect(sentMessages[0].text).toContain("recursion");
      expect(sentMessages[0].text).toContain("missing base case");
    } finally {
      dispose();
    }
  });

  it("turns profile events into explicit todo push requests", async () => {
    const bus = new EventBus();
    const ctx = makeCtx(bus);
    const todoPushes: any[] = [];
    const pushed = deferred<void>();
    bus.handle("education:todo-push", async (payload) => {
      todoPushes.push(payload);
      pushed.resolve();
      return { ok: true };
    });

    const dispose = createEducationAutomationBridge(ctx as any);
    try {
      bus.emit({
        type: EDUCATION_PROFILE_UPDATED,
        studentId: "stu-002",
        sessionPath: "/agents/hana/sessions/profile.jsonl",
        profile: {
          dimensions: [
            { key: "weaknesses", values: ["base cases", "Big-O"] },
          ],
        },
        pinCandidates: ["stu-002 needs spaced review"],
      }, "/agents/hana/sessions/profile.jsonl");
      await pushed.promise;

      expect(todoPushes).toEqual([expect.objectContaining({
        sourceEventType: EDUCATION_PROFILE_UPDATED,
        studentId: "stu-002",
        sessionPath: "/agents/hana/sessions/profile.jsonl",
        todos: expect.arrayContaining([
          expect.objectContaining({
            content: expect.stringContaining("base cases"),
            status: "pending",
          }),
        ]),
      })]);
    } finally {
      dispose();
    }
  });

  it("turns resource suggestion events into explicit notification requests", async () => {
    const bus = new EventBus();
    const ctx = makeCtx(bus);
    const notifications: any[] = [];
    const notified = deferred<void>();
    bus.handle("education:notify", async (payload) => {
      notifications.push(payload);
      notified.resolve();
      return { ok: true };
    });

    const dispose = createEducationAutomationBridge(ctx as any);
    try {
      bus.emit({
        type: EDUCATION_RESOURCE_PACK_READY,
        studentId: "stu-003",
        sessionPath: "/agents/hana/sessions/pack.jsonl",
        resourcePack: {
          packId: "pack-1",
          title: "Recursion practice suggestion",
          files: [{ path: "/packs/recursion.pdf" }],
        },
      }, "/agents/hana/sessions/pack.jsonl");
      await notified.promise;

      expect(notifications).toEqual([expect.objectContaining({
        sourceEventType: EDUCATION_RESOURCE_PACK_READY,
        studentId: "stu-003",
        sessionPath: "/agents/hana/sessions/pack.jsonl",
        title: expect.stringContaining("Recursion practice suggestion"),
        body: expect.stringContaining("stu-003"),
        resourcePack: expect.objectContaining({ packId: "pack-1" }),
      })]);
    } finally {
      dispose();
    }
  });

  it("does not duplicate notifications already sent by the resource suggestion tool", async () => {
    const bus = new EventBus();
    const ctx = makeCtx(bus);
    const notifications: any[] = [];
    bus.handle("education:notify", async (payload) => {
      notifications.push(payload);
      return { ok: true };
    });

    const dispose = createEducationAutomationBridge(ctx as any);
    try {
      bus.emit({
        type: EDUCATION_RESOURCE_PACK_READY,
        studentId: "stu-003",
        notificationHandled: true,
        resourcePack: {
          title: "Recursion practice suggestion",
        },
      }, "/agents/hana/sessions/pack.jsonl");
      await new Promise((resolve) => setTimeout(resolve, 0));

      expect(notifications).toEqual([]);
    } finally {
      dispose();
    }
  });

  it("falls back to a valid notify tool prompt when direct notify handlers are unavailable", async () => {
    const bus = new EventBus();
    const ctx = makeCtx(bus);
    const sentMessages: any[] = [];
    const sent = deferred<void>();
    bus.handle("session:create", async () => ({
      ok: true,
      sessionPath: "/agents/hana/sessions/notify-fallback.jsonl",
      agentId: "hana",
    }));
    bus.handle("session:send", async (payload) => {
      sentMessages.push(payload);
      sent.resolve();
      return { accepted: true, sessionPath: payload.sessionPath };
    });

    const dispose = createEducationAutomationBridge(ctx as any);
    try {
      bus.emit({
        type: EDUCATION_RESOURCE_PACK_READY,
        studentId: "stu-notify",
        resourcePack: {
          packId: "pack-notify",
          title: "Valid notify suggestion",
        },
      }, "/agents/hana/sessions/pack.jsonl");
      await sent.promise;

      expect(sentMessages).toEqual([expect.objectContaining({
        text: expect.stringContaining("notify"),
      })]);
      expect(sentMessages[0].text).toContain('"audience": "owner"');
      expect(sentMessages[0].text).toContain('"contextPolicy": "record_when_delivered"');
      expect(sentMessages[0].text).not.toContain('"audience": "teacher"');
      expect(sentMessages[0].text).not.toContain('"contextPolicy": "append"');
    } finally {
      dispose();
    }
  });

  it("falls back to a background Agent session when direct todo handlers are unavailable", async () => {
    const bus = new EventBus();
    const ctx = makeCtx(bus);
    const createdSessions: any[] = [];
    const sentMessages: any[] = [];
    const sent = deferred<void>();
    bus.handle("session:create", async (payload) => {
      createdSessions.push(payload);
      return { ok: true, sessionPath: "/agents/hana/sessions/todo-fallback.jsonl", agentId: "hana" };
    });
    bus.handle("session:send", async (payload) => {
      sentMessages.push(payload);
      sent.resolve();
      return { accepted: true, sessionPath: payload.sessionPath };
    });

    const dispose = createEducationAutomationBridge(ctx as any);
    try {
      bus.emit({
        type: EDUCATION_PROFILE_UPDATED,
        studentId: "stu-004",
        agentId: "hana",
        profile: {
          dimensions: [
            { key: "weaknesses", values: ["recursion base case"] },
          ],
        },
      }, "/agents/hana/sessions/profile.jsonl");
      await sent.promise;

      expect(createdSessions).toEqual([expect.objectContaining({
        ownerPluginId: "education-core",
        visibility: "plugin_private",
        permissionMode: "operate",
      })]);
      expect(createdSessions[0]).not.toHaveProperty("cwd");
      expect(sentMessages).toEqual([expect.objectContaining({
        sessionPath: "/agents/hana/sessions/todo-fallback.jsonl",
        text: expect.stringContaining("todo_write"),
      })]);
      expect(sentMessages[0].text).toContain("stu-004");
      expect(sentMessages[0].text).toContain("recursion base case");
    } finally {
      dispose();
    }
  });

  it("emits resource suggestion ready events from the resource suggestion tool", async () => {
    const bus = new EventBus();
    const events: any[] = [];
    bus.subscribe((event, sessionPath) => events.push({ event, sessionPath }), {
      types: [EDUCATION_RESOURCE_PACK_READY],
    });

    const result = await orchestrateLearningPack({
      studentId: "stu-005",
      title: "Graph traversal suggestion",
    }, {
      bus,
      agentId: "hana",
      sessionPath: "/agents/hana/sessions/pack-tool.jsonl",
    } as any);

    expect((result.details as any).education.resourcePack).toMatchObject({
      studentId: "stu-005",
      title: "Graph traversal suggestion",
    });
    expect(events).toEqual([{
      sessionPath: "/agents/hana/sessions/pack-tool.jsonl",
      event: expect.objectContaining({
        type: EDUCATION_RESOURCE_PACK_READY,
        studentId: "stu-005",
        agentId: "hana",
        resourcePack: expect.objectContaining({
          studentId: "stu-005",
          title: "Graph traversal suggestion",
        }),
      }),
    }]);
  });
});
