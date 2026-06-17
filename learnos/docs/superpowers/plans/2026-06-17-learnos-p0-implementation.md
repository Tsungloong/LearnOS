# LearnOS P0 Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Build the LearnOS P0 competition slice: a Chinese-first, reviewable personalized learning loop with controlled teaching behavior, learner profile evidence, resource offers, multi-agent resource generation summaries, course workspace references, and an audit drawer.

**Architecture:** Add an isolated `learnos-control` layer inside `plugins/education-core` and route P0 behavior through that layer instead of deep-editing core runtime files. Keep the education state source in `education-core` profile/path/assessment/resource records plus sidecar events, and project backend decisions into lightweight frontend UI events.

**Tech Stack:** TypeScript, Hono plugin routes, Vitest, jsdom, existing `education-core` data access, existing workflow/subagent adapters, existing desk/workspace APIs, plain JS/CSS plugin page assets.

---

## Scope Check

This plan implements only P0 from `docs/superpowers/specs/2026-06-17-learnos-p0-design.md`.

Do not implement P1-P4 work in this plan:

- Full course builder backend.
- Full RAG or knowledge graph.
- Real video or animation generation.
- Mobile or mini-program apps.
- Class, homework, gradebook features.
- Full package name, installer, update-source migration.
- New LangGraph, Temporal, or other heavy workflow runtimes.

The P0 complexity is about 7/10 because it touches product shell, backend control logic, education state, and UI projection. Keep every task narrow and verifiable.

## File Structure

Create:

- `plugins/education-core/lib/learnos-control/types.ts`  
  Shared P0 contracts: teaching events, profile dimension states, resource offer decisions, review result shapes.

- `plugins/education-core/lib/learnos-control/teaching-specs.ts`  
  Registry of supported P0 teaching behaviors and their permissions.

- `plugins/education-core/lib/learnos-control/policy-gate.ts`  
  Hard gates for learning context, profile write level, resource offer eligibility, workflow eligibility.

- `plugins/education-core/lib/learnos-control/event-projection.ts`  
  Converts backend decisions and sidecar state into frontend-friendly Chinese display objects.

- `plugins/education-core/lib/learnos-control/review-rules.ts`  
  Deterministic review checks for resource/path/profile writes.

- `plugins/education-core/lib/learnos-control/state-writer.ts`  
  Writes P0 sidecar events and prepares state payloads without touching long-term persona memory.

- `plugins/education-core/lib/learnos-control/dynamic-loop.ts`  
  Orchestrates one controlled teaching turn from message/context into observation, profile candidate, resource offer, and optional workflow request.

- `plugins/education-core/routes/learnos.ts`  
  P0 API route: `/learnos/turn`, `/learnos/state`, `/learnos/resource-offer`, `/learnos/review`.

- `tests/learnos-control-policy.test.ts`  
  Unit tests for hard gates.

- `tests/learnos-control-loop.test.ts`  
  Unit tests for dynamic loop outputs and state write boundaries.

- `tests/learnos-routes.test.ts`  
  Route tests for the new LearnOS P0 endpoints.

- `tests/learnos-page-dom.test.ts`  
  DOM smoke tests for P0 shell wording, offers, audit drawer, and brand hiding.

Modify:

- `plugins/education-core/index.ts`  
  Register P0 route or any plugin lifecycle bridge only if needed by local route conventions.

- `plugins/education-core/routes/page.ts`  
  Change plugin page shell from education workbench/Hana wording to LearnOS P0 Chinese learning shell.

- `plugins/education-core/assets/education-page.js`  
  Add frontend calls for LearnOS P0 endpoints, render teaching observation, resource offer choices, collaboration summary, audit drawer, and about/license text.

- `plugins/education-core/assets/education-page.css`  
  Style LearnOS P0 shell, right-side review drawer, lightweight offer choices, and course workspace bands.

- `plugins/education-core/manifest.json`  
  Update product-visible plugin name/title to LearnOS wording while keeping internal plugin id `education-core`.

- `tests/education-core-page-dom.test.ts`  
  Adjust existing DOM tests if wording changes make old assertions obsolete.

Verification commands:

- `npm run typecheck`
- `npx vitest run tests/learnos-control-policy.test.ts tests/learnos-control-loop.test.ts tests/learnos-routes.test.ts tests/learnos-page-dom.test.ts`
- `npm run test:education`
- `npm run build:renderer`

Use browser verification after implementation:

- Start dev surface with the project’s normal dev command.
- Open the education plugin page in the in-app browser.
- Verify visible product text says LearnOS and Chinese content is not mojibake.
- Verify no visible HanaAgent/Hanako/GitHub/author/version appears outside About/Credits.

## Task 1: Contracts and Teaching Spec Registry

**Files:**
- Create: `plugins/education-core/lib/learnos-control/types.ts`
- Create: `plugins/education-core/lib/learnos-control/teaching-specs.ts`
- Test: `tests/learnos-control-policy.test.ts`

- [ ] **Step 1: Write failing tests for spec registry shape**

Create `tests/learnos-control-policy.test.ts` with:

```ts
import { describe, expect, it } from "vitest";
import { getTeachingSpec, listTeachingSpecs } from "../plugins/education-core/lib/learnos-control/teaching-specs.ts";

describe("LearnOS teaching spec registry", () => {
  it("defines the P0 teaching behaviors with hard permissions", () => {
    const specs = listTeachingSpecs();
    expect(specs.map((spec) => spec.id)).toEqual([
      "turn_observation",
      "profile_candidate",
      "resource_offer",
      "resource_generation",
      "adversarial_review",
      "assessment_update",
      "path_adjustment",
    ]);

    expect(getTeachingSpec("turn_observation")).toMatchObject({
      id: "turn_observation",
      mayWriteProfile: false,
      mayOfferResources: false,
      mayInvokeWorkflow: false,
      frontendProjection: "bubble_observation",
    });

    expect(getTeachingSpec("resource_generation")).toMatchObject({
      id: "resource_generation",
      mayWriteProfile: false,
      mayOfferResources: true,
      mayInvokeWorkflow: true,
      frontendProjection: "resource_card",
    });
  });
});
```

- [ ] **Step 2: Run the failing test**

Run:

```powershell
npx vitest run tests/learnos-control-policy.test.ts
```

Expected: fails because `learnos-control/teaching-specs.ts` does not exist.

- [ ] **Step 3: Add shared types**

Create `plugins/education-core/lib/learnos-control/types.ts`:

```ts
export type TeachingSpecId =
  | "turn_observation"
  | "profile_candidate"
  | "resource_offer"
  | "resource_generation"
  | "adversarial_review"
  | "assessment_update"
  | "path_adjustment";

export type FrontendProjection =
  | "bubble_observation"
  | "profile_panel"
  | "resource_offer"
  | "resource_card"
  | "review_drawer"
  | "assessment_panel"
  | "path_panel";

export type EvidenceStatus = "candidate" | "confirmed" | "stable";

export interface TeachingSpec {
  id: TeachingSpecId;
  label: string;
  description: string;
  mayWriteProfile: boolean;
  mayAdjustPath: boolean;
  mayOfferResources: boolean;
  mayInvokeWorkflow: boolean;
  frontendProjection: FrontendProjection;
}

export interface LearnerEvidence {
  source: "conversation" | "practice" | "resource_feedback" | "course_material" | "manual";
  text: string;
  confidence: number;
  status: EvidenceStatus;
}

export interface ResourceOfferChoice {
  id: "short_explanation" | "micro_practice" | "continue_dialogue";
  label: string;
  description: string;
}

export interface ResourceOfferDecision {
  allowed: boolean;
  reasonCode:
    | "explicit_request"
    | "repeated_confusion"
    | "practice_failed"
    | "path_requires_resource"
    | "insufficient_signal"
    | "cooldown_active"
    | "resource_gate_off";
  summary: string;
  choices: ResourceOfferChoice[];
}

export interface TeachingObservation {
  text: string;
  source: "rule" | "model" | "fallback";
  confidence: number;
}
```

- [ ] **Step 4: Add teaching spec registry**

Create `plugins/education-core/lib/learnos-control/teaching-specs.ts`:

```ts
import type { TeachingSpec, TeachingSpecId } from "./types.ts";

const TEACHING_SPECS: TeachingSpec[] = [
  {
    id: "turn_observation",
    label: "教学观察",
    description: "为当前学生话语生成一句旁路教学观察，不污染主上下文。",
    mayWriteProfile: false,
    mayAdjustPath: false,
    mayOfferResources: false,
    mayInvokeWorkflow: false,
    frontendProjection: "bubble_observation",
  },
  {
    id: "profile_candidate",
    label: "画像候选",
    description: "根据学习证据生成候选画像维度，不能单轮写成稳定画像。",
    mayWriteProfile: true,
    mayAdjustPath: false,
    mayOfferResources: false,
    mayInvokeWorkflow: false,
    frontendProjection: "profile_panel",
  },
  {
    id: "resource_offer",
    label: "资源建议",
    description: "只在连续困惑、练习失败、明确索要或路径需要时给出轻量选择。",
    mayWriteProfile: false,
    mayAdjustPath: false,
    mayOfferResources: true,
    mayInvokeWorkflow: false,
    frontendProjection: "resource_offer",
  },
  {
    id: "resource_generation",
    label: "资源生成",
    description: "在用户选择后调用多智能体生成个性化学习资源。",
    mayWriteProfile: false,
    mayAdjustPath: false,
    mayOfferResources: true,
    mayInvokeWorkflow: true,
    frontendProjection: "resource_card",
  },
  {
    id: "adversarial_review",
    label: "对抗审查",
    description: "检查课程依据、画像适配、难度、幻觉风险和过度推送。",
    mayWriteProfile: false,
    mayAdjustPath: false,
    mayOfferResources: false,
    mayInvokeWorkflow: true,
    frontendProjection: "review_drawer",
  },
  {
    id: "assessment_update",
    label: "学习评估",
    description: "根据练习和反馈更新掌握度、错因和形成性评价。",
    mayWriteProfile: true,
    mayAdjustPath: false,
    mayOfferResources: false,
    mayInvokeWorkflow: false,
    frontendProjection: "assessment_panel",
  },
  {
    id: "path_adjustment",
    label: "路径调整",
    description: "根据画像、评估和路径节点生成下一步学习建议。",
    mayWriteProfile: false,
    mayAdjustPath: true,
    mayOfferResources: false,
    mayInvokeWorkflow: false,
    frontendProjection: "path_panel",
  },
];

export function listTeachingSpecs(): TeachingSpec[] {
  return TEACHING_SPECS.map((spec) => ({ ...spec }));
}

export function getTeachingSpec(id: TeachingSpecId): TeachingSpec {
  const spec = TEACHING_SPECS.find((item) => item.id === id);
  if (!spec) throw new Error(`Unknown LearnOS teaching spec: ${id}`);
  return { ...spec };
}
```

- [ ] **Step 5: Run test to verify it passes**

Run:

```powershell
npx vitest run tests/learnos-control-policy.test.ts
```

Expected: PASS.

- [ ] **Step 6: Commit**

```powershell
git add plugins/education-core/lib/learnos-control/types.ts plugins/education-core/lib/learnos-control/teaching-specs.ts tests/learnos-control-policy.test.ts
git commit -m "feat(learnos): add teaching spec registry"
```

## Task 2: Policy Gate

**Files:**
- Create: `plugins/education-core/lib/learnos-control/policy-gate.ts`
- Modify: `tests/learnos-control-policy.test.ts`

- [ ] **Step 1: Add failing policy tests**

Append to `tests/learnos-control-policy.test.ts`:

```ts
import { decideProfileWrite, decideResourceOffer } from "../plugins/education-core/lib/learnos-control/policy-gate.ts";

describe("LearnOS policy gate", () => {
  it("keeps single-turn profile updates as candidates", () => {
    expect(decideProfileWrite({
      evidenceCount: 1,
      userConfirmed: false,
      source: "conversation",
    })).toEqual({
      allowed: true,
      status: "candidate",
      reason: "single_conversation_evidence_stays_candidate",
    });
  });

  it("allows stable profile writes only with confirmation or multiple evidence points", () => {
    expect(decideProfileWrite({
      evidenceCount: 3,
      userConfirmed: false,
      source: "practice",
    })).toMatchObject({
      allowed: true,
      status: "stable",
    });

    expect(decideProfileWrite({
      evidenceCount: 1,
      userConfirmed: true,
      source: "manual",
    })).toMatchObject({
      allowed: true,
      status: "confirmed",
    });
  });

  it("does not offer resources for weak first-turn signals", () => {
    expect(decideResourceOffer({
      resourceGateMode: "strict_review",
      explicitRequest: false,
      repeatedConfusionCount: 0,
      practiceFailed: false,
      pathRequiresResource: false,
      recentOfferCount: 0,
    })).toEqual({
      allowed: false,
      reasonCode: "insufficient_signal",
      summary: "继续对话观察，不打断学习过程。",
      choices: [],
    });
  });

  it("offers two or three choices after repeated confusion", () => {
    const decision = decideResourceOffer({
      resourceGateMode: "strict_review",
      explicitRequest: false,
      repeatedConfusionCount: 2,
      practiceFailed: false,
      pathRequiresResource: false,
      recentOfferCount: 0,
    });

    expect(decision.allowed).toBe(true);
    expect(decision.reasonCode).toBe("repeated_confusion");
    expect(decision.choices.map((choice) => choice.id)).toEqual([
      "short_explanation",
      "micro_practice",
      "continue_dialogue",
    ]);
  });
});
```

- [ ] **Step 2: Run failing tests**

Run:

```powershell
npx vitest run tests/learnos-control-policy.test.ts
```

Expected: fails because `policy-gate.ts` does not exist.

- [ ] **Step 3: Implement policy gate**

Create `plugins/education-core/lib/learnos-control/policy-gate.ts`:

```ts
import type { EvidenceStatus, ResourceOfferDecision } from "./types.ts";

export type ResourceGateMode = "off" | "manual" | "strict_review" | "test_mode";

export interface ProfileWriteInput {
  evidenceCount: number;
  userConfirmed: boolean;
  source: "conversation" | "practice" | "resource_feedback" | "course_material" | "manual";
}

export interface ProfileWriteDecision {
  allowed: boolean;
  status: EvidenceStatus;
  reason: string;
}

export interface ResourceOfferInput {
  resourceGateMode: ResourceGateMode;
  explicitRequest: boolean;
  repeatedConfusionCount: number;
  practiceFailed: boolean;
  pathRequiresResource: boolean;
  recentOfferCount: number;
}

const DEFAULT_CHOICES = [
  {
    id: "short_explanation" as const,
    label: "看短讲解",
    description: "用一段短讲解补齐当前概念。",
  },
  {
    id: "micro_practice" as const,
    label: "做微练习",
    description: "用 2-3 道小题检查是否真正理解。",
  },
  {
    id: "continue_dialogue" as const,
    label: "继续对话",
    description: "暂不生成资源，继续用问答澄清。",
  },
];

export function decideProfileWrite(input: ProfileWriteInput): ProfileWriteDecision {
  if (input.userConfirmed) {
    return { allowed: true, status: "confirmed", reason: "user_confirmed_profile_fact" };
  }
  if (input.evidenceCount >= 3 || (input.source === "practice" && input.evidenceCount >= 2)) {
    return { allowed: true, status: "stable", reason: "multiple_learning_evidence_points" };
  }
  return {
    allowed: true,
    status: "candidate",
    reason: "single_conversation_evidence_stays_candidate",
  };
}

export function decideResourceOffer(input: ResourceOfferInput): ResourceOfferDecision {
  if (input.resourceGateMode === "off") {
    return {
      allowed: false,
      reasonCode: "resource_gate_off",
      summary: "资源机关已关闭，只保留学习观察。",
      choices: [],
    };
  }
  if (input.recentOfferCount > 0 && input.resourceGateMode !== "test_mode") {
    return {
      allowed: false,
      reasonCode: "cooldown_active",
      summary: "刚刚建议过资源，先继续当前对话。",
      choices: [],
    };
  }
  if (input.explicitRequest) {
    return {
      allowed: true,
      reasonCode: "explicit_request",
      summary: "学生明确索要学习资源，可以给出轻量选择。",
      choices: DEFAULT_CHOICES,
    };
  }
  if (input.practiceFailed) {
    return {
      allowed: true,
      reasonCode: "practice_failed",
      summary: "练习失败显示短板，可以建议讲解或微练习。",
      choices: DEFAULT_CHOICES,
    };
  }
  if (input.pathRequiresResource) {
    return {
      allowed: true,
      reasonCode: "path_requires_resource",
      summary: "当前学习路径节点需要资源支撑。",
      choices: DEFAULT_CHOICES,
    };
  }
  if (input.repeatedConfusionCount >= 2 || input.resourceGateMode === "test_mode") {
    return {
      allowed: true,
      reasonCode: "repeated_confusion",
      summary: "学生在同一知识点上连续卡住，可以给出克制资源选择。",
      choices: DEFAULT_CHOICES,
    };
  }
  return {
    allowed: false,
    reasonCode: "insufficient_signal",
    summary: "继续对话观察，不打断学习过程。",
    choices: [],
  };
}
```

- [ ] **Step 4: Run tests**

Run:

```powershell
npx vitest run tests/learnos-control-policy.test.ts
```

Expected: PASS.

- [ ] **Step 5: Commit**

```powershell
git add plugins/education-core/lib/learnos-control/policy-gate.ts tests/learnos-control-policy.test.ts
git commit -m "feat(learnos): add education policy gate"
```

## Task 3: Event Projection and Review Rules

**Files:**
- Create: `plugins/education-core/lib/learnos-control/event-projection.ts`
- Create: `plugins/education-core/lib/learnos-control/review-rules.ts`
- Create: `tests/learnos-control-loop.test.ts`

- [ ] **Step 1: Write failing tests for projection and review**

Create `tests/learnos-control-loop.test.ts`:

```ts
import { describe, expect, it } from "vitest";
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
    expect(review.reasons).toContain("缺少课程资料来源，不能作为课程内资源直接推送。");
    expect(review.reasons).toContain("资源与当前学习画像不匹配。");
    expect(review.reasons).toContain("当前难度偏高，需要补前置。");
  });
});
```

- [ ] **Step 2: Run failing tests**

Run:

```powershell
npx vitest run tests/learnos-control-loop.test.ts
```

Expected: fails because projection and review modules do not exist.

- [ ] **Step 3: Implement event projection**

Create `plugins/education-core/lib/learnos-control/event-projection.ts`:

```ts
import type { ResourceOfferDecision, TeachingObservation } from "./types.ts";

export interface TeachingTurnProjectionInput {
  observation: TeachingObservation;
  offer: ResourceOfferDecision;
  collaborationSummary?: string;
}

export function projectTeachingTurn(input: TeachingTurnProjectionInput) {
  return {
    bubble: {
      text: input.observation.text,
      tone: "calm",
      confidence: input.observation.confidence,
      source: input.observation.source,
    },
    resourceOffer: {
      visible: input.offer.allowed,
      title: input.offer.allowed ? "可以换一种学习动作" : "继续观察学习状态",
      summary: input.offer.summary,
      reasonCode: input.offer.reasonCode,
      choices: input.offer.choices,
    },
    collaboration: {
      text: input.collaborationSummary || "本轮暂未调用多智能体资源生成。",
    },
  };
}
```

- [ ] **Step 4: Implement review rules**

Create `plugins/education-core/lib/learnos-control/review-rules.ts`:

```ts
export interface ResourceReviewInput {
  title: string;
  hasCourseSource: boolean;
  matchesLearnerProfile: boolean;
  difficulty: "too_easy" | "fit" | "too_hard";
  hallucinationRisk: "low" | "medium" | "high";
  overloadRisk: "low" | "medium" | "high";
}

export interface ResourceReviewResult {
  status: "pass" | "partial" | "revise" | "hold";
  title: string;
  reasons: string[];
}

export function reviewResourceCandidate(input: ResourceReviewInput): ResourceReviewResult {
  const reasons: string[] = [];
  if (!input.hasCourseSource) reasons.push("缺少课程资料来源，不能作为课程内资源直接推送。");
  if (!input.matchesLearnerProfile) reasons.push("资源与当前学习画像不匹配。");
  if (input.difficulty === "too_hard") reasons.push("当前难度偏高，需要补前置。");
  if (input.difficulty === "too_easy") reasons.push("当前难度偏低，可能浪费学习时间。");
  if (input.hallucinationRisk !== "low") reasons.push("存在未充分依据的内容风险，需要复核。");
  if (input.overloadRisk === "high") reasons.push("资源负载过高，可能打断当前学习。");

  if (reasons.length === 0) return { status: "pass", title: input.title, reasons: ["资源通过 P0 对抗审查。"] };
  if (input.hallucinationRisk === "high") return { status: "hold", title: input.title, reasons };
  if (reasons.length >= 2) return { status: "revise", title: input.title, reasons };
  return { status: "partial", title: input.title, reasons };
}
```

- [ ] **Step 5: Run tests**

Run:

```powershell
npx vitest run tests/learnos-control-loop.test.ts
```

Expected: PASS.

- [ ] **Step 6: Commit**

```powershell
git add plugins/education-core/lib/learnos-control/event-projection.ts plugins/education-core/lib/learnos-control/review-rules.ts tests/learnos-control-loop.test.ts
git commit -m "feat(learnos): project teaching events and review resources"
```

## Task 4: Dynamic Loop and State Writer

**Files:**
- Create: `plugins/education-core/lib/learnos-control/state-writer.ts`
- Create: `plugins/education-core/lib/learnos-control/dynamic-loop.ts`
- Modify: `tests/learnos-control-loop.test.ts`

- [ ] **Step 1: Add failing dynamic loop tests**

Append to `tests/learnos-control-loop.test.ts`:

```ts
import { runLearnOSTurn } from "../plugins/education-core/lib/learnos-control/dynamic-loop.ts";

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
});
```

- [ ] **Step 2: Run failing tests**

Run:

```powershell
npx vitest run tests/learnos-control-loop.test.ts
```

Expected: fails because `dynamic-loop.ts` does not exist.

- [ ] **Step 3: Implement state writer helper**

Create `plugins/education-core/lib/learnos-control/state-writer.ts`:

```ts
import type { ResourceOfferDecision, TeachingObservation } from "./types.ts";

export interface LearnOSStateEvent {
  type: "observation_created" | "resource_gate_suggested" | "review_completed";
  studentId: string;
  summary: string;
  reasons: string[];
  level: "observe" | "suggest" | "review";
}

export function buildTurnStateEvent(input: {
  studentId: string;
  observation: TeachingObservation;
  offer: ResourceOfferDecision;
  topic?: string;
}): LearnOSStateEvent {
  if (input.offer.allowed) {
    return {
      type: "resource_gate_suggested",
      studentId: input.studentId,
      summary: input.offer.summary,
      reasons: [
        input.topic ? `当前主题：${input.topic}` : "当前主题尚未稳定。",
        `触发原因：${input.offer.reasonCode}`,
        "资源仅作为轻量选择，用户未选择前不生成大资源。",
      ],
      level: "suggest",
    };
  }
  return {
    type: "observation_created",
    studentId: input.studentId,
    summary: input.observation.text,
    reasons: [
      input.topic ? `当前主题：${input.topic}` : "当前主题尚未稳定。",
      "本轮只做旁路教学观察，不打断学习过程。",
      "画像更新保持候选状态，不写入稳定长期画像。",
    ],
    level: "observe",
  };
}
```

- [ ] **Step 4: Implement dynamic loop**

Create `plugins/education-core/lib/learnos-control/dynamic-loop.ts`:

```ts
import { decideProfileWrite, decideResourceOffer, type ResourceGateMode } from "./policy-gate.ts";
import { projectTeachingTurn } from "./event-projection.ts";
import { buildTurnStateEvent } from "./state-writer.ts";
import type { TeachingObservation } from "./types.ts";

export interface LearnOSTurnInput {
  studentId: string;
  message: string;
  topic?: string;
  resourceGateMode: ResourceGateMode;
  repeatedConfusionCount: number;
  recentOfferCount: number;
  evidenceCount: number;
  userConfirmedProfile: boolean;
  explicitResourceRequest?: boolean;
  practiceFailed?: boolean;
  pathRequiresResource?: boolean;
}

export function buildObservation(input: Pick<LearnOSTurnInput, "message" | "topic">): TeachingObservation {
  const topic = input.topic?.trim();
  if (topic) {
    return {
      text: `学生可能正在围绕「${topic}」形成新的理解缺口。`,
      source: "rule",
      confidence: 0.68,
    };
  }
  const text = input.message.trim();
  return {
    text: text ? "学生给出了新的学习信号，先观察是否会持续出现。" : "当前缺少明确学习信号。",
    source: "fallback",
    confidence: text ? 0.52 : 0.2,
  };
}

export function runLearnOSTurn(input: LearnOSTurnInput) {
  const observation = buildObservation(input);
  const profileWrite = decideProfileWrite({
    evidenceCount: input.evidenceCount,
    userConfirmed: input.userConfirmedProfile,
    source: "conversation",
  });
  const offer = decideResourceOffer({
    resourceGateMode: input.resourceGateMode,
    explicitRequest: input.explicitResourceRequest === true,
    repeatedConfusionCount: input.repeatedConfusionCount,
    practiceFailed: input.practiceFailed === true,
    pathRequiresResource: input.pathRequiresResource === true,
    recentOfferCount: input.recentOfferCount,
  });
  const projection = projectTeachingTurn({
    observation,
    offer,
    collaborationSummary: "本轮暂未调用多智能体资源生成。",
  });
  const stateEvent = buildTurnStateEvent({
    studentId: input.studentId,
    observation,
    offer,
    topic: input.topic,
  });

  return {
    observation,
    profileWrite,
    offer,
    projection,
    stateEvent,
    workflowRequest: null,
  };
}
```

- [ ] **Step 5: Run tests**

Run:

```powershell
npx vitest run tests/learnos-control-loop.test.ts
```

Expected: PASS.

- [ ] **Step 6: Commit**

```powershell
git add plugins/education-core/lib/learnos-control/state-writer.ts plugins/education-core/lib/learnos-control/dynamic-loop.ts tests/learnos-control-loop.test.ts
git commit -m "feat(learnos): add controlled teaching loop"
```

## Task 5: LearnOS P0 Routes

**Files:**
- Create: `plugins/education-core/routes/learnos.ts`
- Modify: route registration location used by plugin route loader if needed after inspection
- Create: `tests/learnos-routes.test.ts`

- [ ] **Step 1: Write route tests**

Create `tests/learnos-routes.test.ts`:

```ts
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
});
```

- [ ] **Step 2: Run failing route tests**

Run:

```powershell
npx vitest run tests/learnos-routes.test.ts
```

Expected: fails because route file does not exist.

- [ ] **Step 3: Implement LearnOS route**

Create `plugins/education-core/routes/learnos.ts`:

```ts
import { assertSafeStudentId } from "../lib/education-ids.ts";
import { runLearnOSTurn } from "../lib/learnos-control/dynamic-loop.ts";
import { reviewResourceCandidate } from "../lib/learnos-control/review-rules.ts";

function asRecord(value: unknown): Record<string, any> {
  return value && typeof value === "object" && !Array.isArray(value) ? value as Record<string, any> : {};
}

function compact(value: unknown, fallback = "") {
  const text = String(value ?? "").replace(/\s+/g, " ").trim();
  return text || fallback;
}

async function readBody(c: any) {
  try {
    return asRecord(await c.req.json());
  } catch {
    return {};
  }
}

export default function registerLearnOSRoutes(app: any, _ctx: any) {
  app.get("/learnos/state", (c: any) => {
    const studentId = assertSafeStudentId(compact(c.req.query("studentId"), "self"));
    return c.json({
      ok: true,
      product: "LearnOS",
      p0: true,
      studentId,
      stateSource: "education-core",
      stateStores: ["profile", "paths", "assessments", "resource-packs", "sidecar-events"],
    });
  });

  app.post("/learnos/turn", async (c: any) => {
    const body = await readBody(c);
    const studentId = assertSafeStudentId(compact(body.studentId, "self"));
    const result = runLearnOSTurn({
      studentId,
      message: compact(body.message || body.learningSignal),
      topic: compact(body.topic),
      resourceGateMode: compact(body.resourceGateMode, "strict_review") as any,
      repeatedConfusionCount: Number(body.repeatedConfusionCount || 0),
      recentOfferCount: Number(body.recentOfferCount || 0),
      evidenceCount: Number(body.evidenceCount || 1),
      userConfirmedProfile: body.userConfirmedProfile === true,
      explicitResourceRequest: body.explicitResourceRequest === true,
      practiceFailed: body.practiceFailed === true,
      pathRequiresResource: body.pathRequiresResource === true,
    });
    return c.json({ ok: true, studentId, result });
  });

  app.post("/learnos/review", async (c: any) => {
    const body = await readBody(c);
    const review = reviewResourceCandidate({
      title: compact(body.title, "学习资源"),
      hasCourseSource: body.hasCourseSource === true,
      matchesLearnerProfile: body.matchesLearnerProfile !== false,
      difficulty: compact(body.difficulty, "fit") as any,
      hallucinationRisk: compact(body.hallucinationRisk, "low") as any,
      overloadRisk: compact(body.overloadRisk, "low") as any,
    });
    return c.json({ ok: true, review });
  });
}
```

- [ ] **Step 4: Register route in plugin route loader**

Inspect the plugin route mounting pattern. If plugin routes are registered by explicit imports, add `registerLearnOSRoutes(app, ctx)` beside the other education-core route registrations.

The expected import and call should look like:

```ts
import registerLearnOSRoutes from "./routes/learnos.ts";

registerLearnOSRoutes(app, ctx);
```

Use the existing file that already registers `routes/profile.ts`, `routes/paths.ts`, `routes/actions.ts`, and similar education-core routes. Do not add LearnOS routes to `server/routes/chat.ts`.

- [ ] **Step 5: Run route tests**

Run:

```powershell
npx vitest run tests/learnos-routes.test.ts
```

Expected: PASS.

- [ ] **Step 6: Commit**

```powershell
git add plugins/education-core/routes/learnos.ts tests/learnos-routes.test.ts
git commit -m "feat(learnos): expose controlled P0 routes"
```

## Task 6: LearnOS Shell Copy and Brand Boundary

**Files:**
- Modify: `plugins/education-core/manifest.json`
- Modify: `plugins/education-core/routes/page.ts`
- Modify: `tests/learnos-page-dom.test.ts`

- [ ] **Step 1: Write failing DOM/static tests for product shell copy**

Create `tests/learnos-page-dom.test.ts`:

```ts
import { describe, expect, it } from "vitest";
import { Hono } from "hono";
import registerEducationPage from "../plugins/education-core/routes/page.ts";

describe("LearnOS page shell", () => {
  it("renders LearnOS as the visible product and keeps Hana wording out of the shell", async () => {
    const app = new Hono();
    registerEducationPage(app, { pluginId: "education-core" });

    const res = await app.request("http://plugin/page");
    const html = await res.text();

    expect(res.status).toBe(200);
    expect(html).toContain("<title>LearnOS</title>");
    expect(html).toContain("LearnOS");
    expect(html).toContain("个性化学习闭环");
    expect(html).not.toContain("Hana 教育工作台");
    expect(html).not.toContain("HanaAgent");
    expect(html).not.toContain("OpenHanako");
    expect(html).not.toContain("github.com/liliMozi/openhanako");
  });
});
```

- [ ] **Step 2: Run failing test**

Run:

```powershell
npx vitest run tests/learnos-page-dom.test.ts
```

Expected: fails because current page shell still uses education workbench/Hana wording.

- [ ] **Step 3: Update visible plugin manifest title**

Modify `plugins/education-core/manifest.json` so product-visible fields use LearnOS wording. Keep internal `"id": "education-core"` unchanged:

```json
{
  "manifestVersion": 1,
  "id": "education-core",
  "name": "LearnOS 学习核心",
  "version": "0.1.0",
  "description": "LearnOS P0：个性化学习画像、学习路径、评估与多智能体资源生成。",
  "trust": "full-access",
  "hidden": false,
  "activationEvents": ["onStartup"],
  "capabilities": [
    "session",
    "agent",
    "model.sample",
    "usage.read",
    "bridge.send"
  ],
  "contributes": {
    "page": {
      "title": {
        "zh": "LearnOS",
        "en": "LearnOS"
      },
      "route": "/page"
    }
  }
}
```

- [ ] **Step 4: Update page shell copy**

Modify the HTML string in `plugins/education-core/routes/page.ts`:

```html
<title>LearnOS</title>
...
<div class="education-kicker">LearnOS P0</div>
<h1 class="education-title">个性化学习闭环</h1>
<p class="education-status-line" id="education-status-line">正在整理学习画像、路径、评估、资源建议和审查记录。</p>
```

Replace visible shell labels that mention Hana with LearnOS learning language. Keep internal query params, CSS file names, and route paths unchanged.

- [ ] **Step 5: Run shell test**

Run:

```powershell
npx vitest run tests/learnos-page-dom.test.ts
```

Expected: PASS.

- [ ] **Step 6: Commit**

```powershell
git add plugins/education-core/manifest.json plugins/education-core/routes/page.ts tests/learnos-page-dom.test.ts
git commit -m "feat(learnos): introduce visible LearnOS shell"
```

## Task 7: Frontend P0 Projection, Offer Choices, and Audit Drawer

**Files:**
- Modify: `plugins/education-core/assets/education-page.js`
- Modify: `plugins/education-core/assets/education-page.css`
- Modify: `tests/learnos-page-dom.test.ts`

- [ ] **Step 1: Add DOM test for LearnOS projection widgets**

Append to `tests/learnos-page-dom.test.ts`:

```ts
import fs from "node:fs";
import path from "node:path";
import { JSDOM } from "jsdom";
import { vi } from "vitest";

function okJson(body: any) {
  return Promise.resolve({ ok: true, status: 200, json: async () => body });
}

describe("LearnOS frontend projection", () => {
  it("renders observation, resource offer choices, and review drawer without Hana brand text", async () => {
    const html = `
      <main>
        <section id="learnos-turn-observation"></section>
        <section id="learnos-resource-offer"></section>
        <section id="learnos-collaboration-summary"></section>
        <aside id="learnos-review-drawer"></aside>
      </main>
    `;
    const dom = new JSDOM(html, {
      url: "http://localhost/api/plugins/education-core/page?sessionPath=%2Fsessions%2Fdemo.jsonl",
      runScripts: "dangerously",
      pretendToBeVisual: true,
    });

    (dom.window as any).fetch = vi.fn((url: string) => {
      if (url.includes("/learnos/turn")) {
        return okJson({
          ok: true,
          result: {
            projection: {
              bubble: { text: "学生可能正在围绕「Transformer QKV」形成新的理解缺口。" },
              resourceOffer: {
                visible: true,
                title: "可以换一种学习动作",
                summary: "学生在同一知识点上连续卡住，可以给出克制资源选择。",
                choices: [
                  { id: "short_explanation", label: "看短讲解", description: "用一段短讲解补齐当前概念。" },
                  { id: "micro_practice", label: "做微练习", description: "用 2-3 道小题检查是否真正理解。" },
                ],
              },
              collaboration: { text: "拆题智能体定位前置概念，对抗审查智能体检查难度。" },
            },
          },
        });
      }
      if (url.includes("/learnos/review")) {
        return okJson({
          ok: true,
          review: {
            status: "partial",
            title: "Transformer QKV 微练习",
            reasons: ["资源通过课程来源检查。"],
          },
        });
      }
      return okJson({ ok: true });
    });

    const script = fs.readFileSync(path.resolve("plugins", "education-core", "assets", "education-page.js"), "utf-8");
    dom.window.eval(script);
    dom.window.dispatchEvent(new dom.window.CustomEvent("learnos:test-render"));
    await new Promise((resolve) => setTimeout(resolve, 0));

    const body = dom.window.document.body.textContent || "";
    expect(body).toContain("Transformer QKV");
    expect(body).toContain("看短讲解");
    expect(body).toContain("做微练习");
    expect(body).toContain("拆题智能体");
    expect(body).not.toContain("HanaAgent");
    expect(body).not.toContain("github.com/liliMozi/openhanako");
  });
});
```

- [ ] **Step 2: Run failing DOM test**

Run:

```powershell
npx vitest run tests/learnos-page-dom.test.ts
```

Expected: fails because frontend does not render these LearnOS P0 widgets.

- [ ] **Step 3: Add frontend render helpers**

Modify `plugins/education-core/assets/education-page.js` by adding helpers near existing render helpers:

```js
function renderLearnOSProjection(projection) {
  const observation = byId("learnos-turn-observation");
  const offer = byId("learnos-resource-offer");
  const collaboration = byId("learnos-collaboration-summary");
  const drawer = byId("learnos-review-drawer");
  if (observation) {
    observation.innerHTML = [
      '<div class="learnos-kicker">教学观察</div>',
      '<p class="learnos-observation">' + escapeHtml(projection?.bubble?.text || "继续观察学习状态。") + "</p>",
    ].join("");
  }
  if (offer) {
    const choices = Array.isArray(projection?.resourceOffer?.choices) ? projection.resourceOffer.choices : [];
    offer.innerHTML = [
      '<div class="learnos-kicker">资源建议</div>',
      '<h3>' + escapeHtml(projection?.resourceOffer?.title || "继续当前对话") + "</h3>",
      '<p>' + escapeHtml(projection?.resourceOffer?.summary || "当前不打断学习过程。") + "</p>",
      '<div class="learnos-offer-choices">',
      choices.map((choice) => '<button type="button" class="learnos-choice" data-learnos-choice="' + escapeHtml(choice.id) + '"><strong>' + escapeHtml(choice.label) + '</strong><span>' + escapeHtml(choice.description) + "</span></button>").join(""),
      "</div>",
    ].join("");
  }
  if (collaboration) {
    collaboration.innerHTML = [
      '<div class="learnos-kicker">协作摘要</div>',
      '<p>' + escapeHtml(projection?.collaboration?.text || "本轮暂未调用多智能体。") + "</p>",
    ].join("");
  }
  if (drawer) {
    drawer.innerHTML = [
      '<div class="learnos-kicker">审查抽屉</div>',
      '<p>资源生成后将在这里展示课程依据、画像适配、难度和写入边界。</p>',
    ].join("");
  }
}

async function loadLearnOSTestProjection() {
  const base = pluginBasePath();
  const data = await postJson(apiUrl(base, "/learnos/turn"), {
    studentId: INTERNAL_STUDENT_ID,
    message: "我还是不懂 Q、K、V。",
    topic: "Transformer QKV",
    resourceGateMode: "strict_review",
    repeatedConfusionCount: 2,
    recentOfferCount: 0,
    evidenceCount: 2,
  });
  renderLearnOSProjection(data.result && data.result.projection);
}
```

Add this listener near initialization:

```js
window.addEventListener("learnos:test-render", () => {
  loadLearnOSTestProjection().catch((error) => {
    console.warn("LearnOS test projection failed", error);
  });
});
```

- [ ] **Step 4: Add minimal LearnOS CSS**

Append to `plugins/education-core/assets/education-page.css`:

```css
.learnos-kicker {
  font-size: 12px;
  color: var(--muted-foreground, #64748b);
  margin-bottom: 6px;
}

.learnos-observation {
  margin: 0;
  line-height: 1.6;
}

.learnos-offer-choices {
  display: grid;
  gap: 8px;
  margin-top: 10px;
}

.learnos-choice {
  display: grid;
  gap: 3px;
  text-align: left;
  border: 1px solid var(--border, #d0d7de);
  background: var(--background, #fff);
  color: inherit;
  border-radius: 8px;
  padding: 10px 12px;
  cursor: pointer;
}

.learnos-choice span {
  font-size: 12px;
  color: var(--muted-foreground, #64748b);
}
```

- [ ] **Step 5: Run DOM test**

Run:

```powershell
npx vitest run tests/learnos-page-dom.test.ts
```

Expected: PASS.

- [ ] **Step 6: Commit**

```powershell
git add plugins/education-core/assets/education-page.js plugins/education-core/assets/education-page.css tests/learnos-page-dom.test.ts
git commit -m "feat(learnos): render P0 teaching projections"
```

## Task 8: Course Workspace Labels and Source References

**Files:**
- Modify: `plugins/education-core/assets/education-page.js`
- Modify: `plugins/education-core/assets/education-page.css`
- Modify: `tests/learnos-page-dom.test.ts`

- [ ] **Step 1: Add DOM test for course workspace wording**

Append to `tests/learnos-page-dom.test.ts`:

```ts
describe("LearnOS course workspace wording", () => {
  it("uses 笔记 in the frontend while keeping backend jian hidden", () => {
    const html = `
      <main>
        <section id="learnos-course-workspace"></section>
      </main>
    `;
    const dom = new JSDOM(html, { runScripts: "dangerously" });
    const script = fs.readFileSync(path.resolve("plugins", "education-core", "assets", "education-page.js"), "utf-8");
    dom.window.eval(script);
    dom.window.dispatchEvent(new dom.window.CustomEvent("learnos:test-course-workspace"));

    const text = dom.window.document.body.textContent || "";
    expect(text).toContain("课程工作台");
    expect(text).toContain("笔记");
    expect(text).toContain("来源引用");
    expect(text).not.toContain("jian.md");
  });
});
```

- [ ] **Step 2: Run failing DOM test**

Run:

```powershell
npx vitest run tests/learnos-page-dom.test.ts
```

Expected: fails until course workspace test renderer exists.

- [ ] **Step 3: Add course workspace frontend renderer**

Add to `plugins/education-core/assets/education-page.js`:

```js
function renderLearnOSCourseWorkspace() {
  const root = byId("learnos-course-workspace");
  if (!root) return;
  root.innerHTML = [
    '<div class="learnos-kicker">课程工作台</div>',
    '<h2>课程资料与笔记</h2>',
    '<p>这里用于管理课程资料、章节笔记和资源生成时的来源引用。</p>',
    '<ul class="learnos-source-list">',
    '<li>课程资料：讲义、例题、练习、拓展阅读</li>',
    '<li>笔记：每个目录的学习说明与章节记录</li>',
    '<li>来源引用：资源生成后标记来自哪份资料或哪条笔记</li>',
    "</ul>",
  ].join("");
}

window.addEventListener("learnos:test-course-workspace", () => {
  renderLearnOSCourseWorkspace();
});
```

- [ ] **Step 4: Add CSS for source list**

Append to `plugins/education-core/assets/education-page.css`:

```css
.learnos-source-list {
  margin: 10px 0 0;
  padding-left: 18px;
  line-height: 1.7;
}
```

- [ ] **Step 5: Run DOM test**

Run:

```powershell
npx vitest run tests/learnos-page-dom.test.ts
```

Expected: PASS.

- [ ] **Step 6: Commit**

```powershell
git add plugins/education-core/assets/education-page.js plugins/education-core/assets/education-page.css tests/learnos-page-dom.test.ts
git commit -m "feat(learnos): show course workspace as notes and sources"
```

## Task 9: About/Credits Boundary

**Files:**
- Modify: `plugins/education-core/routes/page.ts`
- Modify: `plugins/education-core/assets/education-page.js`
- Modify: `tests/learnos-page-dom.test.ts`

- [ ] **Step 1: Add test for About-only open source attribution**

Append to `tests/learnos-page-dom.test.ts`:

```ts
describe("LearnOS open source attribution boundary", () => {
  it("keeps Apache and upstream acknowledgement in About only", async () => {
    const app = new Hono();
    registerEducationPage(app, { pluginId: "education-core" });

    const res = await app.request("http://plugin/page");
    const html = await res.text();

    expect(html).toContain("关于 LearnOS");
    expect(html).toContain("Apache 2.0");
    expect(html).toContain("开源致谢");
    const firstHanaIndex = html.indexOf("HanaAgent");
    const aboutIndex = html.indexOf("关于 LearnOS");
    expect(firstHanaIndex === -1 || firstHanaIndex > aboutIndex).toBe(true);
  });
});
```

- [ ] **Step 2: Run failing test**

Run:

```powershell
npx vitest run tests/learnos-page-dom.test.ts
```

Expected: fails until About block exists and branding is confined.

- [ ] **Step 3: Add About section to page shell**

Modify `plugins/education-core/routes/page.ts` HTML near the bottom:

```html
<section class="education-about" aria-labelledby="learnos-about-title">
  <h2 id="learnos-about-title">关于 LearnOS</h2>
  <p>LearnOS P0 面向高校课程学习场景，提供个性化学习画像、路径、资源生成和审查闭环。</p>
  <p>开源致谢：本作品在 Apache 2.0 许可下复用并改造原 HanaAgent 的本地 Agent 运行时、工具系统、记忆系统、插件机制和桌面容器能力。</p>
  <p>协议：Apache 2.0。</p>
</section>
```

- [ ] **Step 4: Ensure main shell does not mention upstream branding**

Review `plugins/education-core/routes/page.ts` and visible strings in `plugins/education-core/assets/education-page.js`. Keep `HanaAgent`, `Hanako`, GitHub links, author, and version out of normal shell sections. Internal variable names and route names do not need to be renamed in P0.

- [ ] **Step 5: Run DOM test**

Run:

```powershell
npx vitest run tests/learnos-page-dom.test.ts
```

Expected: PASS.

- [ ] **Step 6: Commit**

```powershell
git add plugins/education-core/routes/page.ts plugins/education-core/assets/education-page.js tests/learnos-page-dom.test.ts
git commit -m "feat(learnos): add scoped open source attribution"
```

## Task 10: Full Verification and Browser QA

**Files:**
- No new source files expected.
- Update tests only if assertions need stable selectors after implementation.

- [ ] **Step 1: Run focused LearnOS tests**

Run:

```powershell
npx vitest run tests/learnos-control-policy.test.ts tests/learnos-control-loop.test.ts tests/learnos-routes.test.ts tests/learnos-page-dom.test.ts
```

Expected: PASS.

- [ ] **Step 2: Run existing education matrix**

Run:

```powershell
npm run test:education
```

Expected: PASS. Existing education tests should continue to pass.

- [ ] **Step 3: Run typecheck**

Run:

```powershell
npm run typecheck
```

Expected: PASS.

- [ ] **Step 4: Build renderer**

Run:

```powershell
npm run build:renderer
```

Expected: PASS.

- [ ] **Step 5: Browser verification**

Start the dev app using the project’s existing dev command approved for this workspace:

```powershell
npm run dev:renderer -- --host 127.0.0.1
```

Open the plugin page through the app or the plugin page URL used by the current dev workflow.

Verify manually:

- The first viewport says LearnOS.
- Chinese text is readable and not mojibake.
- Main product shell does not show HanaAgent, Hanako, GitHub, author, or version.
- About/Credits section includes Apache 2.0 and open source acknowledgement.
- Teaching observation appears as one sentence.
- Resource offer shows no more than three choices.
- Collaboration summary is one sentence.
- Review drawer explains course source, learner fit, difficulty, and write boundary.
- Course workspace uses “笔记” in the UI, not `jian.md`.

- [ ] **Step 6: Final commit**

If verification required fixes, commit them:

```powershell
git add plugins/education-core tests docs/superpowers/plans/2026-06-17-learnos-p0-implementation.md
git commit -m "test(learnos): verify P0 education slice"
```

## Self-Review Checklist

- Spec coverage:
  - P0 boundary and no-go list: Task 6, Task 9, Task 10.
  - Teaching control plane: Tasks 1-5.
  - Profile candidate and resource gate boundaries: Tasks 2 and 4.
  - Resource offer and multi-agent summary projection: Tasks 3, 5, 7.
  - Course workspace note/source wording: Task 8.
  - About/license boundary: Task 9.
  - Verification: Task 10.

- Known intentional deferrals:
  - Full course builder remains P3.
  - Full RAG/knowledge graph remains P1/P2.
  - Real video/animation generation remains P3.
  - Full package/installer/updater rename remains P4.

- Implementation warning:
  - Some existing education assets may display mojibake through PowerShell. Verify actual UTF-8 file content and browser rendering before changing large Chinese text blocks.
  - Do not overwrite existing user modifications in `plugins/education-core/assets/education-page.js`, `path-planner.ts`, `profile-extractor.ts`, `routes/session-sync.ts`, `tools/analyze-student-profile.ts`, or education tests without reading current diffs first.
