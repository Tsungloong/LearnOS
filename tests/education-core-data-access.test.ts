import { Hono } from "hono";
import { describe, expect, it, vi } from "vitest";
import { EventBus } from "../hub/event-bus.ts";
import { createEducationResourcePackConvergence } from "../plugins/education-core/lib/resource-pack-convergence.ts";
import registerEducationAssessmentRoutes from "../plugins/education-core/routes/assessments.ts";
import registerEducationActionRoutes from "../plugins/education-core/routes/actions.ts";
import registerEducationPathRoutes from "../plugins/education-core/routes/paths.ts";
import registerEducationProfileRoutes from "../plugins/education-core/routes/profile.ts";
import registerEducationResourcePackRoutes from "../plugins/education-core/routes/resource-packs.ts";
import { execute as analyzeStudentProfile } from "../plugins/education-core/tools/analyze-student-profile.ts";
import { execute as assessLearningTool } from "../plugins/education-core/tools/assess-learning.ts";
import { execute as orchestrateLearningPackTool } from "../plugins/education-core/tools/orchestrate-learning-pack.ts";
import { execute as planLearningPathTool } from "../plugins/education-core/tools/plan-learning-path.ts";

function createMemoryEducationDataAccess() {
  const profiles = new Map<string, any>();
  const paths = new Map<string, any>();
  const assessments = new Map<string, any>();
  const resourcePacks = new Map<string, any>();

  const pathKey = (studentId: string, pathId: string) => `${studentId}:${pathId}`;
  const assessmentKey = (studentId: string, assessmentId: string) => `${studentId}:${assessmentId}`;
  const packKey = (studentId: string, packId: string) => `${studentId}:${packId}`;

  const appendWrapper = (existing: any, current: any, field: string) => ({
    version: 1,
    current,
    snapshots: [
      ...(Array.isArray(existing?.snapshots) ? existing.snapshots : []),
      { savedAt: new Date().toISOString(), [field]: current },
    ],
  });

  return {
    readProfile: vi.fn((studentId: string) => (
      profiles.get(studentId) || { version: 1, current: null, snapshots: [] }
    )),
    writeProfile: vi.fn((profile: any) => {
      const wrapper = appendWrapper(profiles.get(String(profile.studentId)), profile, "profile");
      profiles.set(String(profile.studentId), wrapper);
      return wrapper;
    }),
    listPathViews: vi.fn((studentId: string) => (
      [...paths.values()].filter((item) => item?.current?.studentId === studentId)
    )),
    readLearningPath: vi.fn((studentId: string, pathId: string) => paths.get(pathKey(studentId, pathId)) || null),
    writeLearningPath: vi.fn((learningPath: any) => {
      const key = pathKey(String(learningPath.studentId), String(learningPath.pathId));
      const wrapper = appendWrapper(paths.get(key), learningPath, "path");
      paths.set(key, wrapper);
      return wrapper;
    }),
    listAssessmentViews: vi.fn((studentId: string) => (
      [...assessments.values()].filter((item) => item?.current?.studentId === studentId)
    )),
    writeAssessment: vi.fn((assessment: any) => {
      const key = assessmentKey(String(assessment.studentId), String(assessment.assessmentId));
      const wrapper = appendWrapper(assessments.get(key), assessment, "assessment");
      assessments.set(key, wrapper);
      return wrapper;
    }),
    listResourcePackViews: vi.fn((studentId: string) => (
      [...resourcePacks.values()].filter((item) => item?.current?.studentId === studentId)
    )),
    writeResourcePack: vi.fn((resourcePack: any) => {
      const key = packKey(String(resourcePack.studentId), String(resourcePack.packId));
      const wrapper = appendWrapper(resourcePacks.get(key), resourcePack, "resourcePack");
      resourcePacks.set(key, wrapper);
      return wrapper;
    }),
  };
}

describe("education-core injected data access", () => {
  it("defaults direct tool calls without a studentId to the single-learner self id", async () => {
    const educationDataAccess = createMemoryEducationDataAccess();
    const bus = new EventBus();
    bus.handle("agent:memory-write", async () => ({ ok: true, factsAdded: 1, pinsAdded: 1 }));

    const analysis = await analyzeStudentProfile({
      conversationText: "I want example-first TypeScript practice.",
      summary: "Goal is TypeScript practice.",
    }, {
      educationDataAccess,
      bus,
      agentId: "hana",
      sessionPath: "/agents/hana/sessions/self.jsonl",
    } as any);

    expect((analysis.details as any).education.profile).toMatchObject({
      studentId: "self",
    });
    expect(educationDataAccess.writeProfile).toHaveBeenCalledWith(expect.objectContaining({
      studentId: "self",
    }));

    const pathResult = await planLearningPathTool({
      courseGoal: "Practice TypeScript",
    }, {
      educationDataAccess,
    } as any);
    const learningPath = (pathResult.details as any).education.path;
    expect(learningPath).toMatchObject({
      studentId: "self",
      courseGoal: "Practice TypeScript",
    });
    expect(educationDataAccess.readProfile).toHaveBeenCalledWith("self");
    expect(educationDataAccess.writeLearningPath).toHaveBeenCalledWith(expect.objectContaining({
      studentId: "self",
      pathId: learningPath.pathId,
    }));

    const assessmentResult = await assessLearningTool({
      studentId: "",
      pathId: learningPath.pathId,
      evidence: [{ topic: "TypeScript", score: 1, maxScore: 1 }],
    }, {
      educationDataAccess,
      bus,
      agentId: "hana",
      sessionPath: "/agents/hana/sessions/self.jsonl",
    } as any);
    expect((assessmentResult.details as any).education.assessment).toMatchObject({
      studentId: "self",
      pathId: learningPath.pathId,
    });
    expect(educationDataAccess.readLearningPath).toHaveBeenCalledWith("self", learningPath.pathId);
    expect(educationDataAccess.writeAssessment).toHaveBeenCalledWith(expect.objectContaining({
      studentId: "self",
      pathId: learningPath.pathId,
    }));

    const resourcePackResult = await orchestrateLearningPackTool({
      studentId: "   ",
      title: "Self pack",
      artifacts: [{ kind: "lesson_plan", fileId: "self-lesson" }],
    }, {
      educationDataAccess,
      bus,
      agentId: "hana",
      sessionPath: "/agents/hana/sessions/self.jsonl",
      educationOrchestrationAdapters: {
        subagent: vi.fn(async () => ({ sessionFiles: [] })),
        stageFiles: vi.fn(async (payload) => ({
          files: payload.fileIds.map((fileId: string) => ({ fileId })),
        })),
        notify: vi.fn(async () => ({ ok: true })),
      },
    } as any);

    expect((resourcePackResult.details as any).education.resourcePack).toMatchObject({
      studentId: "self",
      title: "Self pack",
      status: "ready",
    });
    expect(educationDataAccess.writeResourcePack).toHaveBeenCalledWith(expect.objectContaining({
      studentId: "self",
      title: "Self pack",
    }));
  });

  it("uses injected data access for profile, path, and assessment tools without plugin dataDir", async () => {
    const educationDataAccess = createMemoryEducationDataAccess();
    const bus = new EventBus();
    bus.handle("agent:memory-write", async () => ({ ok: true, factsAdded: 1, pinsAdded: 1 }));

    educationDataAccess.writeProfile({
      schemaVersion: 1,
      studentId: "stu-injected",
      updatedAt: "2026-06-13T00:00:00.000Z",
      dimensions: [
        { key: "goals", values: ["master recursion"], evidence: [], updatedAt: "2026-06-13T00:00:00.000Z" },
        { key: "subjects", values: ["TypeScript"], evidence: [], updatedAt: "2026-06-13T00:00:00.000Z" },
        { key: "weaknesses", values: ["base cases"], evidence: [], updatedAt: "2026-06-13T00:00:00.000Z" },
      ],
    });

    const analysis = await analyzeStudentProfile({
      studentId: "stu-injected",
      conversationText: "Student needs examples for recursion and keeps missing base cases.",
      summary: "Goal is to master recursion with example-first teaching.",
    }, {
      educationDataAccess,
      bus,
      agentId: "hana",
      sessionPath: "/agents/hana/sessions/injected.jsonl",
    } as any);
    expect((analysis.details as any).education.status).toBe("profile_analyzed");
    expect(educationDataAccess.writeProfile).toHaveBeenCalled();

    const pathResult = await planLearningPathTool({
      studentId: "stu-injected",
      courseGoal: "Master recursion",
      currentProgress: { weakTopics: ["recursion"] },
    }, {
      educationDataAccess,
    } as any);
    const learningPath = (pathResult.details as any).education.path;
    expect((pathResult.details as any).education.status).toBe("path_planned");
    expect(educationDataAccess.readProfile).toHaveBeenCalledWith("stu-injected");
    expect(educationDataAccess.writeLearningPath).toHaveBeenCalledWith(expect.objectContaining({
      studentId: "stu-injected",
      pathId: learningPath.pathId,
    }));

    const assessmentResult = await assessLearningTool({
      studentId: "stu-injected",
      pathId: learningPath.pathId,
      evidence: [
        { topic: "recursion", score: 0.9, maxScore: 1 },
        { topic: "base cases", passed: false, errorPattern: "missing base case" },
      ],
    }, {
      educationDataAccess,
      bus,
      agentId: "hana",
      sessionPath: "/agents/hana/sessions/injected.jsonl",
    } as any);

    expect((assessmentResult.details as any).education.status).toBe("learning_assessed");
    expect(educationDataAccess.readLearningPath).toHaveBeenCalledWith("stu-injected", learningPath.pathId);
    expect(educationDataAccess.writeAssessment).toHaveBeenCalledWith(expect.objectContaining({
      studentId: "stu-injected",
      pathId: learningPath.pathId,
    }));
    expect(educationDataAccess.writeProfile).toHaveBeenCalledWith(expect.objectContaining({
      studentId: "stu-injected",
      dimensions: expect.any(Array),
    }));
  });

  it("serves plugin routes from injected data access without touching plugin storage directories", async () => {
    const educationDataAccess = createMemoryEducationDataAccess();
    educationDataAccess.writeProfile({
      schemaVersion: 1,
      studentId: "stu-route",
      updatedAt: "2026-06-13T00:00:00.000Z",
      dimensions: [],
    });
    educationDataAccess.writeLearningPath({
      schemaVersion: 1,
      pathId: "path-route",
      studentId: "stu-route",
      status: "planned",
      createdAt: "2026-06-13T00:00:00.000Z",
      updatedAt: "2026-06-13T00:00:00.000Z",
      steps: [],
      todoItems: [],
    });
    educationDataAccess.writeAssessment({
      schemaVersion: 1,
      assessmentId: "assessment-route",
      studentId: "stu-route",
      pathId: "path-route",
      createdAt: "2026-06-13T00:00:00.000Z",
      evidence: [],
      masteryUpdates: [],
      errorPatterns: [],
    });
    educationDataAccess.writeResourcePack({
      schemaVersion: 1,
      packId: "pack-route",
      studentId: "stu-route",
      title: "Route pack",
      status: "ready",
      delivery: { status: "ready", ready: true, protocol: "stage_files", stageFiles: [] },
      updatedAt: "2026-06-13T00:00:00.000Z",
    });

    const app = new Hono();
    const ctx = { pluginId: "education-core", educationDataAccess };
    registerEducationProfileRoutes(app, ctx);
    registerEducationPathRoutes(app, ctx);
    registerEducationAssessmentRoutes(app, ctx);
    registerEducationResourcePackRoutes(app, ctx);

    const profileRes = await app.request("http://plugin/profile?studentId=stu-route");
    expect(profileRes.status).toBe(200);
    await expect(profileRes.json()).resolves.toMatchObject({
      studentId: "stu-route",
      profile: expect.objectContaining({
        current: expect.objectContaining({ studentId: "stu-route" }),
      }),
    });

    const pathsRes = await app.request("http://plugin/paths?studentId=stu-route");
    expect(pathsRes.status).toBe(200);
    await expect(pathsRes.json()).resolves.toMatchObject({
      studentId: "stu-route",
      items: [expect.objectContaining({
        current: expect.objectContaining({ pathId: "path-route" }),
      })],
    });

    const assessmentsRes = await app.request("http://plugin/assessments?studentId=stu-route");
    expect(assessmentsRes.status).toBe(200);
    await expect(assessmentsRes.json()).resolves.toMatchObject({
      studentId: "stu-route",
      items: [expect.objectContaining({
        current: expect.objectContaining({ assessmentId: "assessment-route" }),
      })],
      resourcePacks: [expect.objectContaining({
        current: expect.objectContaining({ packId: "pack-route" }),
      })],
    });

    const packsRes = await app.request("http://plugin/resource-packs?studentId=stu-route");
    expect(packsRes.status).toBe(200);
    await expect(packsRes.json()).resolves.toMatchObject({
      studentId: "stu-route",
      items: [expect.objectContaining({
        current: expect.objectContaining({ packId: "pack-route" }),
      })],
    });
  });

  it("defaults plugin routes to the single-learner self id when studentId is omitted", async () => {
    const educationDataAccess = createMemoryEducationDataAccess();
    educationDataAccess.writeProfile({
      schemaVersion: 1,
      studentId: "self",
      updatedAt: "2026-06-13T00:00:00.000Z",
      dimensions: [],
    });

    const app = new Hono();
    const ctx = { pluginId: "education-core", educationDataAccess };
    registerEducationProfileRoutes(app, ctx);
    registerEducationPathRoutes(app, ctx);
    registerEducationAssessmentRoutes(app, ctx);
    registerEducationResourcePackRoutes(app, ctx);

    const profileRes = await app.request("http://plugin/profile");
    expect(profileRes.status).toBe(200);
    await expect(profileRes.json()).resolves.toMatchObject({
      studentId: "self",
      profile: expect.objectContaining({
        current: expect.objectContaining({ studentId: "self" }),
      }),
    });

    const pathsRes = await app.request("http://plugin/paths");
    expect(pathsRes.status).toBe(200);
    await expect(pathsRes.json()).resolves.toMatchObject({ studentId: "self" });

    const assessmentsRes = await app.request("http://plugin/assessments");
    expect(assessmentsRes.status).toBe(200);
    await expect(assessmentsRes.json()).resolves.toMatchObject({ studentId: "self" });

    const packsRes = await app.request("http://plugin/resource-packs");
    expect(packsRes.status).toBe(200);
    await expect(packsRes.json()).resolves.toMatchObject({ studentId: "self" });
  });

  it("bootstraps the education workspace from an action route and populates all read panels", async () => {
    const educationDataAccess = createMemoryEducationDataAccess();
    const bus = new EventBus();
    bus.handle("agent:memory-write", async () => ({ ok: true, factsAdded: 2, pinsAdded: 1 }));

    const app = new Hono();
    const ctx = {
      pluginId: "education-core",
      educationDataAccess,
      bus,
      agentId: "hana",
      sessionPath: "/agents/hana/sessions/bootstrap.jsonl",
      educationOrchestrationAdapters: {
        subagent: vi.fn(async () => ({
          sessionFiles: [{ fileId: "lesson-ts", sessionPath: "/agents/hana/sessions/bootstrap.jsonl" }],
        })),
        stageFiles: vi.fn(async (payload) => ({
          files: (payload.fileIds || []).map((fileId: string) => ({
            fileId,
            label: "TypeScript 入门资源",
            sessionPath: "/agents/hana/sessions/bootstrap.jsonl",
          })),
        })),
        notify: vi.fn(async () => ({ ok: true })),
      },
    };
    registerEducationActionRoutes(app, ctx);
    registerEducationProfileRoutes(app, ctx);
    registerEducationPathRoutes(app, ctx);
    registerEducationAssessmentRoutes(app, ctx);
    registerEducationResourcePackRoutes(app, ctx);

    const actionRes = await app.request("http://plugin/actions/bootstrap", {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify({
        studentId: "self",
        learningSignal: "我是一名计算机专业的大学生，现在想学习 TypeScript，希望用项目练习入门。",
        courseGoal: "TypeScript 入门",
        topic: "TypeScript 基础",
        evidence: [
          { topic: "TypeScript 基础", score: 0.4, maxScore: 1, errorPattern: "不熟悉类型标注和接口" },
        ],
        resourceTitle: "TypeScript 入门资源建议",
        requestedArtifacts: ["lesson_doc"],
      }),
    });

    expect(actionRes.status).toBe(200);
    await expect(actionRes.json()).resolves.toMatchObject({
      ok: true,
      studentId: "self",
      results: {
        profile: expect.objectContaining({ status: "profile_analyzed" }),
        path: expect.objectContaining({ status: "path_planned" }),
        assessment: expect.objectContaining({ status: "learning_assessed" }),
        resourcePack: expect.objectContaining({ status: "resource_pack_orchestrated" }),
      },
    });

    await expect((await app.request("http://plugin/profile?studentId=self")).json()).resolves.toMatchObject({
      profile: expect.objectContaining({
        current: expect.objectContaining({
          studentId: "self",
          dimensions: expect.arrayContaining([
            expect.objectContaining({ key: "subjects", values: expect.arrayContaining(["TypeScript"]) }),
            expect.objectContaining({ key: "error_patterns", values: expect.arrayContaining(["不熟悉类型标注和接口"]) }),
          ]),
        }),
      }),
    });
    await expect((await app.request("http://plugin/paths?studentId=self")).json()).resolves.toMatchObject({
      items: [expect.objectContaining({
        current: expect.objectContaining({ courseGoal: "TypeScript 入门" }),
      })],
    });
    await expect((await app.request("http://plugin/assessments?studentId=self")).json()).resolves.toMatchObject({
      items: [expect.objectContaining({
        current: expect.objectContaining({
          studentId: "self",
          errorPatterns: expect.arrayContaining(["不熟悉类型标注和接口"]),
        }),
      })],
    });
    await expect((await app.request("http://plugin/resource-packs?studentId=self")).json()).resolves.toMatchObject({
      items: [expect.objectContaining({
        current: expect.objectContaining({
          title: "TypeScript 入门资源建议",
          status: "ready",
        }),
      })],
    });
  });

  it("persists resource-pack state through injected data access during orchestration and deferred convergence", async () => {
    const educationDataAccess = createMemoryEducationDataAccess();
    const bus = new EventBus();
    const dispose = createEducationResourcePackConvergence({
      bus,
      educationDataAccess,
      log: { warn: vi.fn(), error: vi.fn() },
    } as any);

    try {
      const result = await orchestrateLearningPackTool({
        studentId: "stu-pack",
        title: "Deferred pack",
        requestedArtifacts: ["lesson_plan"],
      }, {
        bus,
        educationDataAccess,
        agentId: "hana",
        sessionPath: "/agents/hana/sessions/pack.jsonl",
        educationOrchestrationAdapters: {
          subagent: vi.fn(async () => ({ taskId: "sub-pack", streamStatus: "running" })),
          stageFiles: vi.fn(async (payload) => ({
            files: payload.fileIds.map((fileId: string) => ({ fileId, sessionPath: "/agents/hana/sessions/pack.jsonl" })),
          })),
          notify: vi.fn(async () => ({ ok: true })),
        },
      } as any);

      expect((result.details as any).education.resourcePack.status).toBe("pending_artifacts");
      expect(educationDataAccess.writeResourcePack).toHaveBeenCalledWith(expect.objectContaining({
        studentId: "stu-pack",
        status: "pending_artifacts",
      }));

      bus.emit({
        type: "deferred_result",
        taskId: "sub-pack",
        status: "success",
        result: {
          sessionFiles: [{ fileId: "sf_pack", sessionPath: "/agents/hana/sessions/pack.jsonl" }],
        },
      }, "/agents/hana/sessions/pack.jsonl");

      await vi.waitFor(() => {
        expect(educationDataAccess.writeResourcePack).toHaveBeenCalledWith(expect.objectContaining({
          studentId: "stu-pack",
          status: "ready",
          delivery: expect.objectContaining({
            status: "ready",
            stageFiles: [expect.objectContaining({ fileId: "sf_pack" })],
          }),
        }));
      });
    } finally {
      dispose();
    }
  });
});
