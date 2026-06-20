#!/usr/bin/env node
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { EDUCATION_SMOKE_STATUS } from "./education-smoke-config.mjs";

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const ROOT = path.resolve(__dirname, "..");
const SMOKE_STATUS_PATH = process.env.LEARNOS_GUI_SMOKE_STATUS_PATH
  ? path.resolve(process.env.LEARNOS_GUI_SMOKE_STATUS_PATH)
  : path.join(ROOT, "build", "education-smoke-status.json");
const REQUIRED_SOURCE = "automated-gui-cdp";

function fail(message) {
  console.error(`[education-gui-smoke-gate] ${message}`);
  console.error("[education-gui-smoke-gate] Run npm run smoke:education:gui before Windows education packaging.");
  process.exit(1);
}

if (!fs.existsSync(SMOKE_STATUS_PATH)) {
  fail(`Missing ${path.relative(ROOT, SMOKE_STATUS_PATH) || SMOKE_STATUS_PATH}.`);
}

let smokeStatus;
try {
  smokeStatus = JSON.parse(fs.readFileSync(SMOKE_STATUS_PATH, "utf-8"));
} catch (error) {
  const message = error instanceof Error ? error.message : String(error);
  fail(`Invalid smoke status JSON at ${path.relative(ROOT, SMOKE_STATUS_PATH) || SMOKE_STATUS_PATH}: ${message}`);
}

if (smokeStatus.automatedStatus !== EDUCATION_SMOKE_STATUS.PASSED) {
  fail(`automatedStatus must be "passed"; found ${JSON.stringify(smokeStatus.automatedStatus ?? null)}.`);
}

if (smokeStatus.sourceOfTruth !== REQUIRED_SOURCE) {
  fail(`sourceOfTruth must be "automated-gui-cdp"; found ${JSON.stringify(smokeStatus.sourceOfTruth ?? null)}.`);
}

console.log("[education-gui-smoke-gate] Automated GUI smoke gate passed.");
