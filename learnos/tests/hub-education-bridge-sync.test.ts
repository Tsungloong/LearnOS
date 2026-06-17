import { describe, expect, it, vi } from "vitest";
import { Hub } from "../hub/index.ts";

function createEngine(overrides = {}) {
  return {
    agents: new Map(),
    agentsDir: "/agents",
    channelsDir: null,
    providerRegistry: {
      getCredentials: vi.fn(() => ({})),
      getModelsByType: vi.fn(() => []),
      getAllModelsByType: vi.fn(() => []),
    },
    setHubCallbacks: vi.fn(),
    setEventBus: vi.fn(),
    getAgent: vi.fn(() => null),
    updateConfig: vi.fn(async () => {}),
    listAgents: vi.fn(() => []),
    listSessions: vi.fn(async () => []),
    isSessionStreaming: vi.fn(() => false),
    promptSession: vi.fn(async () => {}),
    abortSession: vi.fn(async () => true),
    dispose: vi.fn(async () => {}),
    ...overrides,
  };
}

describe("Hub education Bridge sync handler", () => {
  it("sends staged education resource files only to explicit Bridge targets", async () => {
    const engine = createEngine();
    const hub = new Hub({ engine });
    const sendMediaItem = vi.fn(async () => undefined);
    hub.bridgeManager = { sendMediaItem };

    const result = await hub.eventBus.request("education:bridge-sync", {
      agentId: "hana",
      sessionPath: "/agents/hana/sessions/education.jsonl",
      targets: [
        { platform: "telegram", chatId: "teacher-chat", sessionKey: "tg_dm_teacher@hana" },
        { platform: "telegram" },
      ],
      stageFiles: [
        { fileId: "sf_lesson", sessionPath: "/agents/hana/sessions/education.jsonl", label: "Lesson" },
        { filePath: "/tmp/not-staged.pdf" },
      ],
    });

    expect(sendMediaItem).toHaveBeenCalledOnce();
    expect(sendMediaItem).toHaveBeenCalledWith(
      "telegram",
      "teacher-chat",
      {
        type: "session_file",
        fileId: "sf_lesson",
        sessionPath: "/agents/hana/sessions/education.jsonl",
        label: "Lesson",
      },
      "hana",
    );
    expect(result).toEqual({
      ok: true,
      deliveries: [{
        status: "sent",
        platform: "telegram",
        chatId: "teacher-chat",
        sessionKey: "tg_dm_teacher@hana",
        fileId: "sf_lesson",
      }],
    });
  });
});
