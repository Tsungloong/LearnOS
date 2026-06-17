import { afterEach, describe, expect, it } from "vitest";
import fs from "node:fs";
import path from "node:path";
import { execFileSync } from "node:child_process";
import { EDUCATION_SMOKE_STEPS, EDUCATION_SMOKE_STATUS } from "../scripts/education-smoke-config.mjs";

const ROOT = process.cwd();
const BUILD_DIR = path.join(ROOT, "build");
const SMOKE_STATUS_PATH = path.join(BUILD_DIR, "education-smoke-status.json");
const RC_PATH = path.join(BUILD_DIR, "education-release-candidate.md");
const SMOKE_SCRIPT = path.join(ROOT, "scripts", "prepare-education-smoke.mjs");
const RC_SCRIPT = path.join(ROOT, "scripts", "prepare-education-rc.mjs");

const restoreActions: Array<() => void> = [];

function readJson(filePath: string) {
  return JSON.parse(fs.readFileSync(filePath, "utf-8"));
}

function runNodeScript(scriptPath: string, env: Record<string, string> = {}) {
  return execFileSync(process.execPath, [scriptPath], {
    cwd: ROOT,
    env: { ...process.env, ...env },
    encoding: "utf-8",
    stdio: ["ignore", "pipe", "pipe"],
  });
}

afterEach(() => {
  while (restoreActions.length > 0) {
    const restore = restoreActions.pop();
    restore?.();
  }
});

describe("LearnOS transition release contract", () => {
  it("keeps legacy education helper scripts available during P4 migration", () => {
    const pkg = readJson(path.join(ROOT, "package.json"));

    expect(pkg.scripts["test:education"]).toContain("scripts/test-education-matrix.mjs");
    expect(pkg.scripts["smoke:education"]).toContain("scripts/prepare-education-smoke.mjs");
    expect(pkg.scripts["rc:education"]).toContain("scripts/prepare-education-rc.mjs");
    expect(pkg.scripts["dist:win:education"]).toContain("npm run rc:education");
    expect(pkg.scripts["dist:win:education"]).toContain("npm run dist:win");
  });

  it("keeps the manual smoke checklist aligned to the LearnOS transition loop", () => {
    expect(EDUCATION_SMOKE_STEPS).toEqual([
      "Open the LearnOS teaching workspace",
      "Confirm the current learner is self",
      "Create or trigger a realistic learning signal",
      "Confirm profile projection stays separate from long-term persona",
      "Generate a learning path and assessment",
      "Generate or preview a resource pack",
      "Adopt one next-turn strategy",
      "Confirm the strategy is consumed once",
    ]);

    const checklist = fs.readFileSync(path.join(ROOT, "docs", "testing", "education-smoke-checklist.md"), "utf-8");
    expect(checklist).toContain("LearnOS Transition Smoke Checklist");
    expect(checklist).toContain("Confirm the current learner is treated as `self`");
    expect(checklist).toContain("Generate or preview a resource pack");
    expect(checklist).toContain("Adopt one next-turn strategy");
    expect(checklist).toContain("Legacy Hana or education-plugin names are treated as compatibility details");
    expect(checklist).not.toContain("Hana education edition");
  });

  it("keeps the education matrix around the existing compatibility layers", async () => {
    const matrixConfig = await import("../scripts/test-education-matrix-config.mjs");
    const allTests = matrixConfig.collectEducationMatrixTests(ROOT);

    expect(matrixConfig.EDUCATION_MATRIX_LAYERS.map((layer: { name: string }) => layer.name)).toEqual([
      "bridge",
      "plugin",
      "memory",
      "workflow",
      "desktop-settings",
      "workbench-dom",
      "agent-loop",
    ]);

    expect(allTests).toContain("tests/plugin-sdk-examples.test.ts");
    expect(allTests).toContain("tests/bridge-handle-message.test.ts");
    expect(allTests).toContain("desktop/src/react/settings/tabs/__tests__/PluginsTab.test.tsx");
    expect(allTests).toContain("tests/education-core-page-dom.test.ts");
    expect(allTests).toContain("tests/education-agent-loop.test.ts");
  });

  it("executes the smoke helper and writes a valid LearnOS transition status template", () => {
    const tempBuildDir = fs.mkdtempSync(path.join(BUILD_DIR, "education-smoke-contract-"));
    restoreActions.push(() => {
      fs.rmSync(tempBuildDir, { recursive: true, force: true });
    });
    fs.rmSync(tempBuildDir, { recursive: true, force: true });
    const tempSmokeStatusPath = path.join(tempBuildDir, "education-smoke-status.json");

    const stdout = runNodeScript(SMOKE_SCRIPT, { HANA_EDUCATION_BUILD_DIR: tempBuildDir });

    expect(stdout).toContain("Prepared manual smoke template");
    expect(fs.existsSync(tempSmokeStatusPath)).toBe(true);

    const smokeStatus = readJson(tempSmokeStatusPath);
    expect(smokeStatus.manualStatus).toBe(EDUCATION_SMOKE_STATUS.NOT_RUN);
    expect(smokeStatus.sourceOfTruth).toBe("learnos-transition-checklist");
    expect(smokeStatus.prerequisites).toEqual(expect.arrayContaining([
      "Run npm run dev:renderer in one terminal and keep it alive",
      "Run npm run start:vite in another terminal",
    ]));
    expect(smokeStatus.steps.map((step: { name: string }) => step.name)).toEqual(EDUCATION_SMOKE_STEPS);
  });

  it("executes the RC helper and writes markdown with LearnOS transition status", () => {
    const smokeBackup = fs.existsSync(SMOKE_STATUS_PATH) ? fs.readFileSync(SMOKE_STATUS_PATH) : null;
    const rcBackup = fs.existsSync(RC_PATH) ? fs.readFileSync(RC_PATH) : null;
    restoreActions.push(() => {
      if (smokeBackup === null) {
        fs.rmSync(SMOKE_STATUS_PATH, { force: true });
      } else {
        fs.writeFileSync(SMOKE_STATUS_PATH, smokeBackup);
      }
      if (rcBackup === null) {
        fs.rmSync(RC_PATH, { force: true });
      } else {
        fs.writeFileSync(RC_PATH, rcBackup);
      }
    });

    fs.mkdirSync(BUILD_DIR, { recursive: true });
    fs.writeFileSync(
      SMOKE_STATUS_PATH,
      `${JSON.stringify({
        manualStatus: EDUCATION_SMOKE_STATUS.BLOCKED,
        sourceOfTruth: "learnos-transition-checklist:test",
      }, null, 2)}\n`,
      "utf-8",
    );

    const stdout = runNodeScript(RC_SCRIPT);

    expect(stdout).toContain("education-release-candidate.md");
    const markdown = fs.readFileSync(RC_PATH, "utf-8");
    expect(markdown).toContain("# Education Edition release candidate");
    expect(markdown).toContain("LearnOS P4-core migration");
    expect(markdown).toContain("## manual verification status");
    expect(markdown).toContain("- Status: blocked");
    expect(markdown).toContain("- Source: learnos-transition-checklist:test");
    expect(markdown).toContain("- Evidence file: `build/education-smoke-status.json`");
  });

  it("fails with a targeted error when the smoke status JSON is malformed", () => {
    const smokeBackup = fs.existsSync(SMOKE_STATUS_PATH) ? fs.readFileSync(SMOKE_STATUS_PATH) : null;
    restoreActions.push(() => {
      if (smokeBackup === null) {
        fs.rmSync(SMOKE_STATUS_PATH, { force: true });
      } else {
        fs.writeFileSync(SMOKE_STATUS_PATH, smokeBackup);
      }
    });

    fs.mkdirSync(BUILD_DIR, { recursive: true });
    fs.writeFileSync(SMOKE_STATUS_PATH, "{ invalid json\n", "utf-8");

    expect(() => runNodeScript(RC_SCRIPT)).toThrowError(
      /Invalid smoke status JSON at build\/education-smoke-status\.json/i,
    );
  });
});
