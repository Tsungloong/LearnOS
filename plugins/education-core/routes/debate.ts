import fs from "node:fs";
import path from "node:path";
import { assertSafeStudentId } from "../lib/education-ids.ts";
import { createArtifact } from "../lib/artifacts/artifact-store.ts";
import { searchLearnOSSources } from "./sources.ts";
import type { LearnOSSourceSearchResult } from "../../../shared/learnos-sources.ts";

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

function requireStudentId(c: any, value: unknown) {
  try {
    return { ok: true as const, studentId: assertSafeStudentId(compact(value, "self")) };
  } catch (error: any) {
    return { ok: false as const, error: c.json({ ok: false, error: error?.message || "invalid studentId" }, 400) };
  }
}

function parseSourceIds(value: unknown) {
  if (!Array.isArray(value)) return [];
  return [...new Set(value.map((item) => compact(item)).filter(Boolean))];
}

function pluginDir(ctx: any) {
  return typeof ctx?.pluginDir === "string" ? ctx.pluginDir : path.resolve("plugins", "education-core");
}

function readIdentity(ctx: any, agentId: "lan" | "yu") {
  const filePath = path.join(pluginDir(ctx), "agent-templates", agentId, "identity.md");
  return fs.readFileSync(filePath, "utf-8").slice(0, 2000);
}

function sanitizePromptText(value: string) {
  return value
    .replace(/```[\s\S]*?```/g, "")
    .replace(/[\u0000-\u0008\u000B\u000C\u000E-\u001F\u007F]/g, "")
    .trim();
}

function buildChunkContext(results: LearnOSSourceSearchResult[]) {
  return results.map((result, index) => [
    `[${index + 1}] ${result.ref.title}${result.ref.locator ? ` (${result.ref.locator})` : ""}`,
    sanitizePromptText(result.chunk.text).slice(0, 1800),
  ].join("\n")).join("\n\n").slice(0, 6000);
}

function extractSampleText(result: any) {
  if (typeof result === "string") return compact(result);
  if (typeof result?.text === "string") return compact(result.text);
  if (typeof result?.content === "string") return compact(result.content);
  if (Array.isArray(result?.content)) {
    return compact(result.content.map((part: any) => typeof part?.text === "string" ? part.text : "").join("\n"));
  }
  return "";
}

async function sampleModel(ctx: any, input: { system: string; prompt: string }) {
  const sample = ctx?.model?.sample;
  if (typeof sample !== "function") {
    throw new Error("model.sample capability is unavailable");
  }
  const result = await sample.call(ctx.model, {
    messages: [
      { role: "system", content: input.system },
      { role: "user", content: input.prompt },
    ],
    temperature: 0.4,
    maxTokens: 300,
  });
  const text = extractSampleText(result);
  if (!text) throw new Error("model.sample returned empty text");
  return text.slice(0, 220);
}

function buildLanPrompt(topic: string, sourceContext: string, userStance: string) {
  return [
    `辩题：${topic}`,
    userStance ? `用户立场：${userStance}` : "",
    "请基于下面来源立论。要求：中文，200字以内，必须援引来源 chunk 的具体内容，不要编造来源外信息。",
    "来源 chunks：",
    sourceContext,
  ].filter(Boolean).join("\n\n");
}

function buildYuPrompt(topic: string, sourceContext: string, lanText: string) {
  return [
    `辩题：${topic}`,
    "岚的发言：",
    lanText,
    "请针对岚的发言反驳或质疑。要求：中文，200字以内，必须援引来源 chunk 的具体内容，不要编造来源外信息。",
    "来源 chunks：",
    sourceContext,
  ].join("\n\n");
}

export default function registerEducationDebateRoutes(app: any, ctx: any) {
  app.post("/debate", async (c: any) => {
    const body = await readBody(c);
    const parsed = requireStudentId(c, body.studentId);
    if (!parsed.ok) return parsed.error;

    const sourceIds = parseSourceIds(body.sourceIds);
    if (!sourceIds.length) {
      return c.json({ ok: false, error: "no_ready_sources", message: "需先勾选已解析的学习材料" }, 422);
    }

    let search;
    try {
      const topic = compact(body.topic || body.userStance, "学习材料辩论");
      search = searchLearnOSSources(ctx, {
        studentId: parsed.studentId,
        query: topic,
        sourceIds,
        limit: 4,
        minScore: 0,
        maxContextChars: 6000,
      });
    } catch (error: any) {
      return c.json({ ok: false, error: error?.message || "invalid sources" }, 400);
    }

    const results = search.results.slice(0, 4);
    if (!results.length) {
      return c.json({ ok: false, error: "no_ready_sources", message: "需先勾选已解析的学习材料" }, 422);
    }

    const topic = compact(body.topic, "学习材料辩论");
    const userStance = compact(body.userStance);
    const sourceContext = buildChunkContext(results);

    try {
      const lanIdentity = readIdentity(ctx, "lan");
      const yuIdentity = readIdentity(ctx, "yu");
      const lanText = await sampleModel(ctx, {
        system: `${lanIdentity}\n\n你只能根据用户消息中的来源 chunks 发言。`,
        prompt: buildLanPrompt(topic, sourceContext, userStance),
      });
      const yuText = await sampleModel(ctx, {
        system: `${yuIdentity}\n\n你只能根据用户消息中的来源 chunks 发言。`,
        prompt: buildYuPrompt(topic, sourceContext, lanText),
      });
      const rounds = [
        { role: "lan" as const, text: lanText },
        { role: "yu" as const, text: yuText },
      ];
      const sourceRefs = results.map((result) => result.ref);
      const artifact = createArtifact(ctx, {
        studentId: parsed.studentId,
        kind: "debate",
        title: topic,
        payload: {
          topic,
          rounds,
          sourceRefs,
        },
        sourceIds,
        sourceRefs,
      });
      return c.json({ ok: true, studentId: parsed.studentId, artifact });
    } catch (error: any) {
      return c.json({
        ok: false,
        error: `model.sample failed: ${error?.message || String(error)}`,
      }, 503);
    }
  });
}
