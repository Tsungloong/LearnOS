import { assertSafeStudentId } from "../lib/education-ids.ts";
import { runLearnOSTurn } from "../lib/learnos-control/dynamic-loop.ts";
import type { ResourceGateMode } from "../lib/learnos-control/policy-gate.ts";
import { reviewResourceCandidate } from "../lib/learnos-control/review-rules.ts";
import type { CourseSourceRef, LearnOSSourceRef, LearnOSTurnSourceContext, ResourceOfferChoice } from "../lib/learnos-control/types.ts";
import { searchLearnOSSources } from "./sources.ts";

function asRecord(value: unknown): Record<string, any> {
  return value && typeof value === "object" && !Array.isArray(value) ? value as Record<string, any> : {};
}

function compact(value: unknown, fallback = "") {
  const text = String(value ?? "").replace(/\s+/g, " ").trim();
  return text || fallback;
}

function asCount(value: unknown) {
  const count = Number(value ?? 0);
  return Number.isFinite(count) && count > 0 ? Math.floor(count) : 0;
}

function hasChoice(choices: ResourceOfferChoice[], choiceId: string) {
  return choices.some((choice) => choice.id === choiceId);
}

function parseSourceRefs(value: unknown): CourseSourceRef[] {
  if (!Array.isArray(value)) return [];
  return value.map((item) => {
    const record = asRecord(item);
    const kind = compact(record.kind, "reference") as CourseSourceRef["kind"];
    const grounding = compact(record.grounding) as CourseSourceRef["grounding"];
    const anchor = parseCitationAnchor(record.anchor);
    return {
      sourceId: compact(record.sourceId),
      filePath: compact(record.filePath),
      title: compact(record.title, "课程来源"),
      chapterId: record.chapterId === null ? null : compact(record.chapterId) || null,
      kind,
      grounding,
      excerpt: compact(record.excerpt),
      confidence: Number(record.confidence ?? 0),
      ...(compact(record.chunkId) ? { chunkId: compact(record.chunkId) } : {}),
      ...(compact(record.locator) ? { locator: compact(record.locator) } : {}),
      ...(anchor ? { anchor } : {}),
    };
  }).filter((ref) => ref.sourceId && (ref.grounding === "course" || ref.grounding === "note" || ref.grounding === "general_supplement"));
}

function parseCitationAnchor(value: unknown) {
  const record = asRecord(value);
  const sourceId = compact(record.sourceId);
  const chunkId = compact(record.chunkId);
  const startOffset = Number(record.startOffset);
  const endOffset = Number(record.endOffset);
  const textHash = compact(record.textHash);
  if (!sourceId || !chunkId || !Number.isFinite(startOffset) || !Number.isFinite(endOffset) || !textHash) return null;
  return {
    sourceId,
    chunkId,
    startOffset,
    endOffset,
    ...(Number.isFinite(Number(record.pageNumber)) ? { pageNumber: Number(record.pageNumber) } : {}),
    ...(compact(record.heading) ? { heading: compact(record.heading) } : {}),
    textHash,
  };
}

function parseEnum<T extends string>(
  c: any,
  value: unknown,
  fallback: T,
  allowed: readonly T[],
  field: string,
): { ok: true; value: T } | { ok: false; error: any } {
  const text = compact(value, fallback);
  if ((allowed as readonly string[]).includes(text)) return { ok: true, value: text as T };
  return { ok: false, error: c.json({ ok: false, error: "invalid_enum", field, value: text }, 400) };
}

function requireStudentId(c: any, value: unknown) {
  try {
    return { ok: true as const, studentId: assertSafeStudentId(compact(value, "self")) };
  } catch (error: any) {
    return { ok: false as const, error: c.json({ ok: false, error: error?.message || "invalid studentId" }, 400) };
  }
}

function parseResourceGateMode(c: any, value: unknown) {
  return parseEnum<ResourceGateMode>(c, value, "strict_review", ["off", "manual", "strict_review", "test_mode"], "resourceGateMode");
}

function parseDifficulty(c: any, value: unknown) {
  return parseEnum(c, value, "fit", ["too_easy", "fit", "too_hard"], "difficulty");
}

function parseRisk(c: any, value: unknown, field: string) {
  return parseEnum(c, value, "low", ["low", "medium", "high"], field);
}

function buildLightweightResource(input: {
  choiceId: string;
  topic: string;
  message: string;
}) {
  const topic = compact(input.topic, "当前知识点");
  if (input.choiceId === "short_explanation") {
    return {
      type: "short_explanation",
      title: `${topic} 短讲解`,
      items: [
        `先用一句话定位卡点：你需要把 ${topic} 的概念、用途和边界分开。`,
        "再看一个最小例子，确认自己能说出每个符号或步骤在做什么。",
        "最后用一道小题检查理解，不把短讲解扩展成完整课程包。",
      ],
    };
  }
  return {
    type: "micro_practice",
    title: `${topic} 微练习`,
    items: [
      `用自己的话解释 ${topic} 中最容易混淆的两个概念。`,
      `给出一个 ${topic} 的最小例子，并标注关键步骤。`,
      "指出你仍不确定的一处，并把它作为下一轮对话问题。",
    ],
  };
}

function collaborationForChoice(choiceId: string) {
  if (choiceId === "short_explanation") {
    return "讲解智能体压缩概念，审查智能体检查来源和难度。";
  }
  return "练习智能体生成微题，审查智能体检查负荷和画像适配。";
}

async function readBody(c: any) {
  try {
    return asRecord(await c.req.json());
  } catch {
    return {};
  }
}

function requestSessionPath(c: any, body: Record<string, any>) {
  try {
    const bound = compact(c.get?.("sessionPath"));
    if (bound) return bound;
  } catch {}
  try {
    const requestContext = c.get?.("pluginRequestContext");
    const bound = compact(requestContext?.sessionPath);
    if (bound) return bound;
  } catch {}
  return compact(body.sessionPath);
}

function parseSourceIds(value: unknown) {
  if (!Array.isArray(value)) return [];
  return [...new Set(value.map((item) => compact(item)).filter(Boolean))];
}

function buildSourceContextText(refs: LearnOSSourceRef[]) {
  return refs.slice(0, 6).map((ref, index) => [
    `[${index + 1}] ${ref.title}${ref.locator ? ` (${ref.locator})` : ""}`,
    ref.excerpt,
  ].join("\n")).join("\n\n").slice(0, 8000);
}

async function buildTurnSourceContext(ctx: any, c: any, body: Record<string, any>, studentId: string): Promise<LearnOSTurnSourceContext | null> {
  const sourceIds = parseSourceIds(body.sourceIds);
  if (!sourceIds.length) return null;
  const query = compact(body.message || body.topic || body.sourceQuery);
  const search = searchLearnOSSources(ctx, {
    studentId,
    query,
    sourceIds,
    limit: 6,
    maxContextChars: 8000,
  });
  const refs = search.results.slice(0, 6).map((result) => result.ref);
  if (!refs.length) {
    return { sourceIds, refs, injected: false, skippedReason: "empty_results" };
  }

  const sessionPath = requestSessionPath(c, body);
  if (!sessionPath) {
    return { sourceIds, refs, injected: false, skippedReason: "no_session_path" };
  }
  if (typeof ctx.bus?.request !== "function") {
    return { sourceIds, refs, injected: false, skippedReason: "bus_unavailable" };
  }

  await ctx.bus.request("session:set-next-turn-context", {
    sessionPath,
    context: {
      beforeUser: {
        label: "learnos-sources",
        text: [
          "LearnOS selected source context for the next turn:",
          buildSourceContextText(refs),
        ].filter(Boolean).join("\n\n"),
      },
      metadata: {
        pluginId: ctx.pluginId || "education-core",
        kind: "learnos-source-context",
        studentId,
        sourceIds,
        chunkIds: refs.map((ref) => ref.chunkId),
      },
    },
    ownerPluginId: ctx.pluginId || "education-core",
    kind: "learnos-source-context",
    ttlMs: 30 * 60 * 1000,
  });
  return { sourceIds, refs, injected: true };
}

export default function registerLearnOSRoutes(app: any, _ctx: any) {
  app.get("/learnos/state", (c: any) => {
    const parsed = requireStudentId(c, c.req.query("studentId"));
    if (!parsed.ok) return parsed.error;
    return c.json({
      ok: true,
      product: "LearnOS",
      p0: true,
      studentId: parsed.studentId,
      stateSource: "education-core",
      stateStores: ["profile", "paths", "assessments", "resource-packs", "sidecar-events"],
    });
  });

  app.post("/learnos/turn", async (c: any) => {
    const body = await readBody(c);
    const parsed = requireStudentId(c, body.studentId);
    if (!parsed.ok) return parsed.error;
    const resourceGateMode = parseResourceGateMode(c, body.resourceGateMode);
    if ("error" in resourceGateMode) return resourceGateMode.error;
    let sourceContext: LearnOSTurnSourceContext | null = null;
    try {
      sourceContext = await buildTurnSourceContext(_ctx, c, body, parsed.studentId);
    } catch (error: any) {
      return c.json({ ok: false, error: error?.message || "invalid sources" }, 400);
    }
    const result = runLearnOSTurn({
      studentId: parsed.studentId,
      message: compact(body.message || body.learningSignal),
      topic: compact(body.topic),
      resourceGateMode: resourceGateMode.value,
      repeatedConfusionCount: asCount(body.repeatedConfusionCount),
      recentOfferCount: asCount(body.recentOfferCount),
      evidenceCount: asCount(body.evidenceCount || 1),
      userConfirmedProfile: body.userConfirmedProfile === true,
      explicitResourceRequest: body.explicitResourceRequest === true,
      practiceFailed: body.practiceFailed === true,
      pathRequiresResource: body.pathRequiresResource === true,
      sourceContext,
    });
    return c.json({ ok: true, studentId: parsed.studentId, result });
  });

  app.post("/learnos/review", async (c: any) => {
    const body = await readBody(c);
    const difficulty = parseDifficulty(c, body.difficulty);
    if ("error" in difficulty) return difficulty.error;
    const hallucinationRisk = parseRisk(c, body.hallucinationRisk, "hallucinationRisk");
    if ("error" in hallucinationRisk) return hallucinationRisk.error;
    const overloadRisk = parseRisk(c, body.overloadRisk, "overloadRisk");
    if ("error" in overloadRisk) return overloadRisk.error;
    const sourceRefs = parseSourceRefs(body.sourceRefs);
    const hasCourseSource = body.hasCourseSource === true || sourceRefs.some((ref) => ref.grounding === "course" || ref.grounding === "note");
    const review = reviewResourceCandidate({
      title: compact(body.title, "学习资源"),
      hasCourseSource,
      sourceRefs,
      matchesLearnerProfile: body.matchesLearnerProfile !== false,
      difficulty: difficulty.value,
      hallucinationRisk: hallucinationRisk.value,
      overloadRisk: overloadRisk.value,
    });
    return c.json({ ok: true, review });
  });

  app.post("/learnos/resource-choice", async (c: any) => {
    const body = await readBody(c);
    const parsed = requireStudentId(c, body.studentId);
    if (!parsed.ok) return parsed.error;
    const resourceGateMode = parseResourceGateMode(c, body.resourceGateMode);
    if ("error" in resourceGateMode) return resourceGateMode.error;
    const difficulty = parseDifficulty(c, body.difficulty);
    if ("error" in difficulty) return difficulty.error;
    const hallucinationRisk = parseRisk(c, body.hallucinationRisk, "hallucinationRisk");
    if ("error" in hallucinationRisk) return hallucinationRisk.error;
    const overloadRisk = parseRisk(c, body.overloadRisk, "overloadRisk");
    if ("error" in overloadRisk) return overloadRisk.error;
    const choiceId = compact(body.choiceId);
    const turn = runLearnOSTurn({
      studentId: parsed.studentId,
      message: compact(body.message || body.learningSignal),
      topic: compact(body.topic),
      resourceGateMode: resourceGateMode.value,
      repeatedConfusionCount: asCount(body.repeatedConfusionCount),
      recentOfferCount: asCount(body.recentOfferCount),
      evidenceCount: asCount(body.evidenceCount || 1),
      userConfirmedProfile: body.userConfirmedProfile === true,
      explicitResourceRequest: body.explicitResourceRequest === true,
      practiceFailed: body.practiceFailed === true,
      pathRequiresResource: body.pathRequiresResource === true,
    });

    if (!turn.offer.allowed || !hasChoice(turn.offer.choices, choiceId)) {
      return c.json({
        ok: false,
        error: "resource_gate_not_satisfied",
        reasonCode: turn.offer.reasonCode,
        summary: turn.offer.summary,
      }, 409);
    }

    if (choiceId === "continue_dialogue") {
      return c.json({
        ok: true,
        studentId: parsed.studentId,
        generated: false,
        result: {
          action: "continue_dialogue",
          collaborationSummary: "辅导智能体继续追问当前卡点，不生成额外资源。",
          writeBoundary: "不生成资源，不写入稳定画像；仅保留本轮学习观察。",
        },
      });
    }

    const resource = buildLightweightResource({
      choiceId,
      topic: compact(body.topic),
      message: compact(body.message || body.learningSignal),
    });
    const sourceRefs = parseSourceRefs(body.sourceRefs);
    const hasCourseSource = body.hasCourseSource === true || sourceRefs.some((ref) => ref.grounding === "course" || ref.grounding === "note");
    const resourceWithSources = sourceRefs.length > 0 ? { ...resource, sourceRefs } : resource;
    const review = reviewResourceCandidate({
      title: resource.title,
      hasCourseSource,
      sourceRefs,
      matchesLearnerProfile: body.matchesLearnerProfile !== false,
      difficulty: difficulty.value,
      hallucinationRisk: hallucinationRisk.value,
      overloadRisk: overloadRisk.value,
    });

    return c.json({
      ok: true,
      studentId: parsed.studentId,
      generated: true,
      result: {
        action: choiceId,
        resource: resourceWithSources,
        review,
        collaborationSummary: collaborationForChoice(choiceId),
        writeBoundary: review.status === "pass"
          ? "可以挂到学习会话；画像与路径写入仍需独立证据。"
          : "先进入审查抽屉，不挂到学习会话。",
      },
    });
  });
}
