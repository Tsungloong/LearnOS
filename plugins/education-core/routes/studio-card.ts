import { searchLearnOSSources } from "./sources.ts";

type StudioCardKind = "quiz" | "analogy" | "practical";

const KIND_LABEL: Record<StudioCardKind, string> = {
  quiz: "自测卡",
  analogy: "类比卡",
  practical: "实操卡",
};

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

function parseKind(value: unknown): StudioCardKind {
  return value === "analogy" || value === "practical" ? value : "quiz";
}

function parseSourceIds(value: unknown) {
  if (!Array.isArray(value)) return [];
  return [...new Set(value.map((item) => compact(item)).filter(Boolean))];
}

function noteContext(body: Record<string, any>) {
  const notes = Array.isArray(body.notes) ? body.notes : [];
  return notes
    .map((item: any, index: number) => {
      const record = asRecord(item);
      const title = compact(record.title, `note ${index + 1}`);
      const content = compact(record.content).slice(0, 1200);
      return content ? `[note:${index + 1}] ${title}\n${content}` : "";
    })
    .filter(Boolean)
    .join("\n\n")
    .slice(0, 4000);
}

function chunkContext(results: any[]) {
  return results.map((result, index) => [
    `[source:${index + 1}] ${result.ref?.title || "source"}${result.ref?.locator ? ` (${result.ref.locator})` : ""}`,
    compact(result.chunk?.text).slice(0, 1600),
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

function parseModelCard(text: string, kind: StudioCardKind) {
  try {
    const parsed = JSON.parse(text);
    const record = asRecord(parsed);
    const title = compact(record.title);
    const content = compact(record.content);
    const mermaid = compact(record.mermaid);
    if (title && content) {
      return {
        title,
        content,
        ...(kind === "analogy" && mermaid ? { mermaid } : {}),
      };
    }
  } catch {
    // Plain text model output is accepted below.
  }
  return {
    title: KIND_LABEL[kind],
    content: text,
  };
}

async function sampleModel(ctx: any, input: { kind: StudioCardKind; sourceContext: string; notes: string }) {
  const sample = ctx?.model?.sample;
  if (typeof sample !== "function") throw new Error("model.sample capability is unavailable");
  const result = await sample.call(ctx.model, {
    messages: [
      {
        role: "system",
        content: "你只根据用户提供的笔记和来源 chunks 生成研学卡片。输出 JSON：{\"title\":\"\",\"content\":\"\",\"mermaid\":\"\"}。没有证据就写明暂缺证据，不要编造外部系统或技术栈。",
      },
      {
        role: "user",
        content: [
          `卡片类型：${input.kind}`,
          input.notes ? `选中笔记：\n${input.notes}` : "选中笔记：无",
          `来源 chunks：\n${input.sourceContext}`,
        ].join("\n\n"),
      },
    ],
    temperature: 0.35,
    maxTokens: 500,
  });
  const text = extractSampleText(result);
  if (!text) throw new Error("model.sample returned empty text");
  return parseModelCard(text.slice(0, 2000), input.kind);
}

export default function registerEducationStudioCardRoutes(app: any, ctx: any) {
  app.post("/studio-card", async (c: any) => {
    const body = await readBody(c);
    const kind = parseKind(body.kind);
    const sourceIds = parseSourceIds(body.sourceIds);
    if (!sourceIds.length) return c.json({ ok: false, error: "no_ready_sources" }, 422);

    const search = searchLearnOSSources(ctx, {
      studentId: compact(body.studentId, "self"),
      query: `${kind} ${noteContext(body)}`.slice(0, 800),
      sourceIds,
      limit: 5,
      minScore: 0,
      maxContextChars: 6000,
    });
    const results = search.results.slice(0, 5);
    if (!results.length) return c.json({ ok: false, error: "no_ready_sources" }, 422);

    try {
      const card = await sampleModel(ctx, {
        kind,
        sourceContext: chunkContext(results),
        notes: noteContext(body),
      });
      return c.json({ ok: true, card, sourceRefs: results.map((result) => result.ref) });
    } catch (error: any) {
      return c.json({ ok: false, error: `model.sample failed: ${error?.message || String(error)}` }, 503);
    }
  });
}
