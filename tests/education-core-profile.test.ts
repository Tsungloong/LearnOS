import fs from "fs";
import os from "os";
import path from "path";
import Database from "better-sqlite3";
import { describe, expect, it, vi } from "vitest";
import { EventBus } from "../hub/event-bus.ts";
import { Hub } from "../hub/index.ts";
import { FactStore } from "../lib/memory/fact-store.ts";
import { readPinnedMemoryItems } from "../lib/memory/pinned-memory-store.ts";
import { EDUCATION_PROFILE_UPDATED } from "../plugins/education-core/lib/event-topics.ts";
import { execute as analyzeStudentProfile } from "../plugins/education-core/tools/analyze-student-profile.ts";

describe("education-core student profile analysis", () => {
  it("extracts the audited eight profile dimensions, persists projection JSON, and keeps long-term memory behind confirmation", async () => {
    const dataDir = fs.mkdtempSync(path.join(os.tmpdir(), "hana-education-profile-"));
    const bus = new EventBus();
    const memoryWrite = vi.fn(async () => ({ ok: true, factsAdded: 2, pinsAdded: 1 }));
    const events: any[] = [];
    bus.handle("agent:memory-write", memoryWrite);
    bus.subscribe((event, sessionPath) => events.push({ event, sessionPath }), { types: [EDUCATION_PROFILE_UPDATED] });

    try {
      const result = await analyzeStudentProfile({
        studentId: "stu-001",
        conversationText: [
          "学生正在学 TypeScript 函数，目标是通过数据结构课程。",
          "TA 喜欢用例子理解概念，偏好中文解释。",
          "最近递归和复杂度分析容易错，但编程练习完成度较高。",
        ].join("\n"),
        summary: "学习者目标：数据结构课程；偏好：例子驱动；薄弱点：递归、复杂度。",
        assessmentResult: {
          subject: "computer-science",
          mastery: { TypeScript: 0.7, recursion: 0.35 },
          errorPatterns: ["base case missing", "Big-O confusion"],
        },
      }, {
        pluginId: "education-core",
        dataDir,
        bus,
        agentId: "hana",
        sessionPath: "/agents/hana/sessions/demo.jsonl",
      } as any);

      const profile = (result.details as any).education.profile;
      expect(profile.studentId).toBe("stu-001");
      expect(profile.projection).toMatchObject({
        kind: "education_profile_projection",
        source: "hana_memory",
      });
      expect(profile.confidence).toEqual(expect.any(Number));
      expect(profile.sourceRefs).toEqual(expect.arrayContaining([
        expect.objectContaining({ kind: "conversation" }),
        expect.objectContaining({ kind: "summary" }),
        expect.objectContaining({ kind: "assessment" }),
      ]));
      expect(profile.dimensions.map((item) => item.key)).toEqual([
        "goals",
        "subjects",
        "knowledge_base",
        "mastery",
        "weaknesses",
        "error_patterns",
        "cognitive_style",
        "preferences",
      ]);
      for (const item of profile.dimensions) {
        expect(item).toMatchObject({
          key: expect.any(String),
          values: expect.any(Array),
          evidence: expect.any(Array),
          confidence: expect.any(Number),
          sourceRefs: expect.any(Array),
          status: expect.stringMatching(/^(observed|stable|needs_review)$/),
          updatedAt: expect.any(String),
        });
      }
      expect((result.details as any).education.factSummaries.length).toBeGreaterThanOrEqual(2);
      expect((result.details as any).education.pinCandidates.length).toBeGreaterThanOrEqual(1);
      expect((result.details as any).education.memoryFacts).toEqual(expect.arrayContaining([
        expect.objectContaining({
          fact: expect.stringContaining("stu-001"),
          tags: expect.arrayContaining([
            "education",
            "education.profile",
            "student:stu-001",
            "dimension:weaknesses",
          ]),
        }),
      ]));

      const profilePath = path.join(dataDir, "students", "stu-001", "profile.json");
      const saved = JSON.parse(fs.readFileSync(profilePath, "utf-8"));
      expect(saved.current.studentId).toBe("stu-001");
      expect(saved.snapshots).toHaveLength(1);

      expect(memoryWrite).not.toHaveBeenCalled();
      expect((result.details as any).education.memorySync).toMatchObject({
        skipped: true,
        reason: "education_profile_projection_only",
        memoryPolicy: "profile_projection",
      });
      expect(events).toEqual([{
        sessionPath: "/agents/hana/sessions/demo.jsonl",
        event: expect.objectContaining({
          type: EDUCATION_PROFILE_UPDATED,
          studentId: "stu-001",
          agentId: "hana",
          profile: expect.objectContaining({ studentId: "stu-001" }),
          pinCandidates: expect.any(Array),
          memoryFacts: expect.any(Array),
        }),
      }]);
    } finally {
      fs.rmSync(dataDir, { recursive: true, force: true });
    }
  });

  it("writes long-term memory only after explicit confirmation", async () => {
    const dataDir = fs.mkdtempSync(path.join(os.tmpdir(), "hana-education-profile-"));
    const bus = new EventBus();
    const memoryWrite = vi.fn(async () => ({ ok: true, factsAdded: 2, pinsAdded: 1 }));
    bus.handle("agent:memory-write", memoryWrite);

    try {
      const result = await analyzeStudentProfile({
        studentId: "stu-confirmed",
        summary: "学习者目标是掌握数据结构，递归薄弱，偏好例子驱动。",
        memoryPolicy: "confirm_long_term",
        memoryConfirmed: true,
      }, {
        pluginId: "education-core",
        dataDir,
        bus,
        agentId: "hana",
        sessionPath: "/agents/hana/sessions/demo.jsonl",
      } as any);

      expect(memoryWrite).toHaveBeenCalledWith(expect.objectContaining({
        agentId: "hana",
        sessionPath: "/agents/hana/sessions/demo.jsonl",
        facts: expect.arrayContaining([
          expect.objectContaining({
            tags: expect.arrayContaining(["education.profile"]),
          }),
        ]),
      }));
      expect((result.details as any).education.memorySync).toMatchObject({ ok: true });
      expect((result.details as any).education.memoryPolicy).toBe("confirm_long_term");
    } finally {
      fs.rmSync(dataDir, { recursive: true, force: true });
    }
  });

  it("rejects unsafe student ids before profile persistence", async () => {
    const dataDir = fs.mkdtempSync(path.join(os.tmpdir(), "hana-education-profile-"));
    try {
      await expect(analyzeStudentProfile({
        studentId: "../escape",
        summary: "unsafe path attempt",
      }, {
        pluginId: "education-core",
        dataDir,
        bus: new EventBus(),
        agentId: "hana",
      } as any)).rejects.toThrow("studentId must be a safe path segment");
      expect(fs.existsSync(path.join(dataDir, "escape", "profile.json"))).toBe(false);
    } finally {
      fs.rmSync(dataDir, { recursive: true, force: true });
    }
  });

  it("redacts sensitive evidence before writing profile snapshots", async () => {
    const dataDir = fs.mkdtempSync(path.join(os.tmpdir(), "hana-education-profile-"));
    const bus = new EventBus();
    bus.handle("agent:memory-write", async () => ({ ok: true }));

    try {
      await analyzeStudentProfile({
        studentId: "stu-secret",
        summary: "student shared password=abcdefghijklmnopqrstuvwxyz while studying recursion",
      }, {
        pluginId: "education-core",
        dataDir,
        bus,
        agentId: "hana",
        sessionPath: "/agents/hana/sessions/demo.jsonl",
      } as any);

      const saved = fs.readFileSync(path.join(dataDir, "students", "stu-secret", "profile.json"), "utf-8");
      expect(saved).not.toContain("password=abcdefghijklmnopqrstuvwxyz");
      expect(saved).toContain("[REDACTED]");
    } finally {
      fs.rmSync(dataDir, { recursive: true, force: true });
    }
  });
});

describe("agent memory write bus handler", () => {
  it("writes education facts to FactStore and pin candidates through the existing pinned store", async () => {
    const root = fs.mkdtempSync(path.join(os.tmpdir(), "hana-education-memory-"));
    const agentDir = path.join(root, "agents", "hana");
    fs.mkdirSync(path.join(agentDir, "memory"), { recursive: true });
    const factStore = new FactStore(path.join(agentDir, "memory", "facts.db"), { Database });
    const engine = {
      agents: new Map(),
      agentsDir: path.join(root, "agents"),
      channelsDir: null,
      providerRegistry: {
        getCredentials: vi.fn(() => ({})),
        getModelsByType: vi.fn(() => []),
        getAllModelsByType: vi.fn(() => []),
        getMediaProviders: vi.fn(() => []),
      },
      setHubCallbacks: vi.fn(),
      setEventBus: vi.fn(),
      getAgent: vi.fn(() => ({ id: "hana", agentDir, factStore })),
      agentIdFromSessionPath: vi.fn((sessionPath) => path.relative(path.join(root, "agents"), sessionPath).split(path.sep)[0]),
      listAgents: vi.fn(() => []),
      listSessions: vi.fn(async () => []),
      isSessionStreaming: vi.fn(() => false),
      promptSession: vi.fn(async () => {}),
      abortSession: vi.fn(async () => true),
      dispose: vi.fn(async () => {}),
    };
    const hub = new Hub({ engine } as any);

    try {
      const sessionPath = path.join(root, "agents", "hana", "sessions", "demo.jsonl");
      fs.mkdirSync(path.dirname(sessionPath), { recursive: true });
      const profileResult = await analyzeStudentProfile({
        studentId: "stu-001",
        summary: "学习者目标是掌握数据结构，递归和复杂度薄弱，偏好例子驱动讲解。",
        assessmentResult: {
          mastery: { recursion: 0.35 },
          errorPatterns: ["base case missing"],
        },
        memoryPolicy: "confirm_long_term",
        memoryConfirmed: true,
      }, {
        dataDir: root,
        bus: hub.eventBus,
        agentId: "hana",
        sessionPath,
      } as any);

      expect((profileResult.details as any).education.memorySync).toMatchObject({ ok: true });
      const dimensionFacts = factStore.searchByTags(["education.profile", "dimension:weaknesses", "schema:education-profile-v2"], undefined, 10);
      expect(dimensionFacts).toEqual(expect.arrayContaining([
        expect.objectContaining({
          fact: expect.stringContaining("stu-001"),
          tags: expect.arrayContaining([
            "education",
            "education.profile",
            "student:stu-001",
            "dimension:weaknesses",
            "schema:education-profile-v2",
          ]),
          session_id: sessionPath,
        }),
      ]));

      const result = await hub.eventBus.request("agent:memory-write", {
        agentId: "hana",
        sessionPath,
        facts: [
          {
            fact: "student stu-001 spoofed session attribution",
            tags: ["education", "student:stu-001"],
            session_id: path.join(root, "agents", "other", "sessions", "spoof.jsonl"),
          },
          { fact: "学生 stu-001 目标是掌握数据结构。", tags: ["education", "student:stu-001"] },
        ],
        pins: ["学生 stu-001 需要重点跟踪递归基础。"],
      });

      expect(result).toMatchObject({ ok: true, factsAdded: 2, pinsAdded: 1 });
      expect(factStore.getBySession(sessionPath).map((row) => row.fact)).toContain("student stu-001 spoofed session attribution");
      expect(factStore.getBySession(path.join(root, "agents", "other", "sessions", "spoof.jsonl")).map((row) => row.fact)).toHaveLength(0);
      expect(factStore.searchFullText("数据结构", 10).map((row) => row.fact))
        .toContain("学生 stu-001 目标是掌握数据结构。");
      expect(readPinnedMemoryItems(agentDir).map((item) => item.content)).toContain("学生 stu-001 需要重点跟踪递归基础。");
    } finally {
      factStore.close();
      fs.rmSync(root, { recursive: true, force: true });
    }
  });

  it("rejects cross-agent session attribution and redacts pinned secrets", async () => {
    const root = fs.mkdtempSync(path.join(os.tmpdir(), "hana-education-memory-"));
    const agentDir = path.join(root, "agents", "hana");
    fs.mkdirSync(path.join(agentDir, "memory"), { recursive: true });
    const factStore = new FactStore(path.join(agentDir, "memory", "facts.db"), { Database });
    const engine = {
      agents: new Map(),
      agentsDir: path.join(root, "agents"),
      channelsDir: null,
      providerRegistry: {
        getCredentials: vi.fn(() => ({})),
        getModelsByType: vi.fn(() => []),
        getAllModelsByType: vi.fn(() => []),
        getMediaProviders: vi.fn(() => []),
      },
      setHubCallbacks: vi.fn(),
      setEventBus: vi.fn(),
      getAgent: vi.fn(() => ({ id: "hana", agentDir, factStore })),
      agentIdFromSessionPath: vi.fn((sessionPath) => path.relative(path.join(root, "agents"), sessionPath).split(path.sep)[0]),
      listAgents: vi.fn(() => []),
      listSessions: vi.fn(async () => []),
      isSessionStreaming: vi.fn(() => false),
      promptSession: vi.fn(async () => {}),
      abortSession: vi.fn(async () => true),
      dispose: vi.fn(async () => {}),
    };
    const hub = new Hub({ engine } as any);

    try {
      await expect(hub.eventBus.request("agent:memory-write", {
        agentId: "hana",
        facts: [{ fact: "should not write", tags: [] }],
      })).rejects.toThrow("Invalid session path");

      await expect(hub.eventBus.request("agent:memory-write", {
        agentId: "hana",
        sessionPath: path.join(root, "agents", "other", "sessions", "demo.jsonl"),
        facts: [{ fact: "should not write", tags: [] }],
      })).rejects.toThrow("session agent mismatch");

      const result = await hub.eventBus.request("agent:memory-write", {
        agentId: "hana",
        sessionPath: path.join(root, "agents", "hana", "sessions", "demo.jsonl"),
        pins: ["学生口令 password=abcdefghijklmnopqrstuvwxyz"],
      });

      expect(result.warnings).toContain("pin_pii_redacted");
      expect(readPinnedMemoryItems(agentDir).map((item) => item.content)).toContain("学生口令 [REDACTED]");
    } finally {
      factStore.close();
      fs.rmSync(root, { recursive: true, force: true });
    }
  });
});
