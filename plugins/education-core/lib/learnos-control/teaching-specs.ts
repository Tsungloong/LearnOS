import type { TeachingSpec, TeachingSpecId } from "./types.ts";

const TEACHING_SPECS: Record<TeachingSpecId, TeachingSpec> = {
  turn_observation: {
    id: "turn_observation",
    label: "教学观察",
    description: "为当前学生话语生成一句旁路教学观察，不污染主上下文。",
    mayWriteProfile: false,
    mayAdjustPath: false,
    mayOfferResources: false,
    mayInvokeWorkflow: false,
    frontendProjection: "bubble_observation",
  },
  profile_candidate: {
    id: "profile_candidate",
    label: "画像候选",
    description: "根据学习证据生成候选画像维度，不能单轮写成稳定画像。",
    mayWriteProfile: true,
    mayAdjustPath: false,
    mayOfferResources: false,
    mayInvokeWorkflow: false,
    frontendProjection: "profile_panel",
  },
  resource_offer: {
    id: "resource_offer",
    label: "资源建议",
    description: "只在连续困惑、练习失败、明确索要或路径需要时给出轻量选择。",
    mayWriteProfile: false,
    mayAdjustPath: false,
    mayOfferResources: true,
    mayInvokeWorkflow: false,
    frontendProjection: "resource_offer",
  },
  resource_generation: {
    id: "resource_generation",
    label: "资源生成",
    description: "在用户选择后调用多智能体生成个性化学习资源。",
    mayWriteProfile: false,
    mayAdjustPath: false,
    mayOfferResources: true,
    mayInvokeWorkflow: true,
    frontendProjection: "resource_card",
  },
  adversarial_review: {
    id: "adversarial_review",
    label: "对抗审查",
    description: "检查课程依据、画像适配、难度、幻觉风险和过度推送。",
    mayWriteProfile: false,
    mayAdjustPath: false,
    mayOfferResources: false,
    mayInvokeWorkflow: true,
    frontendProjection: "review_drawer",
  },
  assessment_update: {
    id: "assessment_update",
    label: "学习评估",
    description: "根据练习和反馈更新掌握度、错因和形成性评价。",
    mayWriteProfile: true,
    mayAdjustPath: false,
    mayOfferResources: false,
    mayInvokeWorkflow: false,
    frontendProjection: "assessment_panel",
  },
  path_adjustment: {
    id: "path_adjustment",
    label: "路径调整",
    description: "根据画像、评估和路径节点生成下一步学习建议。",
    mayWriteProfile: false,
    mayAdjustPath: true,
    mayOfferResources: false,
    mayInvokeWorkflow: false,
    frontendProjection: "path_panel",
  },
  misconception_probe: {
    id: "misconception_probe",
    label: "错因探测",
    description: "练习失败后引导学生定位错误原因，不直接给答案。",
    mayWriteProfile: false,
    mayAdjustPath: false,
    mayOfferResources: false,
    mayInvokeWorkflow: false,
    frontendProjection: "probe_prompt",
  },
};

export function listTeachingSpecs(): TeachingSpec[] {
  return Object.values(TEACHING_SPECS).map((spec) => ({ ...spec }));
}

export function getTeachingSpec(id: TeachingSpecId): TeachingSpec {
  return { ...TEACHING_SPECS[id] };
}
