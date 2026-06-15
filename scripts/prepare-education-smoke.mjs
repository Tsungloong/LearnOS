#!/usr/bin/env node
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { EDUCATION_SMOKE_STATUS, EDUCATION_SMOKE_STEPS } from "./education-smoke-config.mjs";

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const ROOT = path.resolve(__dirname, "..");
const BUILD_DIR = process.env.HANA_EDUCATION_BUILD_DIR || path.join(ROOT, "build");
const OUTPUT_PATH = path.join(BUILD_DIR, "education-smoke-status.json");

const template = {
  generatedAt: new Date().toISOString(),
  manualStatus: EDUCATION_SMOKE_STATUS.NOT_RUN,
  sourceOfTruth: "manual-checklist",
  prerequisites: [
    "Run npm run test:education",
    "Run npm run dev:renderer in one terminal and keep it alive",
    "Run npm run start:vite in another terminal",
    "Follow docs/testing/education-smoke-checklist.md around the conversation-bound education-core workbench",
  ],
  steps: EDUCATION_SMOKE_STEPS.map((name) => ({
    name,
    status: EDUCATION_SMOKE_STATUS.NOT_RUN,
    evidence: "",
    notes: "",
  })),
  overallNotes: "",
  blocker: "",
};

fs.mkdirSync(path.dirname(OUTPUT_PATH), { recursive: true });
fs.writeFileSync(OUTPUT_PATH, `${JSON.stringify(template, null, 2)}\n`, "utf-8");

console.log("[education-smoke] Prepared manual smoke template.");
console.log(`[education-smoke] Status file: ${path.relative(ROOT, OUTPUT_PATH)}`);
console.log("[education-smoke] Next steps:");
console.log("1. Run npm run test:education");
console.log("2. Run npm run dev:renderer");
console.log("3. Run npm run start:vite");
console.log("4. Complete the seven education-core loop steps in docs/testing/education-smoke-checklist.md.");
console.log("5. Update manualStatus from not-run to passed/blocked only when the status file contains real UI/API evidence.");
