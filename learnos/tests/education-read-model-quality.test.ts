import { Hono } from "hono";
import { describe, expect, it, vi } from "vitest";
import registerEducationAssessmentRoutes from "../plugins/education-core/routes/assessments.ts";
import registerEducationPathRoutes from "../plugins/education-core/routes/paths.ts";
import registerEducationResourcePackRoutes from "../plugins/education-core/routes/resource-packs.ts";
import {
  listAssessmentViews,
  listPathViews,
  listResourcePackViews,
} from "../plugins/education-core/lib/education-read-model.ts";

function wrapper(current: any) {
  return { version: 1, current, snapshots: [{ savedAt: current.updatedAt || current.createdAt, current }] };
}

describe("education read model quality filtering", () => {
  it("keeps default route items actionable while exposing hidden synthetic and test-mode counts", async () => {
    const educationDataAccess = {
      readProfile: vi.fn(),
      writeProfile: vi.fn(),
      readLearningPath: vi.fn(),
      writeLearningPath: vi.fn(),
      writeAssessment: vi.fn(),
      writeResourcePack: vi.fn(),
      listPathViews: vi.fn(() => [
        wrapper({
          schemaVersion: 1,
          pathId: "path-real",
          studentId: "self",
          courseGoal: "Master TypeScript generics",
          status: "in_progress",
          updatedAt: "2026-06-16T08:00:00.000Z",
          steps: [{ title: "Refactor a generic repository helper", status: "pending" }],
        }),
        wrapper({
          schemaVersion: 1,
          pathId: "path-synthetic",
          studentId: "self",
          courseGoal: "当前学习目标",
          status: "planned",
          updatedAt: "2026-06-16T07:00:00.000Z",
          steps: [{ title: "当前主题", status: "pending" }],
        }),
      ]),
      listAssessmentViews: vi.fn(() => [
        wrapper({
          schemaVersion: 1,
          assessmentId: "assessment-real",
          studentId: "self",
          topic: "TypeScript generics",
          createdAt: "2026-06-16T09:00:00.000Z",
          evidence: [{ topic: "generics", score: 0.7, maxScore: 1 }],
          masteryUpdates: [{ topic: "generics", mastery: 0.7 }],
          errorPatterns: ["mixes generic constraints with unions"],
        }),
        wrapper({
          schemaVersion: 1,
          assessmentId: "assessment-noise",
          studentId: "self",
          topic: "当前主题",
          createdAt: "2026-06-16T08:30:00.000Z",
          evidence: [],
          masteryUpdates: [],
          errorPatterns: [],
        }),
      ]),
      listResourcePackViews: vi.fn(() => [
        wrapper({
          schemaVersion: 1,
          packId: "pack-real",
          studentId: "self",
          title: "Generic constraints practice pack",
          status: "ready",
          updatedAt: "2026-06-16T10:00:00.000Z",
          artifacts: [{ kind: "exercise", fileId: "exercise-generics" }],
          delivery: { status: "ready", ready: true, stageFiles: [{ fileId: "exercise-generics" }] },
        }),
        wrapper({
          schemaVersion: 1,
          packId: "pack-test",
          studentId: "self",
          title: "Temporary test pack",
          status: "ready",
          mode: "test_mode",
          updatedAt: "2026-06-16T09:30:00.000Z",
          artifacts: [{ kind: "exercise", fileId: "exercise-test" }],
        }),
        wrapper({
          schemaVersion: 1,
          packId: "pack-synthetic",
          studentId: "self",
          title: "个人学习建议",
          status: "ready",
          updatedAt: "2026-06-16T09:00:00.000Z",
          artifacts: [],
        }),
      ]),
    };

    const ctx = { pluginId: "education-core", educationDataAccess };
    const directPaths = listPathViews(ctx, "self") as any;
    expect(directPaths).toHaveLength(1);
    expect(directPaths.quality).toMatchObject({
      total: 2,
      actionable: 1,
      current: 1,
      hidden: 1,
      noise: 1,
      testMode: 0,
    });
    expect(directPaths.hidden[0]).toMatchObject({
      current: expect.objectContaining({ pathId: "path-synthetic" }),
      quality: expect.objectContaining({ bucket: "noise", hidden: true }),
    });

    const directAssessments = listAssessmentViews(ctx, "self") as any;
    expect(directAssessments).toHaveLength(1);
    expect(directAssessments.quality.hidden).toBe(1);

    const directPacks = listResourcePackViews(ctx, "self") as any;
    expect(directPacks).toHaveLength(1);
    expect(directPacks.quality).toMatchObject({
      total: 3,
      actionable: 1,
      current: 1,
      hidden: 2,
      noise: 1,
      testMode: 1,
    });
    expect(directPacks.hidden.map((item: any) => item.current.packId)).toEqual([
      "pack-test",
      "pack-synthetic",
    ]);

    const app = new Hono();
    registerEducationPathRoutes(app, ctx);
    registerEducationAssessmentRoutes(app, ctx);
    registerEducationResourcePackRoutes(app, ctx);

    const paths = await (await app.request("http://plugin/paths")).json();
    expect(paths.items).toHaveLength(1);
    expect(paths.items[0].current.pathId).toBe("path-real");
    expect(paths.items[0]).toMatchObject({
      quality: expect.objectContaining({ bucket: "current", hidden: false }),
      meta: expect.objectContaining({
        collectionQuality: expect.objectContaining({ total: 2, current: 1, hidden: 1 }),
      }),
    });
    expect(paths.meta.quality).toEqual(directPaths.quality);

    const assessments = await (await app.request("http://plugin/assessments")).json();
    expect(assessments.items).toHaveLength(1);
    expect(assessments.items[0].current.assessmentId).toBe("assessment-real");
    expect(assessments.items[0].meta.collectionQuality.hidden).toBe(1);
    expect(assessments.resourcePacks).toHaveLength(1);
    expect(assessments.resourcePacks[0].current.packId).toBe("pack-real");
    expect(assessments.resourcePacks[0].meta.collectionQuality).toMatchObject({ total: 3, hidden: 2, testMode: 1 });
    expect(assessments.meta.quality).toEqual(directAssessments.quality);
    expect(assessments.meta.resourcePackQuality).toEqual(directPacks.quality);

    const packs = await (await app.request("http://plugin/resource-packs")).json();
    expect(packs.items).toHaveLength(1);
    expect(packs.items[0].current.packId).toBe("pack-real");
    expect(packs.items[0].meta.collectionQuality.hidden).toBe(2);
    expect(packs.meta.quality).toEqual(directPacks.quality);
  });
});
