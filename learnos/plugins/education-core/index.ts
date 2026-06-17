import {
  EDUCATION_CORE_CAPABILITIES,
  EDUCATION_CORE_TOOL_NAMES,
} from "./lib/contracts.ts";
import { createEducationAutomationBridge } from "./lib/education-automation.ts";
import { EDUCATION_EVENT_TOPICS } from "./lib/event-topics.ts";
import { createEducationResourcePackConvergence } from "./lib/resource-pack-convergence.ts";
import { createEducationSidecarConsumptionBridge } from "./lib/sidecar-consumption-bridge.ts";

const HEALTH_REQUEST_TYPE = "education-core:health";
const HANA_BUS_SKIP = Symbol.for("hana.event-bus.skip");

function healthPayload(ctx) {
  return {
    ok: true,
    plugin: ctx.pluginId,
    tools: [...EDUCATION_CORE_TOOL_NAMES],
    capabilities: [...EDUCATION_CORE_CAPABILITIES],
    eventTopics: [...EDUCATION_EVENT_TOPICS],
  };
}

export default class EducationCorePlugin {
  declare ctx: any;
  declare register: (disposable: () => void) => void;

  async onload() {
    const ctx = this.ctx;
    if (ctx.bus?.handle) {
      this.register(ctx.bus.handle(HEALTH_REQUEST_TYPE, (payload) => {
        if (payload && typeof payload === "object" && "pluginId" in payload && payload.pluginId !== ctx.pluginId) {
          return HANA_BUS_SKIP;
        }
        return healthPayload(ctx);
      }));
    }
    this.register(createEducationAutomationBridge(ctx));
    this.register(createEducationResourcePackConvergence(ctx));
    this.register(createEducationSidecarConsumptionBridge(ctx));
    ctx.log.info("education-core plugin loaded");
  }

  async onunload() {
    this.ctx.log.info("education-core plugin unloaded");
  }
}
