import { describe, expect, it } from "vitest";
import { deriveHandoffEdges } from "../plugins/education-core/lib/learnos-handoff.ts";

describe("LearnOS handoff edges", () => {
  it("records path to resource offer handoff when the path requires a resource", () => {
    expect(deriveHandoffEdges({
      route: "turn",
      offer: { allowed: true, reasonCode: "path_requires_resource" },
    })).toEqual([
      { from: "path", to: "resource_offer", reason: "路径节点需要资源支撑" },
    ]);
  });

  it("records assessment to resource offer handoff when practice failed", () => {
    expect(deriveHandoffEdges({
      route: "turn",
      offer: { allowed: true, reasonCode: "practice_failed" },
    })).toEqual([
      { from: "assessment", to: "resource_offer", reason: "练习失败信号触发资源建议" },
    ]);
  });

  it("records assessment to misconception probe handoff when practice failed and a probe exists", () => {
    expect(deriveHandoffEdges({
      route: "turn",
      practiceFailed: true,
      probe: { specId: "misconception_probe" },
    })).toEqual([
      { from: "assessment", to: "misconception_probe", reason: "练习失败进入错因探测" },
    ]);
  });

  it("records profile candidate promotion when evidence is stable or confirmed", () => {
    expect(deriveHandoffEdges({
      route: "turn",
      profileWrite: { status: "stable" },
    })).toEqual([
      { from: "profile_candidate", to: "profile", reason: "证据充分，画像候选升级" },
    ]);
    expect(deriveHandoffEdges({
      route: "turn",
      profileWrite: { status: "confirmed" },
    })).toEqual([
      { from: "profile_candidate", to: "profile", reason: "证据充分，画像候选升级" },
    ]);
  });

  it("records resource generation to adversarial review handoff for resource choices with review", () => {
    expect(deriveHandoffEdges({
      route: "resource_choice",
      review: { status: "pass" },
    })).toEqual([
      { from: "resource_generation", to: "adversarial_review", reason: "资源候选进入对抗审查" },
    ]);
  });

  it("returns no handoff edges when no handoff signals are present", () => {
    expect(deriveHandoffEdges({
      route: "turn",
      offer: { allowed: false, reasonCode: "insufficient_signal" },
      profileWrite: { status: "candidate" },
      practiceFailed: false,
      probe: null,
    })).toEqual([]);
  });
});
