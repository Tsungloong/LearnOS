import { describe, expect, it } from "vitest";
import { Hono } from "hono";
import registerLearnOSRoutes from "../plugins/education-core/routes/learnos.ts";

describe("LearnOS P0 routes", () => {
  it("returns a controlled turn projection without generating resources", async () => {
    const app = new Hono();
    registerLearnOSRoutes(app, { pluginId: "education-core" });

    const res = await app.request("http://plugin/learnos/turn", {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify({
        studentId: "self",
        message: "我还是不懂 Q、K、V。",
        topic: "Transformer QKV",
        resourceGateMode: "strict_review",
        repeatedConfusionCount: 2,
        recentOfferCount: 0,
        evidenceCount: 2,
      }),
    });

    const data = await res.json();
    expect(res.status).toBe(200);
    expect(data.ok).toBe(true);
    expect(data.result.offer.allowed).toBe(true);
    expect(data.result.workflowRequest).toBeNull();
    expect(data.result.projection.resourceOffer.choices).toHaveLength(3);
  });

  it("returns current LearnOS state shell", async () => {
    const app = new Hono();
    registerLearnOSRoutes(app, { pluginId: "education-core" });

    const res = await app.request("http://plugin/learnos/state?studentId=self");
    const data = await res.json();

    expect(res.status).toBe(200);
    expect(data).toMatchObject({
      ok: true,
      studentId: "self",
      product: "LearnOS",
      p0: true,
    });
  });

  it("rejects resource generation when the LearnOS offer gate is not satisfied", async () => {
    const app = new Hono();
    registerLearnOSRoutes(app, { pluginId: "education-core" });

    const res = await app.request("http://plugin/learnos/resource-choice", {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify({
        studentId: "self",
        choiceId: "short_explanation",
        message: "我刚开始看 QKV。",
        topic: "Transformer QKV",
        resourceGateMode: "strict_review",
        repeatedConfusionCount: 0,
        recentOfferCount: 0,
        evidenceCount: 1,
      }),
    });
    const data = await res.json();

    expect(res.status).toBe(409);
    expect(data).toMatchObject({
      ok: false,
      error: "resource_gate_not_satisfied",
    });
  });

  it("keeps continue-dialogue as a non-generating user choice", async () => {
    const app = new Hono();
    registerLearnOSRoutes(app, { pluginId: "education-core" });

    const res = await app.request("http://plugin/learnos/resource-choice", {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify({
        studentId: "self",
        choiceId: "continue_dialogue",
        message: "我还是不懂 Q、K、V。",
        topic: "Transformer QKV",
        resourceGateMode: "strict_review",
        repeatedConfusionCount: 2,
        recentOfferCount: 0,
        evidenceCount: 2,
      }),
    });
    const data = await res.json();

    expect(res.status).toBe(200);
    expect(data).toMatchObject({
      ok: true,
      generated: false,
      result: {
        action: "continue_dialogue",
        collaborationSummary: "辅导智能体继续追问当前卡点，不生成额外资源。",
      },
    });
  });

  it("generates a reviewed lightweight resource after an allowed user choice", async () => {
    const app = new Hono();
    registerLearnOSRoutes(app, { pluginId: "education-core" });

    const res = await app.request("http://plugin/learnos/resource-choice", {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify({
        studentId: "self",
        choiceId: "micro_practice",
        message: "我还是不懂 Q、K、V。",
        topic: "Transformer QKV",
        resourceGateMode: "strict_review",
        repeatedConfusionCount: 2,
        recentOfferCount: 0,
        evidenceCount: 2,
        hasCourseSource: true,
      }),
    });
    const data = await res.json();

    expect(res.status).toBe(200);
    expect(data).toMatchObject({
      ok: true,
      generated: true,
      result: {
        action: "micro_practice",
        resource: {
          type: "micro_practice",
          title: "Transformer QKV 微练习",
        },
        review: {
          status: "pass",
        },
      },
    });
    expect(data.result.resource.items).toHaveLength(3);
    expect(data.result.collaborationSummary).toContain("练习智能体");
    expect(data.result.writeBoundary).toContain("学习会话");
  });

  it("attaches course source refs to generated resources", async () => {
    const app = new Hono();
    registerLearnOSRoutes(app, { pluginId: "education-core" });
    const sourceRefs = [
      {
        sourceId: "chapters-01-foundations-jian",
        filePath: "chapters/01-foundations/jian.md",
        title: "\u667a\u80fd\u4f53\u7b14\u8bb0",
        chapterId: "01-foundations",
        kind: "note",
        grounding: "note",
        excerpt: "\u5b66\u751f\u5e38\u628a\u667a\u80fd\u4f53\u7b49\u540c\u4e8e\u5355\u4e2a\u6a21\u578b\u3002",
        confidence: 1,
      },
    ];

    const res = await app.request("http://plugin/learnos/resource-choice", {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify({
        studentId: "self",
        choiceId: "micro_practice",
        message: "\u6211\u8fd8\u662f\u4e0d\u7406\u89e3\u667a\u80fd\u4f53\u3002",
        topic: "\u667a\u80fd\u4f53",
        resourceGateMode: "strict_review",
        repeatedConfusionCount: 2,
        recentOfferCount: 0,
        evidenceCount: 2,
        sourceRefs,
      }),
    });
    const data = await res.json();

    expect(res.status).toBe(200);
    expect(data.result.review.status).toBe("pass");
    expect(data.result.resource.sourceRefs).toEqual(sourceRefs);
  });

  it("downgrades general supplements instead of treating them as course-grounded", async () => {
    const app = new Hono();
    registerLearnOSRoutes(app, { pluginId: "education-core" });

    const res = await app.request("http://plugin/learnos/review", {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify({
        title: "Transformer QKV \u77ed\u8bb2\u89e3",
        matchesLearnerProfile: true,
        difficulty: "fit",
        hallucinationRisk: "low",
        overloadRisk: "low",
        sourceRefs: [
          {
            sourceId: "general-supplement",
            filePath: "",
            title: "Transformer QKV \u901a\u7528\u8865\u5145",
            chapterId: null,
            kind: "reference",
            grounding: "general_supplement",
            excerpt: "\u901a\u7528\u8865\u5145",
            confidence: 0.25,
          },
        ],
      }),
    });
    const data = await res.json();

    expect(res.status).toBe(200);
    expect(data.review.status).toBe("revise");
    expect(data.review.reasons.join(" ")).toContain("\u901a\u7528\u8865\u5145");
  });
});

describe("LearnOS sources in turn routes", () => {
  it("searches selected sourceIds and injects source context for the next turn", async () => {
    const fs = await import("node:fs");
    const os = await import("node:os");
    const path = await import("node:path");
    const { default: registerEducationSourcesRoutes } = await import("../plugins/education-core/routes/sources.ts");
    const dataDir = fs.mkdtempSync(path.join(os.tmpdir(), "learnos-turn-sources-"));
    const requests: any[] = [];
    const app = new Hono();
    const ctx = {
      pluginId: "education-core",
      dataDir,
      bus: {
        request: async (type: string, payload: any) => {
          requests.push({ type, payload });
          return { ok: true, registered: true };
        },
      },
    };
    registerEducationSourcesRoutes(app, ctx);
    registerLearnOSRoutes(app, ctx);

    try {
      const sourceRes = await app.request("http://plugin/sources", {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({
          studentId: "self",
          title: "Attention Notes",
          input: {
            kind: "inline_text",
            filename: "attention.md",
            mediaType: "text/markdown",
            content: "# Attention\nQuery key value attention connects tokens.",
          },
        }),
      });
      const sourceData = await sourceRes.json();
      expect(sourceRes.status).toBe(200);

      const turnRes = await app.request("http://plugin/learnos/turn", {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({
          studentId: "self",
          message: "Please explain query key value attention.",
          topic: "Attention",
          resourceGateMode: "strict_review",
          repeatedConfusionCount: 1,
          recentOfferCount: 0,
          evidenceCount: 2,
          sessionPath: "/sessions/learnos.jsonl",
          sourceIds: [sourceData.source.sourceId],
        }),
      });
      const turn = await turnRes.json();

      expect(turnRes.status).toBe(200);
      expect(turn.result.sourceContext).toMatchObject({
        sourceIds: [sourceData.source.sourceId],
        injected: true,
        refs: [
          expect.objectContaining({
            sourceId: sourceData.source.sourceId,
            title: "Attention Notes",
            locator: "# Attention",
          }),
        ],
      });
      expect(requests).toEqual([
        expect.objectContaining({
          type: "session:set-next-turn-context",
          payload: expect.objectContaining({
            sessionPath: "/sessions/learnos.jsonl",
            ownerPluginId: "education-core",
            kind: "learnos-source-context",
            context: expect.objectContaining({
              beforeUser: expect.objectContaining({
                label: "learnos-sources",
                text: expect.stringContaining("Attention Notes"),
              }),
            }),
          }),
        }),
      ]);
    } finally {
      fs.rmSync(dataDir, { recursive: true, force: true });
    }
  });
});

describe("LearnOS trace and replay routes", () => {
  it("records three turn traces and replays them with zero drift", async () => {
    const fs = await import("node:fs");
    const os = await import("node:os");
    const path = await import("node:path");
    const dataDir = fs.mkdtempSync(path.join(os.tmpdir(), "learnos-trace-routes-"));
    const app = new Hono();
    registerLearnOSRoutes(app, { pluginId: "education-core", dataDir });

    async function turn(body: Record<string, any>) {
      const res = await app.request("http://plugin/learnos/turn", {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({
          studentId: "self",
          message: "I am learning Transformer QKV.",
          topic: "Transformer QKV",
          resourceGateMode: "strict_review",
          repeatedConfusionCount: 0,
          recentOfferCount: 0,
          evidenceCount: 1,
          ...body,
        }),
      });
      expect(res.status).toBe(200);
      return res.json();
    }

    try {
      const first = await turn({});
      const second = await turn({ repeatedConfusionCount: 2, evidenceCount: 2 });
      const third = await turn({ explicitResourceRequest: true, evidenceCount: 2 });

      expect([first.trace, second.trace, third.trace]).toEqual([
        expect.objectContaining({ recorded: true, traceId: expect.stringMatching(/^ltr-/) }),
        expect.objectContaining({ recorded: true, traceId: expect.stringMatching(/^ltr-/) }),
        expect.objectContaining({ recorded: true, traceId: expect.stringMatching(/^ltr-/) }),
      ]);

      const traceRes = await app.request("http://plugin/learnos/trace?studentId=self&limit=10");
      const trace = await traceRes.json();
      expect(traceRes.status).toBe(200);
      expect(trace.total).toBe(3);
      expect(trace.entries).toHaveLength(3);
      expect(trace.entries.map((entry: any) => entry.reasonChain[0])).toEqual([
        "offer.reasonCode=insufficient_signal",
        "offer.reasonCode=repeated_confusion",
        "offer.reasonCode=explicit_request",
      ]);

      const replayRes = await app.request("http://plugin/learnos/replay", {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({ studentId: "self", limit: 10 }),
      });
      const replay = await replayRes.json();
      expect(replayRes.status).toBe(200);
      expect(replay.summary).toMatchObject({
        total: 3,
        drifted: 0,
        driftRate: 0,
      });
      expect(replay.rounds).toHaveLength(3);
      expect(replay.rounds.every((round: any) => round.diff.changed === false)).toBe(true);
    } finally {
      fs.rmSync(dataDir, { recursive: true, force: true });
    }
  });

  it("degrades trace recording to recorded false when ctx has no dataDir", async () => {
    const app = new Hono();
    registerLearnOSRoutes(app, { pluginId: "education-core" });

    const res = await app.request("http://plugin/learnos/turn", {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify({
        studentId: "self",
        message: "I am learning Transformer QKV.",
        topic: "Transformer QKV",
        resourceGateMode: "strict_review",
        repeatedConfusionCount: 0,
        recentOfferCount: 0,
        evidenceCount: 1,
      }),
    });
    const data = await res.json();

    expect(res.status).toBe(200);
    expect(data.trace).toEqual({ recorded: false });
  });

  it("records misconception probes and handoff edges for failed practice turns", async () => {
    const fs = await import("node:fs");
    const os = await import("node:os");
    const path = await import("node:path");
    const dataDir = fs.mkdtempSync(path.join(os.tmpdir(), "learnos-probe-routes-"));
    const app = new Hono();
    registerLearnOSRoutes(app, { pluginId: "education-core", dataDir });

    try {
      const res = await app.request("http://plugin/learnos/turn", {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({
          studentId: "self",
          message: "我这道练习失败了。",
          topic: "递归出口",
          resourceGateMode: "strict_review",
          repeatedConfusionCount: 0,
          recentOfferCount: 0,
          evidenceCount: 2,
          practiceFailed: true,
        }),
      });
      const data = await res.json();
      expect(res.status).toBe(200);
      expect(data.result.probe).toMatchObject({
        specId: "misconception_probe",
        confidence: expect.any(Number),
      });
      expect(data.trace).toMatchObject({ recorded: true });

      const traceRes = await app.request("http://plugin/learnos/trace?studentId=self&limit=1");
      const trace = await traceRes.json();
      expect(trace.entries).toHaveLength(1);
      expect(trace.entries[0].involvedSpecIds).toContain("misconception_probe");
      expect(trace.entries[0].decisionSnapshot.probe).toMatchObject({
        specId: "misconception_probe",
      });
      expect(trace.entries[0].handoff).toEqual(expect.arrayContaining([
        { from: "assessment", to: "misconception_probe", reason: "练习失败进入错因探测" },
      ]));
    } finally {
      fs.rmSync(dataDir, { recursive: true, force: true });
    }
  });
});
