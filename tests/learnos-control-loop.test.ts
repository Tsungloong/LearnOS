import { describe, expect, it } from "vitest";
import { runLearnOSTurn } from "../plugins/education-core/lib/learnos-control/dynamic-loop.ts";
import { projectTeachingTurn } from "../plugins/education-core/lib/learnos-control/event-projection.ts";
import { reviewResourceCandidate } from "../plugins/education-core/lib/learnos-control/review-rules.ts";

describe("LearnOS event projection and review", () => {
  it("projects controlled decisions into lightweight Chinese UI events", () => {
    const projection = projectTeachingTurn({
      observation: { text: "学生可能卡在前置概念与应用边界。", source: "rule", confidence: 0.72 },
      offer: {
        allowed: true,
        reasonCode: "repeated_confusion",
        summary: "学生在同一知识点上连续卡住，可以给出克制资源选择。",
        choices: [
          { id: "short_explanation", label: "看短讲解", description: "用一段短讲解补齐当前概念。" },
          { id: "micro_practice", label: "做微练习", description: "用 2-3 道小题检查是否真正理解。" },
          { id: "continue_dialogue", label: "继续对话", description: "暂不生成资源，继续用问答澄清。" },
        ],
      },
      collaborationSummary: "拆题智能体定位前置概念，对抗审查智能体检查难度。",
    });

    expect(projection).toMatchObject({
      bubble: {
        text: "学生可能卡在前置概念与应用边界。",
        tone: "calm",
      },
      resourceOffer: {
        visible: true,
        title: "可以换一种学习动作",
      },
      collaboration: {
        text: "拆题智能体定位前置概念，对抗审查智能体检查难度。",
      },
    });
    expect(projection.resourceOffer.choices).toHaveLength(3);
    expect(projection.probe).toEqual({ visible: false, text: "" });
  });

  it("projects misconception probes without changing the existing projection shape", () => {
    const projection = projectTeachingTurn({
      observation: { text: "学生练习失败。", source: "rule", confidence: 0.72 },
      offer: {
        allowed: false,
        reasonCode: "insufficient_signal",
        summary: "继续观察。",
        choices: [],
      },
      probe: {
        specId: "misconception_probe",
        prompt: "请回看刚才的解题过程，指出你认为哪一步开始偏离；只描述判断依据，不需要马上修正。",
        confidence: 0.66,
      },
    });

    expect(projection).toMatchObject({
      bubble: {
        tone: "calm",
      },
      resourceOffer: {
        visible: false,
      },
      collaboration: {
        text: expect.any(String),
      },
      probe: {
        visible: true,
        text: "请回看刚才的解题过程，指出你认为哪一步开始偏离；只描述判断依据，不需要马上修正。",
      },
    });
  });

  it("rejects resource candidates without course source or learner fit", () => {
    const review = reviewResourceCandidate({
      title: "Transformer 注意力讲解",
      hasCourseSource: false,
      matchesLearnerProfile: false,
      difficulty: "too_hard",
      hallucinationRisk: "medium",
      overloadRisk: "high",
    });

    expect(review.status).toBe("revise");
    expect(review.reasons).toEqual(expect.arrayContaining([
      "缺少课程资料来源，不能作为有依据的个性化资源。",
      "资源没有贴合当前学习画像。",
      "难度过高，可能扩大挫败感。",
      "存在中等幻觉风险，需要补来源或降级为讨论草稿。",
      "资源负荷过高，应该拆成更小学习动作。",
    ]));
    expect(review.writeBoundary).toBe("不允许写入稳定画像或路径，只能保留为待审资源草稿。");
  });

  it("passes review when resource has source, fit, and low risk", () => {
    const review = reviewResourceCandidate({
      title: "TypeScript 泛型微练习",
      hasCourseSource: true,
      matchesLearnerProfile: true,
      difficulty: "fit",
      hallucinationRisk: "low",
      overloadRisk: "low",
    });

    expect(review.status).toBe("pass");
    expect(review.reasons).toContain("资源通过课程来源和学习画像检查。");
    expect(review.writeBoundary).toBe("可以挂到学习会话；画像与路径写入仍需独立证据。");
  });
});

describe("LearnOS dynamic teaching loop", () => {
  it("keeps weak first-turn learning messages in observation mode", () => {
    const result = runLearnOSTurn({
      studentId: "self",
      message: "我刚开始看 Transformer，注意力有点抽象。",
      topic: "Transformer 注意力",
      resourceGateMode: "strict_review",
      repeatedConfusionCount: 0,
      recentOfferCount: 0,
      evidenceCount: 1,
      userConfirmedProfile: false,
    });

    expect(result.projection.bubble.text).toContain("Transformer 注意力");
    expect(result.offer.allowed).toBe(false);
    expect(result.profileWrite).toMatchObject({
      status: "candidate",
      reason: "single_conversation_evidence_stays_candidate",
    });
    expect(result.stateEvent).toMatchObject({
      type: "observation_created",
      level: "observe",
    });
  });

  it("offers resources after repeated confusion without invoking workflow yet", () => {
    const result = runLearnOSTurn({
      studentId: "self",
      message: "我还是不懂 Q、K、V 到底在干什么。",
      topic: "Transformer QKV",
      resourceGateMode: "strict_review",
      repeatedConfusionCount: 2,
      recentOfferCount: 0,
      evidenceCount: 2,
      userConfirmedProfile: false,
    });

    expect(result.offer.allowed).toBe(true);
    expect(result.offer.reasonCode).toBe("repeated_confusion");
    expect(result.workflowRequest).toBeNull();
    expect(result.stateEvent).toMatchObject({
      type: "resource_gate_suggested",
      level: "suggest",
    });
  });

  it("adds a misconception probe only when practice failed", () => {
    const failed = runLearnOSTurn({
      studentId: "self",
      message: "我这道练习做错了。",
      topic: "递归出口",
      resourceGateMode: "strict_review",
      repeatedConfusionCount: 0,
      recentOfferCount: 0,
      evidenceCount: 2,
      userConfirmedProfile: false,
      practiceFailed: true,
    });
    const normal = runLearnOSTurn({
      studentId: "self",
      message: "我在继续学习递归。",
      topic: "递归出口",
      resourceGateMode: "strict_review",
      repeatedConfusionCount: 0,
      recentOfferCount: 0,
      evidenceCount: 2,
      userConfirmedProfile: false,
      practiceFailed: false,
    });

    expect(failed.probe).toMatchObject({
      specId: "misconception_probe",
      confidence: expect.any(Number),
    });
    expect(failed.probe?.prompt).toContain("哪一步");
    expect(failed.probe?.prompt).not.toMatch(/答案|直接给/);
    expect(failed.projection.probe).toMatchObject({
      visible: true,
      text: failed.probe?.prompt,
    });
    expect(normal.probe).toBeNull();
    expect(normal.projection.probe).toEqual({ visible: false, text: "" });
  });
});
