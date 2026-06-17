import fs from "fs";
import os from "os";
import path from "path";
import { describe, expect, it } from "vitest";
import { EventBus } from "../hub/event-bus.ts";
import { EDUCATION_ASSESSMENT_DONE } from "../plugins/education-core/lib/event-topics.ts";
import { createFileEducationDataAccess } from "../plugins/education-core/lib/education-data-access.ts";
import { writeStudentProfile, readStudentProfile } from "../plugins/education-core/lib/profile-store.ts";
import { execute as planLearningPath } from "../plugins/education-core/tools/plan-learning-path.ts";
import { execute as assessLearning } from "../plugins/education-core/tools/assess-learning.ts";

describe("education-core learning path and assessment", () => {
  it("adapts the path from semantic evaluation instead of using a static template", async () => {
    const dataDir = fs.mkdtempSync(path.join(os.tmpdir(), "hana-education-learning-"));
    try {
      const dataAccess = createFileEducationDataAccess(dataDir);
      dataAccess.writeProfile({
        schemaVersion: 2,
        studentId: "self",
        updatedAt: new Date().toISOString(),
        dimensions: [
          {
            key: "subjects",
            values: ["\u79bb\u6563\u6570\u5b66"],
          },
          {
            key: "weaknesses",
            values: ["\u4ece\u4f8b\u5b50\u8fc7\u6e21\u5230\u4e00\u822c\u8bc1\u660e\u65f6\u5bb9\u6613\u65ad\u7ebf"],
          },
        ],
        semanticEvaluation: {
          recommendedNextStep: "\u5148\u6807\u51fa\u4e0d\u53d8\u91cf\uff0c\u518d\u5199\u4e09\u6b65\u8bc1\u660e\u9aa8\u67b6",
          confidence: 0.86,
          source: "model",
        },
      });

      const result = await planLearningPath({
        studentId: "self",
      }, { dataDir } as any);
      const pathResult = (result.details as any).education.path;

      expect(pathResult.courseGoal).toBe("\u79bb\u6563\u6570\u5b66");
      expect(pathResult.steps[0]).toMatchObject({
        title: "\u5148\u6807\u51fa\u4e0d\u53d8\u91cf\uff0c\u518d\u5199\u4e09\u6b65\u8bc1\u660e\u9aa8\u67b6",
        type: "semantic_next_step",
      });
      expect(pathResult.steps[1].title).toContain("\u4ece\u4f8b\u5b50\u8fc7\u6e21\u5230\u4e00\u822c\u8bc1\u660e");
      expect(pathResult.adaptedFromSemanticEvaluation).toMatchObject({
        source: "model",
        confidence: 0.86,
      });
    } finally {
      fs.rmSync(dataDir, { recursive: true, force: true });
    }
  });

  it("plans executable steps, returns todo_write compatible items, and persists plugin path state", async () => {
    const dataDir = fs.mkdtempSync(path.join(os.tmpdir(), "hana-education-learning-"));

    try {
      writeStudentProfile(dataDir, {
        schemaVersion: 1,
        studentId: "stu-101",
        updatedAt: "2026-06-11T00:00:00.000Z",
        dimensions: [
          { key: "goals", values: ["pass data structures"], evidence: [], updatedAt: "2026-06-11T00:00:00.000Z" },
          { key: "subjects", values: ["TypeScript", "recursion"], evidence: [], updatedAt: "2026-06-11T00:00:00.000Z" },
          { key: "preferences", values: ["examples first"], evidence: [], updatedAt: "2026-06-11T00:00:00.000Z" },
          { key: "cognitive_style", values: ["example-driven practice"], evidence: [], updatedAt: "2026-06-11T00:00:00.000Z" },
          { key: "weaknesses", values: ["base cases"], evidence: [], updatedAt: "2026-06-11T00:00:00.000Z" },
          { key: "mastery", values: ["recursion: 0.35"], evidence: [], updatedAt: "2026-06-11T00:00:00.000Z" },
        ],
      });

      const result = await planLearningPath({
        studentId: "stu-101",
        courseGoal: "Master recursion for data structures",
        currentProgress: { completedTopics: ["functions"], weakTopics: ["recursion"] },
      }, { dataDir } as any);

      const education = (result.details as any).education;
      expect(education.status).toBe("path_planned");
      expect(education.path.studentId).toBe("stu-101");
      expect(education.path.steps.length).toBeGreaterThanOrEqual(3);
      expect(education.path.steps.every((step) => step.status === "pending")).toBe(true);
      expect(education.path.todoItems).toEqual(education.path.steps.map((step) => ({
        content: step.title,
        activeForm: step.activeForm,
        status: "pending",
      })));

      const savedPath = path.join(dataDir, "students", "stu-101", "paths", `${education.path.pathId}.json`);
      expect(fs.existsSync(savedPath)).toBe(true);
      const saved = JSON.parse(fs.readFileSync(savedPath, "utf-8"));
      expect(saved.current.pathId).toBe(education.path.pathId);
      expect(saved.snapshots).toHaveLength(1);
      expect(fs.existsSync(path.join(dataDir, "todo_write.json"))).toBe(false);
    } finally {
      fs.rmSync(dataDir, { recursive: true, force: true });
    }
  });

  it("stores assessments, updates profile mastery and error patterns, and advances path status", async () => {
    const dataDir = fs.mkdtempSync(path.join(os.tmpdir(), "hana-education-learning-"));
    const bus = new EventBus();
    const events: any[] = [];
    bus.subscribe((event, sessionPath) => events.push({ event, sessionPath }), { types: [EDUCATION_ASSESSMENT_DONE] });

    try {
      writeStudentProfile(dataDir, {
        schemaVersion: 1,
        studentId: "stu-102",
        updatedAt: "2026-06-11T00:00:00.000Z",
        dimensions: [
          { key: "goals", values: ["pass data structures"], evidence: [], updatedAt: "2026-06-11T00:00:00.000Z" },
          { key: "subjects", values: ["recursion"], evidence: [], updatedAt: "2026-06-11T00:00:00.000Z" },
          { key: "preferences", values: ["examples first"], evidence: [], updatedAt: "2026-06-11T00:00:00.000Z" },
          { key: "cognitive_style", values: ["example-driven practice"], evidence: [], updatedAt: "2026-06-11T00:00:00.000Z" },
          { key: "weaknesses", values: ["base cases"], evidence: [], updatedAt: "2026-06-11T00:00:00.000Z" },
          { key: "mastery", values: ["recursion: 0.35"], evidence: [], updatedAt: "2026-06-11T00:00:00.000Z" },
        ],
      });

      const plan = await planLearningPath({
        studentId: "stu-102",
        courseGoal: "Master recursion",
        currentProgress: { weakTopics: ["recursion"] },
      }, { dataDir } as any);
      const plannedPath = (plan.details as any).education.path;

      const result = await assessLearning({
        studentId: "stu-102",
        pathId: plannedPath.pathId,
        evidence: [
          { type: "practice", topic: "recursion", score: 0.82, maxScore: 1 },
          { type: "qa", topic: "recursion", correct: true },
          { type: "code", topic: "base cases", passed: false, errorPattern: "missing base case" },
        ],
      }, {
        dataDir,
        bus,
        agentId: "hana",
        sessionPath: "/agents/hana/sessions/assessment.jsonl",
      } as any);

      const education = (result.details as any).education;
      expect(education.status).toBe("learning_assessed");
      expect(education.assessment.studentId).toBe("stu-102");
      expect(education.assessment.masteryUpdates).toContainEqual(expect.objectContaining({
        topic: "recursion",
        mastery: expect.any(Number),
      }));
      expect(education.assessment.errorPatterns).toContain("missing base case");
      expect(education.path.status).toBe("in_progress");
      expect(education.path.steps.some((step) => step.status === "completed")).toBe(true);

      const assessmentPath = path.join(dataDir, "students", "stu-102", "assessments", `${education.assessment.assessmentId}.json`);
      expect(fs.existsSync(assessmentPath)).toBe(true);
      const savedProfile = readStudentProfile(dataDir, "stu-102").current;
      const mastery = savedProfile.dimensions.find((dimension) => dimension.key === "mastery");
      const weaknesses = savedProfile.dimensions.find((dimension) => dimension.key === "weaknesses");
      const errorPatterns = savedProfile.dimensions.find((dimension) => dimension.key === "error_patterns");
      expect(mastery.values.some((value) => value.startsWith("recursion:"))).toBe(true);
      expect(mastery.values).not.toContain("recursion: 0.35");
      expect(weaknesses.values).toContain("missing base case");
      expect(errorPatterns.values).toContain("missing base case");

      const savedPath = JSON.parse(fs.readFileSync(path.join(dataDir, "students", "stu-102", "paths", `${plannedPath.pathId}.json`), "utf-8"));
      expect(savedPath.current.status).toBe("in_progress");
      expect(savedPath.snapshots.length).toBeGreaterThanOrEqual(2);
      expect(events).toEqual([{
        sessionPath: "/agents/hana/sessions/assessment.jsonl",
        event: expect.objectContaining({
          type: EDUCATION_ASSESSMENT_DONE,
          studentId: "stu-102",
          agentId: "hana",
          assessment: expect.objectContaining({ assessmentId: education.assessment.assessmentId }),
          path: expect.objectContaining({ pathId: plannedPath.pathId }),
        }),
      }]);
    } finally {
      fs.rmSync(dataDir, { recursive: true, force: true });
    }
  });

  it("creates an audited v2 profile projection when assessment is the first education signal", async () => {
    const dataDir = fs.mkdtempSync(path.join(os.tmpdir(), "hana-education-learning-"));

    try {
      await assessLearning({
        studentId: "self",
        evidence: [
          { type: "practice", topic: "TypeScript", score: 0.4, maxScore: 1, errorPattern: "confuses interface and type alias" },
        ],
      }, { dataDir } as any);

      const savedProfile = readStudentProfile(dataDir, "self").current;
      expect(savedProfile).toMatchObject({
        schemaVersion: 2,
        studentId: "self",
        projection: expect.objectContaining({
          kind: "education_profile_projection",
          source: "hana_memory",
        }),
      });
      expect(savedProfile.dimensions.map((dimension) => dimension.key)).toEqual([
        "goals",
        "subjects",
        "knowledge_base",
        "mastery",
        "weaknesses",
        "error_patterns",
        "cognitive_style",
        "preferences",
      ]);
      expect(savedProfile.dimensions.find((dimension) => dimension.key === "weaknesses").values)
        .toContain("confuses interface and type alias");
      expect(savedProfile.dimensions.find((dimension) => dimension.key === "error_patterns").values)
        .toContain("confuses interface and type alias");
    } finally {
      fs.rmSync(dataDir, { recursive: true, force: true });
    }
  });

  it("preserves legacy v1 strengths by migrating them into the knowledge base dimension", async () => {
    const dataDir = fs.mkdtempSync(path.join(os.tmpdir(), "hana-education-learning-"));

    try {
      writeStudentProfile(dataDir, {
        schemaVersion: 1,
        studentId: "stu-legacy",
        updatedAt: "2026-06-11T00:00:00.000Z",
        dimensions: [
          { key: "strengths", values: ["syntax practice"], evidence: ["finishes syntax drills"], updatedAt: "2026-06-11T00:00:00.000Z" },
          { key: "mastery", values: ["TypeScript: 0.3"], evidence: [], updatedAt: "2026-06-11T00:00:00.000Z" },
        ],
      });

      await assessLearning({
        studentId: "stu-legacy",
        evidence: [
          { type: "practice", topic: "TypeScript", score: 0.6, maxScore: 1 },
        ],
      }, { dataDir } as any);

      const savedProfile = readStudentProfile(dataDir, "stu-legacy").current;
      expect(savedProfile.dimensions.map((dimension) => dimension.key)).toEqual([
        "goals",
        "subjects",
        "knowledge_base",
        "mastery",
        "weaknesses",
        "error_patterns",
        "cognitive_style",
        "preferences",
      ]);
      const knowledgeBase = savedProfile.dimensions.find((dimension) => dimension.key === "knowledge_base");
      expect(knowledgeBase.values).toContain("syntax practice");
      expect(knowledgeBase.evidence).toEqual(expect.arrayContaining(["finishes syntax drills"]));
      expect(knowledgeBase.sourceRefs).toEqual(expect.arrayContaining([
        { kind: "legacy_dimension", source: "strengths" },
      ]));
    } finally {
      fs.rmSync(dataDir, { recursive: true, force: true });
    }
  });

  it("redacts and caps assessment-derived profile evidence", async () => {
    const dataDir = fs.mkdtempSync(path.join(os.tmpdir(), "hana-education-learning-"));
    const sensitivePattern = "password=abcdefghijklmnopqrstuvwxyz";
    const longPattern = `${sensitivePattern} ${"x".repeat(400)}`;

    try {
      await assessLearning({
        studentId: "stu-redact",
        evidence: [
          { type: "practice", topic: "security", score: 0.2, maxScore: 1, errorPattern: longPattern },
        ],
      }, { dataDir } as any);

      const savedProfile = readStudentProfile(dataDir, "stu-redact").current;
      const weaknesses = savedProfile.dimensions.find((dimension) => dimension.key === "weaknesses");
      const errorPatterns = savedProfile.dimensions.find((dimension) => dimension.key === "error_patterns");
      expect(JSON.stringify(weaknesses.evidence)).not.toContain(sensitivePattern);
      expect(JSON.stringify(errorPatterns.evidence)).not.toContain(sensitivePattern);
      expect(weaknesses.evidence[0]).toContain("[REDACTED]");
      expect(errorPatterns.evidence[0].length).toBeLessThanOrEqual(280);
    } finally {
      fs.rmSync(dataDir, { recursive: true, force: true });
    }
  });

  it("rejects unsafe path ids before mutating profile or assessment state", async () => {
    const dataDir = fs.mkdtempSync(path.join(os.tmpdir(), "hana-education-learning-"));

    try {
      writeStudentProfile(dataDir, {
        schemaVersion: 1,
        studentId: "stu-safe",
        updatedAt: "2026-06-11T00:00:00.000Z",
        dimensions: [
          { key: "mastery", values: ["recursion: 0.35"], evidence: [], updatedAt: "2026-06-11T00:00:00.000Z" },
        ],
      });
      const before = readStudentProfile(dataDir, "stu-safe");

      await expect(assessLearning({
        studentId: "stu-safe",
        pathId: "../escape",
        evidence: [{ topic: "recursion", score: 1, maxScore: 1 }],
      }, { dataDir } as any)).rejects.toThrow("pathId must be a safe path segment");

      expect(readStudentProfile(dataDir, "stu-safe")).toEqual(before);
      expect(fs.existsSync(path.join(dataDir, "students", "stu-safe", "assessments"))).toBe(false);
    } finally {
      fs.rmSync(dataDir, { recursive: true, force: true });
    }
  });
});
