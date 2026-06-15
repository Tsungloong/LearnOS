import { describe, expect, it, vi } from "vitest";
import { EventBus } from "../hub/event-bus.ts";
import { orchestrateLearningPack } from "../plugins/education-core/lib/orchestration.ts";
import { EDUCATION_RESOURCE_PACK_READY } from "../plugins/education-core/lib/event-topics.ts";
import { execute as orchestrateLearningPackTool } from "../plugins/education-core/tools/orchestrate-learning-pack.ts";
import { createEducationResourcePackConvergence } from "../plugins/education-core/lib/resource-pack-convergence.ts";

describe("education-core resource orchestration", () => {
  it("fans out default resource subtasks through subagent and normalizes delivery through stage_files", async () => {
    const calls: any[] = [];
    const adapters = {
      subagent: vi.fn(async (payload) => {
        calls.push({ tool: "subagent", payload });
        return { taskId: `sub-${calls.length}`, threadId: `thread-${calls.length}`, streamStatus: "running" };
      }),
      workflow: vi.fn(),
      stageFiles: vi.fn(async (payload) => ({
        files: payload.fileIds.map((fileId) => ({ fileId, id: fileId, sessionPath: "/sessions/pack.jsonl" })),
        media: {
          items: payload.fileIds.map((fileId) => ({ type: "session_file", fileId, sessionPath: "/sessions/pack.jsonl" })),
        },
      })),
      notify: vi.fn(async () => ({ ok: true })),
      bridgeSync: vi.fn(async () => ({ ok: true })),
    };

    const result = await orchestrateLearningPack({
      studentId: "stu-201",
      title: "Graph traversal suggestion",
      topic: "BFS and DFS",
      artifacts: [
        { kind: "lesson_plan", fileId: "sf_lesson" },
        { kind: "exercise_set", fileId: "sf_exercises" },
      ],
    }, {
      agentId: "hana",
      sessionPath: "/sessions/pack.jsonl",
      adapters,
    });

    expect(adapters.workflow).not.toHaveBeenCalled();
    expect(adapters.subagent).toHaveBeenCalledTimes(5);
    expect(adapters.subagent.mock.calls.map(([payload]) => payload.label)).toEqual([
      "lesson document",
      "concept map",
      "exercises",
      "reading list",
      "coding case",
    ]);
    expect(adapters.subagent.mock.calls[0][0]).toMatchObject({
      access: "write",
      task: expect.stringContaining("BFS and DFS"),
    });
    expect(adapters.subagent.mock.calls[0][0].task).toContain("self-study guidance");
    expect(adapters.subagent.mock.calls[0][0].task).not.toContain("teacher-ready");
    expect(adapters.subagent.mock.calls[0][0]).not.toHaveProperty("agent");
    expect(adapters.stageFiles).toHaveBeenCalledWith({
      fileIds: ["sf_lesson", "sf_exercises"],
      label: "Graph traversal suggestion",
    });
    expect(result.resourcePack).toMatchObject({
      schemaVersion: 1,
      status: "ready",
      studentId: "stu-201",
      title: "Graph traversal suggestion",
      delivery: {
        status: "ready",
        ready: true,
        protocol: "stage_files",
        stageFiles: [
          expect.objectContaining({ fileId: "sf_lesson" }),
          expect.objectContaining({ fileId: "sf_exercises" }),
        ],
        bridgeTargets: [],
      },
    });
    expect(result.plan.subtasks.every((task) => task.deliveryProtocol === "stage_files")).toBe(true);
    expect(result.hostCalls.map((call) => call.tool)).toEqual([
      "subagent",
      "subagent",
      "subagent",
      "subagent",
      "subagent",
      "stage_files",
      "notify",
    ]);
    expect(adapters.notify).toHaveBeenCalledWith(expect.objectContaining({
      title: "Graph traversal suggestion is ready",
      body: expect.stringContaining("Learning resource suggestion for stu-201"),
      audience: "owner",
      contextPolicy: "record_when_delivered",
    }));
    expect(adapters.bridgeSync).not.toHaveBeenCalled();
  });

  it("does not mark a resource suggestion ready while background child runs have no staged files yet", async () => {
    const adapters = {
      subagent: vi.fn(async () => ({ taskId: "sub-1", threadId: "thread-1", streamStatus: "running" })),
      stageFiles: vi.fn(),
      notify: vi.fn(),
      bridgeSync: vi.fn(),
    };

    const result = await orchestrateLearningPack({
      studentId: "stu-pending",
      title: "Pending resource suggestion",
      bridgeTargets: [
        { platform: "telegram", chatId: "teacher-chat", sessionKey: "tg_dm_teacher@hana" },
        { sessionKey: "tg_dm_missing_platform@hana" },
      ],
    }, {
      agentId: "hana",
      sessionPath: "/sessions/pending.jsonl",
      adapters,
    });

    expect(adapters.stageFiles).not.toHaveBeenCalled();
    expect(adapters.notify).not.toHaveBeenCalled();
    expect(adapters.bridgeSync).not.toHaveBeenCalled();
    expect(result.resourcePack).toMatchObject({
      status: "pending_artifacts",
      delivery: {
        status: "pending_artifacts",
        ready: false,
        stageFiles: [],
        bridgeTargets: [
          { platform: "telegram", chatId: "teacher-chat", sessionKey: "tg_dm_teacher@hana" },
        ],
      },
    });
    expect(result.delivery.notify).toMatchObject({
      skipped: true,
      reason: "no_files_to_stage",
      tool: "notify",
    });
    expect(result.delivery.bridgeSync).toMatchObject({
      skipped: true,
      reason: "no_files_to_stage",
      tool: "bridge.sync",
    });
  });

  it("uses workflow only for explicitly complex resource suggestion orchestration and keeps Bridge sync separate", async () => {
    const adapters = {
      subagent: vi.fn(),
      workflow: vi.fn(async (payload) => ({
        taskId: "workflow-1",
        runId: "workflow-1",
        streamStatus: "running",
        workflow: payload.name,
        details: {
          result: {
            childResults: [
              { details: { files: [{ fileId: "sf_workflow_lesson" }] } },
            ],
          },
        },
      })),
      stageFiles: vi.fn(async (payload) => ({ files: payload.fileIds.map((fileId) => ({ fileId })) })),
      notify: vi.fn(async () => ({ ok: true })),
      bridgeSync: vi.fn(async () => ({ ok: true, targetCount: 1 })),
    };

    const result = await orchestrateLearningPack({
      studentId: "stu-202",
      title: "Exam review suggestion",
      complexity: "complex",
      requestedArtifacts: ["lesson_plan", "exercise_set", "concept_map", "video_script", "case_study", "rubric"],
      artifacts: [{ kind: "rubric", fileId: "sf_rubric" }],
      bridgeTargets: [{ platform: "telegram", chatId: "teacher-chat", sessionKey: "tg_dm_teacher@hana" }],
    }, {
      agentId: "hana",
      sessionPath: "/sessions/complex.jsonl",
      adapters,
    });

    expect(adapters.subagent).not.toHaveBeenCalled();
    expect(adapters.workflow).toHaveBeenCalledOnce();
    expect(adapters.workflow.mock.calls[0][0]).toMatchObject({
      name: "education resource suggestion: Exam review suggestion",
      description: expect.stringContaining("resource suggestion"),
      subtasks: expect.arrayContaining([
        expect.objectContaining({ kind: "rubric" }),
      ]),
    });
    expect(result.plan.engine).toBe("workflow");
    expect(adapters.stageFiles).toHaveBeenCalledWith({
      fileIds: ["sf_rubric", "sf_workflow_lesson"],
      label: "Exam review suggestion",
    });
    expect(result.delivery.bridgeSync).toMatchObject({ ok: true, targetCount: 1 });
    expect(adapters.bridgeSync).toHaveBeenCalledWith(expect.objectContaining({
      sessionPath: "/sessions/complex.jsonl",
      resourcePack: expect.objectContaining({ title: "Exam review suggestion" }),
      targets: [{ platform: "telegram", chatId: "teacher-chat", sessionKey: "tg_dm_teacher@hana" }],
      stageFiles: [
        { fileId: "sf_rubric" },
        { fileId: "sf_workflow_lesson" },
      ],
    }));
  });

  it("tool wrapper emits resource suggestion ready events with a StageFile-compatible payload", async () => {
    const bus = new EventBus();
    const events: any[] = [];
    bus.subscribe((event, sessionPath) => events.push({ event, sessionPath }), {
      types: [EDUCATION_RESOURCE_PACK_READY],
    });

    const result = await orchestrateLearningPackTool({
      studentId: "stu-203",
      title: "Algebra suggestion",
      artifacts: [{ kind: "lesson_plan", fileId: "sf_alg_lesson" }],
    }, {
      bus,
      agentId: "hana",
      sessionPath: "/sessions/algebra.jsonl",
      educationOrchestrationAdapters: {
        subagent: vi.fn(async () => ({ taskId: "sub-1", streamStatus: "running" })),
        stageFiles: vi.fn(async () => ({ files: [{ fileId: "sf_alg_lesson" }] })),
        notify: vi.fn(async () => ({ ok: true })),
      },
    } as any);

    expect((result.details as any).education.status).toBe("resource_pack_orchestrated");
    expect((result.details as any).education.resourcePack.delivery.stageFiles).toEqual([
      expect.objectContaining({ fileId: "sf_alg_lesson" }),
    ]);
    expect(events).toEqual([{
      sessionPath: "/sessions/algebra.jsonl",
      event: expect.objectContaining({
        type: EDUCATION_RESOURCE_PACK_READY,
        studentId: "stu-203",
        agentId: "hana",
        status: "ready",
        resourcePack: expect.objectContaining({
          status: "ready",
          delivery: expect.objectContaining({
            status: "ready",
            ready: true,
            protocol: "stage_files",
            stageFiles: [expect.objectContaining({ fileId: "sf_alg_lesson" })],
          }),
        }),
      }),
    }]);
  });

  it("converges a pending resource suggestion to ready when deferred child files arrive", async () => {
    const bus = new EventBus();
    const events: any[] = [];
    const dispose = createEducationResourcePackConvergence({
      bus,
      pluginId: "education-core",
      log: { warn: vi.fn(), error: vi.fn() },
    } as any);
    bus.subscribe((event, sessionPath) => events.push({ event, sessionPath }), {
      types: [EDUCATION_RESOURCE_PACK_READY],
    });

    const adapters = {
      subagent: vi.fn(async () => ({
        details: { taskId: "sub-lesson", streamStatus: "running" },
      })),
      stageFiles: vi.fn(async (payload) => ({
        files: payload.fileIds.map((fileId) => ({ fileId, sessionPath: "/sessions/pending.jsonl" })),
      })),
      notify: vi.fn(async () => ({ ok: true })),
      bridgeSync: vi.fn(async () => ({ ok: true, deliveries: [{ status: "sent" }] })),
    };

    const result = await orchestrateLearningPackTool({
      studentId: "stu-deferred",
      title: "Deferred lesson suggestion",
      requestedArtifacts: ["lesson_plan"],
      bridgeTargets: [{ platform: "telegram", chatId: "teacher-chat", sessionKey: "tg_teacher@hana" }],
    }, {
      bus,
      agentId: "hana",
      sessionPath: "/sessions/pending.jsonl",
      educationOrchestrationAdapters: adapters,
    } as any);

    expect((result.details as any).education.resourcePack.status).toBe("pending_artifacts");
    expect((result.details as any).education.convergence).toMatchObject({
      registered: true,
      taskIds: ["sub-lesson"],
    });
    expect(adapters.stageFiles).not.toHaveBeenCalled();

    bus.emit({
      type: "deferred_result",
      taskId: "sub-lesson",
      status: "success",
      result: {
        text: "lesson ready",
        sessionFiles: [{ fileId: "sf_deferred_lesson", sessionPath: "/sessions/pending.jsonl" }],
      },
      meta: { type: "subagent" },
    }, "/sessions/pending.jsonl");

    await vi.waitFor(() => {
      expect(adapters.stageFiles).toHaveBeenCalledWith({
        fileIds: ["sf_deferred_lesson"],
        label: "Deferred lesson suggestion",
      });
      expect(adapters.notify).toHaveBeenCalledWith(expect.objectContaining({
        title: "Deferred lesson suggestion is ready",
      }));
      expect(adapters.bridgeSync).toHaveBeenCalledWith(expect.objectContaining({
        targets: [{ platform: "telegram", chatId: "teacher-chat", sessionKey: "tg_teacher@hana" }],
        stageFiles: [{ fileId: "sf_deferred_lesson", sessionPath: "/sessions/pending.jsonl" }],
      }));
    });
    expect(events.some(({ event }) => event.status === "ready"
      && event.resourcePack.delivery.stageFiles[0].fileId === "sf_deferred_lesson")).toBe(true);

    dispose();
  });
});
