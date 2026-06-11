import {
  EDUCATION_CORE_CAPABILITIES,
  EDUCATION_CORE_TOOL_NAMES,
} from "../lib/contracts.ts";
import { EDUCATION_EVENT_TOPICS } from "../lib/event-topics.ts";

export default function registerEducationHealthRoute(app, ctx) {
  app.get("/health", (c) => c.json({
    ok: true,
    plugin: ctx.pluginId,
    tools: [...EDUCATION_CORE_TOOL_NAMES],
    capabilities: [...EDUCATION_CORE_CAPABILITIES],
    eventTopics: [...EDUCATION_EVENT_TOPICS],
  }));
}
