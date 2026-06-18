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
  "scripts/test-education-matrix.mjs",
  "scripts/prepare-education-smoke.mjs",
  "scripts/run-learnos-gui-smoke.mjs",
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
    console.error(
      `[education-rc] Invalid smoke status JSON at build/education-smoke-status.json: ${message}`,
    );
    process.exit(1);
  }
}

const automatedStatus = smokeStatus.automatedStatus ?? null;
const manualStatus = smokeStatus.manualStatus ?? EDUCATION_SMOKE_STATUS.NOT_RUN;
const verificationStatus = automatedStatus ?? manualStatus;
const verificationKind = automatedStatus ? "automated GUI smoke" : "manual verification";
const sourceOfTruth = smokeStatus.sourceOfTruth ?? "manual-checklist";
const runtimeIsolation = smokeStatus.runtimeIsolation ?? null;
const screenshotArtifact = smokeStatus.artifacts?.screenshot ?? null;
const checkNames = Array.isArray(smokeStatus.checks)
  ? smokeStatus.checks.map((check) => check?.id ?? check?.name).filter(Boolean)
  : [];

const verificationDetails = [];
if (runtimeIsolation?.learnosHome) {
  verificationDetails.push(`- Runtime home: \`${runtimeIsolation.learnosHome}\``);
}
if (runtimeIsolation?.hanaHome) {
  verificationDetails.push(`- Compatibility home: \`${runtimeIsolation.hanaHome}\``);
}
if (typeof runtimeIsolation?.legacyImportEnabled === "boolean") {
  verificationDetails.push(`- Legacy import enabled: ${runtimeIsolation.legacyImportEnabled}`);
}
if (screenshotArtifact) {
  verificationDetails.push(`- Screenshot: \`${screenshotArtifact}\``);
}
if (checkNames.length > 0) {
  verificationDetails.push(`- Checks: ${checkNames.map((name) => `\`${name}\``).join(", ")}`);
}

const lines = [
  "# LearnOS compatibility release candidate",
  "",
  `Generated: ${new Date().toISOString()}`,
  "",
  "Product direction: LearnOS independent mainline",
  "",
  "## Scope",
  "- Variant: LearnOS root with education compatibility entry points.",
  "- Packaging baseline: keep the existing electron-builder flow and call `npm run dist:win` after release checks.",
  "- Automated GUI smoke entry: run `npm run smoke:education:gui` for the isolated LearnOS onboarding smoke pass.",
  "- Manual verification entry: run `npm run smoke:education`, load the generated environment, then run `npm run dev:renderer` and `npm run start:vite` for deeper teaching workflow checks.",
  "",
  "## Required references",
  "- Migration guide: `docs/migrations/education-edition.md`",
  "- Smoke checklist: `docs/testing/education-smoke-checklist.md`",
  "- Layered test matrix: `npm run test:education`",
  "- Smoke helper: `npm run smoke:education`",
  "- Automated GUI smoke: `npm run smoke:education:gui`",
  "",
  "## Gate",
  "1. Run `npm run test:education`.",
  "2. Run `npm run smoke:education:gui` to execute the automated isolated GUI smoke.",
  "3. Run `npm run smoke:education` to generate the manual verification template when deeper teaching workflow evidence is needed.",
  "4. Run `npm run dev:renderer` and keep it alive.",
  "5. Run `npm run start:vite` and execute the smoke checklist.",
  "6. Confirm the status file came from the latest automated GUI smoke; add manual evidence only for deeper teaching-workflow sign-off.",
  "7. If Windows packaging is needed, run `npm run dist:win:education`.",
  "",
  "## verification status",
  `- Status: ${verificationStatus}`,
  `- Mode: ${verificationKind}`,
  `- Source: ${sourceOfTruth}`,
  "- Evidence file: `build/education-smoke-status.json`",
  `- Current note: release verification is ${verificationStatus} from ${verificationKind}. Manual checklist evidence is still required for full teaching-workflow sign-off.`,
  ...verificationDetails,
  "",
  "## known limitations",
  "- This release candidate assumes the teaching workflow stays inside `plugins/education-core/` while LearnOS product identity is promoted around it.",
  "- The smoke pass is prepared around `dev:renderer` plus `start:vite`; it does not replace full installer-level manual validation on every target OS.",
  "- `dist:win:education` reuses the current `dist:win` chain, so signing, notarization, and store-specific release steps still depend on the existing packaging environment.",
  "",
];

fs.mkdirSync(path.dirname(OUTPUT_PATH), { recursive: true });
fs.writeFileSync(OUTPUT_PATH, `${lines.join("\n")}\n`, "utf-8");
console.log(`[education-rc] Wrote release candidate notes to ${path.relative(ROOT, OUTPUT_PATH)}`);
