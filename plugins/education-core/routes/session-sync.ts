import { execute as analyzeStudentProfile } from "../tools/analyze-student-profile.ts";
import { appendEducationSidecarEvent, buildThresholdEvent } from "../lib/sidecar-store.ts";
import { assertSafeStudentId } from "../lib/education-ids.ts";

function compact(value: unknown, fallback = "") {
  const text = String(value ?? "").replace(/\s+/g, " ").trim();
  return text || fallback;
}

function requestSessionPath(c: any, body: any = {}) {
  try {
    const bound = compact(c.get?.("sessionPath"));
    if (bound) return bound;
  } catch {}
  try {
    const requestContext = c.get?.("pluginRequestContext");
    const bound = compact(requestContext?.sessionPath);
    if (bound) return bound;
  } catch {}
  return compact(body.sessionPath || c.req.query("sessionPath"));
}

async function readBody(c: any) {
  try {
    const body = await c.req.json();
    return body && typeof body === "object" && !Array.isArray(body) ? body : {};
  } catch {
    return {};
  }
}

function messageText(message: any) {
  if (!message || typeof message !== "object") return "";
  const role = compact(message.role);
  const content = compact(message.content);
  if (!content) return "";
  return `${role}: ${content}`;
}

function learningSignalScore(text: string) {
  const lower = text.toLowerCase();
  const terms = [
    "学习",
    "自学",
    "课程",
    "知识",
    "掌握",
    "薄弱",
    "不会",
    "卡住",
    "练习",
    "错题",
    "复盘",
    "typescript",
    "javascript",
    "python",
    "算法",
    "数学",
    "英语",
    "考试",
    "入门",
    "项目",
    "概念",
    "理解",
  ];
  return terms.reduce((score, term) => score + (lower.includes(term.toLowerCase()) ? 1 : 0), 0);
}

function shouldSync(conversationText: string, body: any) {
  if (body.force === true) return { ok: true, reason: "explicit_force" };
  const score = learningSignalScore(conversationText);
  if (score >= 2 && conversationText.length >= 24) {
    return { ok: true, reason: `learning_signal_score_${score}` };
  }
  return { ok: false, reason: "no_strong_learning_signal", score };
}

export default function registerEducationSessionSyncRoutes(app: any, ctx: any) {
  app.post("/session-sync", async (c: any) => {
    const body = await readBody(c);
    const studentId = assertSafeStudentId(compact(body.studentId, "self"));
    const sessionPath = requestSessionPath(c, body);
    if (!sessionPath) {
      return c.json({
        ok: false,
        error: {
          code: "EDUCATION_SESSION_SYNC_REQUIRES_SESSION_PATH",
          message: "当前教育工作台没有绑定 Hana 会话，无法读取对话历史。",
        },
      }, 400);
    }
    if (typeof ctx.bus?.request !== "function") {
      return c.json({
        ok: false,
        error: {
          code: "EDUCATION_SESSION_SYNC_BUS_UNAVAILABLE",
          message: "当前运行态没有开放 session:history 能力。",
        },
      }, 503);
    }

    let history: any;
    try {
      history = await ctx.bus.request("session:history", {
        sessionPath,
        limit: Number.isFinite(Number(body.limit)) ? Number(body.limit) : 12,
        ownerPluginId: ctx.pluginId || "education-core",
      });
    } catch (error: any) {
      return c.json({
        ok: false,
        error: {
          code: "EDUCATION_SESSION_HISTORY_READ_FAILED",
          message: error?.message || "读取当前会话历史失败。",
        },
      }, 502);
    }

    const messages = Array.isArray(history?.messages) ? history.messages : [];
    const userMessages = messages.filter((message: any) => message?.role === "user");
    const conversationText = messages.map(messageText).filter(Boolean).join("\n");
    const gate = shouldSync(conversationText, body);
    if (!gate.ok) {
      const state = appendEducationSidecarEvent(ctx, studentId, buildThresholdEvent({
        type: "threshold_checked",
        triggerSource: "session_sync",
        summary: "当前会话未达到教育画像同步阈值。",
        reasons: [
          "没有检测到足够明确的学习目标、薄弱点、练习证据或课程主题。",
          "未写入教育画像，避免把普通聊天污染为长期学习画像。",
        ],
        resourceGateMode: "strict_review",
        level: "observe",
      }));
      return c.json({
        ok: true,
        synced: false,
        studentId,
        sessionPath,
        reason: gate.reason,
        score: gate.score,
        userMessageCount: userMessages.length,
        state,
      });
    }

    const result = await analyzeStudentProfile({
      studentId,
      conversationText,
      summary: body.summary,
      memoryPolicy: body.memoryPolicy || "profile_projection",
      memoryConfirmed: body.memoryConfirmed === true,
    }, {
      ...ctx,
      sessionPath,
      agentId: compact(body.agentId || ctx.agentId || "hanako"),
    });

    const state = appendEducationSidecarEvent(ctx, studentId, buildThresholdEvent({
      type: "observation_created",
      triggerSource: "session_sync",
      summary: "已从当前 Hana 对话同步学习画像投影。",
      reasons: [
        `读取最近 ${messages.length} 条会话消息，其中用户消息 ${userMessages.length} 条。`,
        `触发原因：${gate.reason}。`,
        "只写入 education-core 画像投影；长期 Hana 记忆仍按记忆策略处理。",
      ],
      resourceGateMode: body.resourceGateMode || "strict_review",
      level: "observe",
    }));

    const educationResult = (result as any)?.details?.education || {};
    return c.json({
      ok: true,
      synced: true,
      studentId,
      sessionPath,
      reason: gate.reason,
      userMessageCount: userMessages.length,
      profile: educationResult.profile || null,
      state,
    });
  });
}
