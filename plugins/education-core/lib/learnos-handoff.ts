export type LearnOSHandoffEdge = {
  from: string;
  to: string;
  reason: string;
};

export function deriveHandoffEdges(input: {
  route?: string;
  offer?: { allowed?: boolean; reasonCode?: string } | null;
  practiceFailed?: boolean;
  probe?: any;
  profileWrite?: { status?: string } | null;
  review?: any;
}): LearnOSHandoffEdge[] {
  const edges: LearnOSHandoffEdge[] = [];
  if (input.offer?.allowed === true && input.offer.reasonCode === "path_requires_resource") {
    edges.push({ from: "path", to: "resource_offer", reason: "路径节点需要资源支撑" });
  }
  if (input.offer?.allowed === true && input.offer.reasonCode === "practice_failed") {
    edges.push({ from: "assessment", to: "resource_offer", reason: "练习失败信号触发资源建议" });
  }
  if (input.practiceFailed === true && input.probe) {
    edges.push({ from: "assessment", to: "misconception_probe", reason: "练习失败进入错因探测" });
  }
  if (input.profileWrite?.status === "stable" || input.profileWrite?.status === "confirmed") {
    edges.push({ from: "profile_candidate", to: "profile", reason: "证据充分，画像候选升级" });
  }
  if (input.route === "resource_choice" && input.review) {
    edges.push({ from: "resource_generation", to: "adversarial_review", reason: "资源候选进入对抗审查" });
  }
  return edges;
}
