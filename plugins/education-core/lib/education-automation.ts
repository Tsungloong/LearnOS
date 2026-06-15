import {
  EDUCATION_ASSESSMENT_DONE,
  EDUCATION_EVENT_TOPICS,
  EDUCATION_PROFILE_UPDATED,
  EDUCATION_RESOURCE_PACK_READY,
} from "./event-topics.ts";

export const EDUCATION_TODO_PUSH_REQUEST = "education:todo-push";
export const EDUCATION_NOTIFY_REQUEST = "education:notify";

const DEFAULT_BACKGROUND_KIND = "education-automation";
const DEFAULT_VISIBILITY = "plugin_private";

function asRecord(value: unknown): Record<string, any> {
  return value && typeof value === "object" && !Array.isArray(value) ? value as Record<string, any> : {};
}

function textOrNull(value: unknown) {
  return typeof value === "string" && value.trim() ? value.trim() : null;
}

function firstText(...values: unknown[]) {
  for (const value of values) {
    const text = textOrNull(value);
    if (text) return text;
  }
  return null;
}

function eventSessionPath(event: Record<string, any>, scopedSessionPath?: string | null) {
  return firstText(event.sessionPath, scopedSessionPath);
}

function requestIfAvailable(ctx: any, type: string, payload: Record<string, any>) {
  if (!ctx.bus?.request) return Promise.resolve({ skipped: true, reason: "bus_request_unavailable" });
  if (typeof ctx.bus.hasHandler === "function" && !ctx.bus.hasHandler(type)) {
    return Promise.resolve({ skipped: true, reason: "no_handler", type });
  }
  return ctx.bus.request(type, payload);
}

function buildAssessmentPrompt(event: Record<string, any>) {
  const assessment = asRecord(event.assessment);
  const path = asRecord(event.path);
  const masteryUpdates = Array.isArray(assessment.masteryUpdates)
    ? assessment.masteryUpdates
        .map((item) => {
          const topic = firstText(item?.topic) || "unknown topic";
          const mastery = typeof item?.mastery === "number" ? ` (${Math.round(item.mastery * 100)}%)` : "";
          return `- ${topic}${mastery}`;
        })
        .join("\n")
    : "";
  const errors = Array.isArray(assessment.errorPatterns)
    ? assessment.errorPatterns.map((item) => `- ${String(item)}`).join("\n")
    : "";
  const topic = firstText(assessment.topic, event.topic, path.courseGoal) || "current learning goal";
  return [
    "Education automation event: an assessment has completed.",
    "",
    `Student: ${firstText(event.studentId) || "unknown"}`,
    `Topic: ${topic}`,
    `Assessment ID: ${firstText(assessment.assessmentId) || "unknown"}`,
    "",
    "Next action:",
    "Review the assessment result, identify the most useful next learning intervention, and prepare a concise teacher-facing follow-up.",
    "",
    masteryUpdates ? `Mastery updates:\n${masteryUpdates}` : "",
    errors ? `Error patterns:\n${errors}` : "",
  ].filter(Boolean).join("\n");
}

function buildTodoPrompt(event: Record<string, any>, todos: any[]) {
  return [
    "Education automation event: the student profile has changed.",
    "",
    `Student: ${firstText(event.studentId) || "unknown"}`,
    "",
    "Next action:",
    "Call the todo_write tool with the following todo items, then briefly confirm the update.",
    "",
    JSON.stringify({ todos }, null, 2),
  ].join("\n");
}

function buildNotifyPrompt(payload: Record<string, any>) {
  return [
    "Education automation event: a learning resource suggestion is ready.",
    "",
    "Next action:",
    "Call the notify tool with the following notification payload, then briefly confirm the delivery result.",
    "",
    JSON.stringify({
      title: payload.title,
      body: payload.body,
      audience: "owner",
      contextPolicy: "record_when_delivered",
    }, null, 2),
  ].join("\n");
}

function todosFromProfileEvent(event: Record<string, any>) {
  if (Array.isArray(event.todos)) return event.todos;
  const profile = asRecord(event.profile);
  const weaknesses = Array.isArray(profile.dimensions)
    ? profile.dimensions.find((dimension) => dimension?.key === "weaknesses")
    : null;
  const values = Array.isArray(weaknesses?.values) ? weaknesses.values : [];
  const studentId = firstText(event.studentId) || "student";
  if (values.length > 0) {
    return [{
      content: `Review ${studentId} weakness signals: ${values.map(String).join(", ")}`,
      activeForm: `Reviewing ${studentId} weakness signals`,
      status: "pending",
    }];
  }
  if (Array.isArray(event.pinCandidates) && event.pinCandidates.length > 0) {
    return [{
      content: `Review ${studentId} updated learning profile pins`,
      activeForm: `Reviewing ${studentId} profile pins`,
      status: "pending",
    }];
  }
  return [{
    content: `Review ${studentId} updated learning profile`,
    activeForm: `Reviewing ${studentId} learning profile`,
    status: "pending",
  }];
}

async function runBackgroundAgent(
  ctx: any,
  event: Record<string, any>,
  scopedSessionPath?: string | null,
  options: { prompt?: string; action?: string } = {},
) {
  const agentId = firstText(event.agentId, ctx.agentId);
  const sourceSessionPath = eventSessionPath(event, scopedSessionPath);
  const createPayload = {
    ...(agentId ? { agentId } : {}),
    ownerPluginId: ctx.pluginId,
    kind: DEFAULT_BACKGROUND_KIND,
    visibility: DEFAULT_VISIBILITY,
    permissionMode: "operate",
    memoryEnabled: true,
  };
  const created = await requestIfAvailable(ctx, "session:create", createPayload);
  const sessionPath = firstText(created?.sessionPath, created?.path);
  if (!sessionPath) return { skipped: true, reason: "session_create_unavailable", create: created };
  return requestIfAvailable(ctx, "session:send", {
    sessionPath,
    text: options.prompt || buildAssessmentPrompt(event),
    context: {
      metadata: {
        pluginId: ctx.pluginId,
        sourceEventType: event.type,
        sourceAction: options.action || "background-agent-run",
        sourceSessionPath,
        studentId: firstText(event.studentId),
      },
    },
  });
}

async function pushTodo(ctx: any, event: Record<string, any>, scopedSessionPath?: string | null) {
  const todos = todosFromProfileEvent(event);
  const payload = {
    sourceEventType: event.type,
    studentId: firstText(event.studentId),
    sessionPath: eventSessionPath(event, scopedSessionPath),
    todos,
    profile: event.profile || null,
    pinCandidates: Array.isArray(event.pinCandidates) ? event.pinCandidates : [],
  };
  const direct = await requestIfAvailable(ctx, EDUCATION_TODO_PUSH_REQUEST, payload);
  if (direct?.skipped && direct.reason === "no_handler") {
    return runBackgroundAgent(ctx, event, scopedSessionPath, {
      action: "todo-push",
      prompt: buildTodoPrompt(event, todos),
    });
  }
  return direct;
}

async function notifyReadyResourcePack(ctx: any, event: Record<string, any>, scopedSessionPath?: string | null) {
  if (event.notificationHandled === true) {
    return { skipped: true, reason: "notification_already_handled" };
  }
  const resourcePack = asRecord(event.resourcePack);
  const title = firstText(resourcePack.title, resourcePack.name, resourcePack.packId, "Learning resource suggestion");
  const studentId = firstText(event.studentId) || "self";
  const payload = {
    sourceEventType: event.type,
    studentId,
    sessionPath: eventSessionPath(event, scopedSessionPath),
    title: `${title} is ready`,
    body: `Learning resource suggestion for ${studentId} is ready for review or delivery.`,
    resourcePack,
  };
  const direct = await requestIfAvailable(ctx, EDUCATION_NOTIFY_REQUEST, payload);
  if (direct?.skipped && direct.reason === "no_handler") {
    return runBackgroundAgent(ctx, event, scopedSessionPath, {
      action: "notify",
      prompt: buildNotifyPrompt(payload),
    });
  }
  return direct;
}

async function handleEducationEvent(ctx: any, rawEvent: unknown, scopedSessionPath?: string | null) {
  const event = asRecord(rawEvent);
  if (event.type === EDUCATION_PROFILE_UPDATED) return pushTodo(ctx, event, scopedSessionPath);
  if (event.type === EDUCATION_ASSESSMENT_DONE) return runBackgroundAgent(ctx, event, scopedSessionPath);
  if (event.type === EDUCATION_RESOURCE_PACK_READY) return notifyReadyResourcePack(ctx, event, scopedSessionPath);
  return { skipped: true, reason: "unsupported_event" };
}

export function createEducationAutomationBridge(ctx: any) {
  if (!ctx.bus?.subscribe) {
    ctx.log?.warn?.("education automation bridge skipped: bus subscribe unavailable");
    return () => {};
  }
  const unsubscribe = ctx.bus.subscribe((event, scopedSessionPath) => {
    void handleEducationEvent(ctx, event, scopedSessionPath).catch((err) => {
      ctx.log?.error?.(`education automation bridge failed: ${err?.message || err}`);
    });
  }, { types: EDUCATION_EVENT_TOPICS });
  return unsubscribe;
}
