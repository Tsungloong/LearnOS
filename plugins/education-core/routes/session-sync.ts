import { execute as analyzeStudentProfile } from "../tools/analyze-student-profile.ts";
import { EDUCATION_ERROR_CODE } from "../../../shared/education-contract.ts";
import { appendEducationSidecarEvent, buildThresholdEvent } from "../lib/sidecar-store.ts";
import { assertSafeStudentId } from "../lib/education-ids.ts";
import { evaluateEducationSemantics } from "../lib/semantic-evaluator.ts";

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
  const rawContent = message.content;
  const content = Array.isArray(rawContent)
    ? rawContent.map((part) => {
      if (!part || typeof part !== "object") return "";
      if (typeof part.text === "string") return part.text;
      if (typeof part.thinking === "string") return part.thinking;
      if (typeof part.content === "string") return part.content;
      return "";
    }).filter(Boolean).join(" ")
    : compact(rawContent);
  if (!content) return "";
  return `${role}: ${content}`;
}

function meaningfulValues(dimension: any) {
  if (!dimension || typeof dimension !== "object") return [];
  const values = Array.isArray(dimension.values) ? dimension.values : [];
  return values
    .map((value) => compact(value))
    .filter((value) => value && !/(\u5f85\u89c2\u5bdf|\u5f85\u8bc4\u4f30|\u672a\u660e\u786e)/.test(value));
}

function profileChangeReasons(profile: any, fallbackReason: string) {
  const dimensions = Array.isArray(profile?.dimensions) ? profile.dimensions : [];
  const byKey = new Map(dimensions.map((dimension: any) => [dimension?.key, dimension]));
  const subjects = meaningfulValues(byKey.get("subjects"));
  const weaknesses = meaningfulValues(byKey.get("weaknesses"));
  const errors = meaningfulValues(byKey.get("error_patterns"));
  const preferences = meaningfulValues(byKey.get("preferences"));
  const evidence = dimensions
    .flatMap((dimension: any) => Array.isArray(dimension?.evidence) ? dimension.evidence : [])
    .map((item: unknown) => compact(item))
    .filter(Boolean);
  const reasons = [
    subjects.length ? `\u5b66\u4e60\u4e3b\u9898\uff1a${subjects.slice(0, 3).join("\u3001")}` : "",
    weaknesses.length ? `\u672c\u8f6e\u77ed\u677f\uff1a${weaknesses.slice(0, 3).join("\u3001")}` : "",
    errors.length ? `\u53ef\u8ddf\u8e2a\u6613\u9519\uff1a${errors.slice(0, 3).join("\u3001")}` : "",
    preferences.length ? `\u9002\u5408\u7684\u8f85\u5b66\u65b9\u5f0f\uff1a${preferences.slice(0, 2).join("\u3001")}` : "",
    evidence.length ? `\u6700\u8fd1\u8bc1\u636e\uff1a${evidence[0]}` : "",
    "\u53ea\u5199\u5165 education-core \u753b\u50cf\u6295\u5f71\uff1b\u957f\u671f\u8bb0\u5fc6\u4ecd\u6309\u8bb0\u5fc6\u7b56\u7565\u5904\u7406\u3002",
  ].filter(Boolean);
  return reasons.length > 1 ? reasons : [fallbackReason];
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
          code: EDUCATION_ERROR_CODE.SESSION_SYNC_REQUIRES_SESSION_PATH,
          message: "\u5f53\u524d\u6559\u80b2\u5de5\u4f5c\u53f0\u6ca1\u6709\u7ed1\u5b9a\u5bf9\u8bdd\uff0c\u65e0\u6cd5\u8bfb\u53d6\u5bf9\u8bdd\u5386\u53f2\u3002",
        },
      }, 400);
    }
    if (typeof ctx.bus?.request !== "function") {
      return c.json({
        ok: false,
        error: {
          code: EDUCATION_ERROR_CODE.SESSION_SYNC_BUS_UNAVAILABLE,
          message: "\u5f53\u524d\u8fd0\u884c\u6001\u6ca1\u6709\u5f00\u653e session:history \u80fd\u529b\u3002",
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
          code: EDUCATION_ERROR_CODE.SESSION_HISTORY_READ_FAILED,
          message: error?.message || "\u8bfb\u53d6\u5f53\u524d\u4f1a\u8bdd\u5386\u53f2\u5931\u8d25\u3002",
        },
      }, 502);
    }

    const messages = Array.isArray(history?.messages) ? history.messages : [];
    const userMessages = messages.filter((message: any) => message?.role === "user");
    const conversationText = messages.map(messageText).filter(Boolean).join("\n");
    const userConversationText = userMessages.map(messageText).filter(Boolean).join("\n");
    const agentId = compact(body.agentId || ctx.agentId || "hanako");
    const semantic = await evaluateEducationSemantics({
      conversationText: userConversationText || conversationText,
      summary: body.summary,
      sessionPath,
      agentId,
    }, { ...ctx, pluginId: ctx.pluginId || "education-core" });
    const semanticPass = body.force === true || (semantic.is_learning_context && semantic.confidence >= 0.55);
    if (!semanticPass) {
      const state = body.recordThresholdMiss === true
        ? appendEducationSidecarEvent(ctx, studentId, buildThresholdEvent({
          type: "threshold_checked",
          triggerSource: "session_sync",
          summary: "\u5f53\u524d\u4f1a\u8bdd\u672a\u8fbe\u5230\u6559\u80b2\u753b\u50cf\u540c\u6b65\u9608\u503c\u3002",
          reasons: [
            `\u8bed\u4e49\u8bc4\u4f30\uff1a${semantic.source}\uff0c\u7f6e\u4fe1\u5ea6 ${semantic.confidence}\u3002`,
            semantic.fallbackReason ? `\u56de\u9000\u539f\u56e0\uff1a${semantic.fallbackReason}\u3002` : "\u6a21\u578b\u672a\u5224\u5b9a\u4e3a\u660e\u786e\u5b66\u4e60\u573a\u666f\u3002",
            "\u672a\u5199\u5165\u6559\u80b2\u753b\u50cf\uff0c\u907f\u514d\u628a\u666e\u901a\u804a\u5929\u6c61\u67d3\u4e3a\u957f\u671f\u5b66\u4e60\u753b\u50cf\u3002",
          ],
          resourceGateMode: "strict_review",
          level: "observe",
        }))
        : null;
      return c.json({
        ok: true,
        synced: false,
        studentId,
        sessionPath,
        reason: semantic.is_learning_context ? "semantic_confidence_below_threshold" : "semantic_not_learning_context",
        semantic,
        userMessageCount: userMessages.length,
        state,
      });
    }

    const result = await analyzeStudentProfile({
      studentId,
      conversationText: userConversationText || conversationText,
      summary: body.summary,
      semanticEvaluation: semantic,
      memoryPolicy: body.memoryPolicy || "profile_projection",
      memoryConfirmed: body.memoryConfirmed === true,
    }, {
      ...ctx,
      sessionPath,
      agentId,
    });
    const educationResult = (result as any)?.details?.education || {};

    const state = appendEducationSidecarEvent(ctx, studentId, buildThresholdEvent({
      type: "observation_created",
      triggerSource: "session_sync",
      summary: "\u4ece\u5f53\u524d\u5bf9\u8bdd\u63d0\u53d6\u5230\u53ef\u5ba1\u67e5\u7684\u5b66\u4e60\u753b\u50cf\u53d8\u5316\u3002",
      reasons: [
        `\u8bed\u4e49\u8bc4\u4f30\uff1a${semantic.source}\uff0c\u7f6e\u4fe1\u5ea6 ${semantic.confidence}\u3002`,
        semantic.topic ? `\u8bc6\u522b\u4e3b\u9898\uff1a${semantic.topic}\u3002` : "",
        ...profileChangeReasons(educationResult.profile, "\u6a21\u578b\u8bc4\u4f30\u901a\u8fc7\uff0c\u4f46\u4ecd\u9700\u8981\u66f4\u591a\u8bc1\u636e\u7a33\u5b9a\u753b\u50cf\u3002"),
        semantic.recommended_next_step ? `\u5efa\u8bae\u4e0b\u4e00\u6b65\uff1a${semantic.recommended_next_step}` : "",
      ].filter(Boolean),
      resourceGateMode: body.resourceGateMode || "strict_review",
      level: "observe",
    }));

    return c.json({
      ok: true,
      synced: true,
      studentId,
      sessionPath,
      reason: body.force === true ? "explicit_force" : "semantic_learning_context",
      semantic,
      userMessageCount: userMessages.length,
      profile: educationResult.profile || null,
      state,
    });
  });
}
