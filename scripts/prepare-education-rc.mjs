#!/usr/bin/env node
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { EDUCATION_SMOKE_STATUS } from "./education-smoke-config.mjs";

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const ROOT = path.resolve(__dirname, "..");
const OUTPUT_PATH = path.join(ROOT, "build", "education-release-candidate.md");
const SMOKE_STATUS_PATH = path.join(ROOT, "build", "education-smoke-status.json");

const requiredFiles = [
  "docs/migrations/education-edition.md",
  "docs/testing/education-smoke-checklist.md",
  "docs/learnos-program/p4-independence/p4-core-plan.md",
  "scripts/test-education-matrix.mjs",
  "scripts/prepare-education-smoke.mjs",
];

for (const relPath of requiredFiles) {
  const absPath = path.join(ROOT, relPath);
  if (!fs.existsSync(absPath)) {
    console.error(`[education-rc] Missing required file: ${relPath}`);
    process.exit(1);
  }
}

let smokeStatus = {
  manualStatus: EDUCATION_SMOKE_STATUS.NOT_RUN,
  sourceOfTruth: "missing build/education-smoke-status.json",
};

if (fs.existsSync(SMOKE_STATUS_PATH)) {
  try {
    smokeStatus = JSON.parse(fs.readFileSync(SMOKE_STATUS_PATH, "utf-8"));
  } catch (error) {
    const message = error instanceof Error ? error.message : String(error);
    console.error(`[education-rc] Invalid smoke status JSON at build/education-smoke-status.json: ${message}`);
    process.exit(1);
  }
}

const manualStatus = smokeStatus.manualStatus ?? EDUCATION_SMOKE_STATUS.NOT_RUN;
const sourceOfTruth = smokeStatus.sourceOfTruth ?? "learnos-transition-checklist";

const lines = [
  "# Education Edition release candidate",
  "",
  "This file path is retained for compatibility while LearnOS P4-core migration is pending.",
  "",
  `Generated: ${new Date().toISOString()}`,
  "",
  "## Scope",
  "- Product direction: LearnOS independent mainline.",
  "- Compatibility baseline: keep old education helper scripts working during P4-core migration.",
  "- Manual verification entry: run `npm run dev:renderer` first, then `npm run start:vite` for the LearnOS transition smoke pass.",
  "",
  "## Required references",
  "- Migration guide: `docs/migrations/education-edition.md`",
  "- Smoke checklist: `docs/testing/education-smoke-checklist.md`",
  "- LearnOS P4 plan: `docs/learnos-program/p4-independence/p4-core-plan.md`",
  "- Layered test matrix: `npm run test:education`",
  "- Smoke helper: `npm run smoke:education`",
  "",
  "## Gate",
  "1. Run `npm run test:education`.",
  "2. Run `npm run smoke:education` if the legacy smoke status file is needed.",
  "3. Run `npm run dev:renderer` and keep it alive.",
  "4. Run `npm run start:vite` and execute the LearnOS transition smoke checklist.",
  "5. Record manual evidence before packaging sign-off.",
  "6. If Windows packaging is needed, run `npm run dist:win:education` until the script is renamed for LearnOS.",
  "",
  "## manual verification status",
  `- Status: ${manualStatus}`,
  `- Source: ${sourceOfTruth}`,
  "- Evidence file: `build/education-smoke-status.json`",
  `- Current note: local Electron manual verification is ${manualStatus} until the status file is updated with run results.`,
  "",
  "## known limitations",
  "- The file path and helper script names still say `education` for compatibility.",
  "- `plugins/education-core/` remains the implementation location until LearnOS core aliases are added.",
  "- `dist:win:education` reuses the current `dist:win` chain until packaging scripts are renamed for LearnOS.",
  "",
];

fs.mkdirSync(path.dirname(OUTPUT_PATH), { recursive: true });
fs.writeFileSync(OUTPUT_PATH, `${lines.join("\n")}\n`, "utf-8");
console.log(`[education-rc] Wrote release candidate notes to ${path.relative(ROOT, OUTPUT_PATH)}`);
