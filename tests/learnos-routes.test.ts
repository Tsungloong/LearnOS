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
