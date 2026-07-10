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
const GUI_SMOKE_GATE_SCRIPT = path.join(ROOT, "scripts", "assert-education-gui-smoke.mjs");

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

describe("LearnOS compatibility release contract", () => {
  it("adds education release helper scripts to package.json", () => {
    const pkg = readJson(path.join(ROOT, "package.json"));

    expect(pkg.scripts["test:education"]).toContain("scripts/test-education-matrix.mjs");
    expect(pkg.scripts["smoke:education"]).toContain("scripts/prepare-education-smoke.mjs");
    expect(pkg.scripts["smoke:education:gui"]).toContain("scripts/run-learnos-gui-smoke.mjs");
    expect(pkg.scripts["rc:education"]).toContain("scripts/prepare-education-rc.mjs");
    expect(pkg.scripts["dist:win:education"]).toContain("npm run rc:education");
    expect(pkg.scripts["dist:win:education"]).toContain("scripts/assert-education-gui-smoke.mjs");
    expect(pkg.scripts["dist:win:education"]).toContain("npm run dist:win");
  });

  it("fails Windows education packaging unless automated GUI smoke passed from CDP", () => {
    const tempBuildDir = fs.mkdtempSync(path.join(BUILD_DIR, "education-gui-gate-contract-"));
    const tempSmokeStatusPath = path.join(tempBuildDir, "education-smoke-status.json");
    restoreActions.push(() => {
      fs.rmSync(tempBuildDir, { recursive: true, force: true });
    });
    const gateEnv = { LEARNOS_GUI_SMOKE_STATUS_PATH: tempSmokeStatusPath };

    fs.rmSync(tempSmokeStatusPath, { force: true });
    expect(() => runNodeScript(GUI_SMOKE_GATE_SCRIPT, gateEnv)).toThrowError(/run npm run smoke:education:gui/i);

    fs.writeFileSync(
      tempSmokeStatusPath,
      `${JSON.stringify({
        automatedStatus: EDUCATION_SMOKE_STATUS.BLOCKED,
        sourceOfTruth: "automated-gui-cdp",
      }, null, 2)}\n`,
      "utf-8",
    );
    expect(() => runNodeScript(GUI_SMOKE_GATE_SCRIPT, gateEnv)).toThrowError(/automatedStatus must be "passed"/i);

    fs.writeFileSync(
      tempSmokeStatusPath,
      `${JSON.stringify({
        automatedStatus: EDUCATION_SMOKE_STATUS.PASSED,
        sourceOfTruth: "manual-checklist",
      }, null, 2)}\n`,
      "utf-8",
    );
    expect(() => runNodeScript(GUI_SMOKE_GATE_SCRIPT, gateEnv)).toThrowError(/sourceOfTruth must be "automated-gui-cdp"/i);

    fs.writeFileSync(
      tempSmokeStatusPath,
      `${JSON.stringify({
        automatedStatus: EDUCATION_SMOKE_STATUS.PASSED,
        sourceOfTruth: "automated-gui-cdp",
      }, null, 2)}\n`,
      "utf-8",
    );
    expect(runNodeScript(GUI_SMOKE_GATE_SCRIPT, gateEnv)).toContain("Automated GUI smoke gate passed");
  });

  it("keeps the manual smoke checklist aligned to the conversation-bound education loop", () => {
    expect(EDUCATION_SMOKE_STEPS).toEqual([
      "打开教育工作台",
      "建立学习画像投影",
      "生成学习路径和评估",
      "查看反思镜和能力差异",
      "触发严格阈值的侧边建议",
      "采纳一次性下一轮策略",
      "确认策略消费且不污染长期记忆",
    ]);

    const checklist = fs.readFileSync(path.join(ROOT, "docs", "testing", "education-smoke-checklist.md"), "utf-8");
    expect(checklist).toContain("# LearnOS Transition Smoke Checklist");
    expect(checklist).toContain("current learner is treated as `self`");
    expect(checklist).toContain("Generate or preview a resource pack");
    expect(checklist).toContain("Adopt one next-turn strategy");
    expect(checklist).toContain("confirm the strategy is consumed once");
    expect(checklist).toContain("Do not claim a manual smoke pass from automated tests alone");
    expect(checklist).not.toContain("New Agent");
    expect(checklist).not.toContain("delivery-only resource pack");
  });

  it("defines an education matrix around prefix-based RC gate layers instead of a fixed sample list", async () => {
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

    expect(matrixConfig.EDUCATION_MATRIX_LAYERS.find((layer: { name: string }) => layer.name === "bridge")).toMatchObject({
      directory: "tests",
      prefix: "bridge-",
      extensions: [".test.ts"],
    });
    expect(matrixConfig.EDUCATION_MATRIX_LAYERS.find((layer: { name: string }) => layer.name === "plugin")).toMatchObject({
      directory: "tests",
      prefix: "plugin-",
      extensions: [".test.ts", ".test.tsx"],
    });
    expect(matrixConfig.EDUCATION_MATRIX_LAYERS.find((layer: { name: string }) => layer.name === "memory")).toMatchObject({
      directory: "tests",
      prefix: "memory-",
      extensions: [".test.ts"],
    });
    expect(matrixConfig.EDUCATION_MATRIX_LAYERS.find((layer: { name: string }) => layer.name === "workflow")).toMatchObject({
      directory: "tests",
      prefix: "workflow-",
      extensions: [".test.ts"],
    });
    expect(matrixConfig.EDUCATION_MATRIX_LAYERS.find((layer: { name: string }) => layer.name === "desktop-settings")).toMatchObject({
      kind: "explicit",
      paths: ["desktop/src/react/settings/tabs/__tests__/PluginsTab.test.tsx"],
    });
    expect(matrixConfig.EDUCATION_MATRIX_LAYERS.find((layer: { name: string }) => layer.name === "workbench-dom")).toMatchObject({
      kind: "explicit",
      paths: [
        "desktop/src/react/__tests__/use-education-data.test.tsx",
        "tests/education-contract.integration.test.ts",
        "tests/education-core-page-dom.test.ts",
        "tests/learnos-course-builder-dom.test.ts",
      ],
    });
    expect(matrixConfig.EDUCATION_MATRIX_LAYERS.find((layer: { name: string }) => layer.name === "agent-loop")).toMatchObject({
      kind: "explicit",
      paths: ["tests/education-agent-loop.test.ts", "tests/education-sources-e2e.test.ts"],
    });

    expect(allTests).toContain("tests/plugin-sdk-examples.test.ts");
    expect(allTests).toContain("tests/bridge-handle-message.test.ts");
    expect(allTests).toContain("tests/memory-routes.test.ts");
    expect(allTests).toContain("tests/workflow-tool.test.ts");
    expect(allTests).toContain("desktop/src/react/settings/tabs/__tests__/PluginsTab.test.tsx");
    expect(allTests).toContain("desktop/src/react/__tests__/use-education-data.test.tsx");
    expect(allTests).toContain("tests/education-contract.integration.test.ts");
    expect(allTests).toContain("tests/education-core-page-dom.test.ts");
    expect(allTests).toContain("tests/learnos-course-builder-dom.test.ts");
    expect(allTests).toContain("tests/education-agent-loop.test.ts");

    const pluginCoverage = allTests.filter((file: string) => file.startsWith("tests/plugin-"));
    const bridgeCoverage = allTests.filter((file: string) => file.startsWith("tests/bridge-"));
    const memoryCoverage = allTests.filter((file: string) => file.startsWith("tests/memory-"));
    const workflowCoverage = allTests.filter((file: string) => file.startsWith("tests/workflow-"));

    expect(pluginCoverage.length).toBeGreaterThan(5);
    expect(bridgeCoverage.length).toBeGreaterThan(5);
    expect(memoryCoverage.length).toBeGreaterThan(2);
    expect(workflowCoverage.length).toBeGreaterThan(5);
  });

  it("executes the smoke helper and writes a valid status template even when build does not exist", () => {
    const tempBuildDir = fs.mkdtempSync(path.join(BUILD_DIR, "education-smoke-contract-"));
    restoreActions.push(() => {
      fs.rmSync(tempBuildDir, { recursive: true, force: true });
    });
    fs.rmSync(tempBuildDir, { recursive: true, force: true });
    const tempSmokeStatusPath = path.join(tempBuildDir, "education-smoke-status.json");
    const tempSmokeEnvPs1Path = path.join(tempBuildDir, "learnos-smoke-env.ps1");
    const tempSmokeEnvCmdPath = path.join(tempBuildDir, "learnos-smoke-env.cmd");

    const stdout = runNodeScript(SMOKE_SCRIPT, { HANA_EDUCATION_BUILD_DIR: tempBuildDir });

    expect(stdout).toContain("Prepared manual smoke template");
    expect(stdout).toContain("learnos-smoke-env.ps1");
    expect(fs.existsSync(tempSmokeStatusPath)).toBe(true);
    expect(fs.existsSync(tempSmokeEnvPs1Path)).toBe(true);
    expect(fs.existsSync(tempSmokeEnvCmdPath)).toBe(true);

    const smokeStatus = readJson(tempSmokeStatusPath);
    const smokeEnvPs1 = fs.readFileSync(tempSmokeEnvPs1Path, "utf-8");
    const smokeEnvCmd = fs.readFileSync(tempSmokeEnvCmdPath, "utf-8");
    expect(smokeStatus.manualStatus).toBe(EDUCATION_SMOKE_STATUS.NOT_RUN);
    expect(smokeStatus.sourceOfTruth).toBe("manual-checklist");
    expect(smokeStatus.runtimeIsolation.learnosHome).toBe(path.join(tempBuildDir, "learnos-smoke-home"));
    expect(smokeStatus.runtimeIsolation.hanaHome).toBe(smokeStatus.runtimeIsolation.learnosHome);
    expect(smokeStatus.runtimeIsolation.legacyImportEnabled).toBe(false);
    expect(smokeStatus.prerequisites).toEqual(expect.arrayContaining([
      `Run . ${path.join(tempBuildDir, "learnos-smoke-env.ps1")} in each PowerShell smoke terminal`,
      "Run npm run dev:renderer in one terminal and keep it alive",
      "Run npm run start:vite in another terminal",
    ]));
    expect(smokeEnvPs1).toContain("$env:LEARNOS_HOME=");
    expect(smokeEnvPs1).toContain("$env:HANA_HOME=$env:LEARNOS_HOME");
    expect(smokeEnvPs1).toContain("$env:LEARNOS_IMPORT_HANA_HOME='0'");
    expect(smokeEnvCmd).toContain("set \"LEARNOS_HOME=");
    expect(smokeEnvCmd).toContain("set \"HANA_HOME=%LEARNOS_HOME%\"");
    expect(smokeEnvCmd).toContain("set \"LEARNOS_IMPORT_HANA_HOME=0\"");
    expect(smokeStatus.steps).toHaveLength(EDUCATION_SMOKE_STEPS.length);
    expect(smokeStatus.steps.map((step: { name: string }) => step.name)).toEqual(EDUCATION_SMOKE_STEPS);
    for (const step of smokeStatus.steps) {
      expect(step.status).toBe(EDUCATION_SMOKE_STATUS.NOT_RUN);
      expect(typeof step.evidence).toBe("string");
      expect(typeof step.notes).toBe("string");
    }
  });

  it("executes the RC helper and uses manual verification as the fallback status", () => {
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
        sourceOfTruth: "manual-checklist:test",
      }, null, 2)}\n`,
      "utf-8",
    );

    const stdout = runNodeScript(RC_SCRIPT);

    expect(stdout).toContain("education-release-candidate.md");
    const markdown = fs.readFileSync(RC_PATH, "utf-8");
    expect(markdown).toContain("# LearnOS compatibility release candidate");
    expect(markdown).toContain("- Variant: LearnOS root with education compatibility entry points.");
    expect(markdown).toContain("isolated LearnOS onboarding smoke pass");
    expect(markdown).toContain("deeper teaching workflow checks");
    expect(markdown).toContain("## verification status");
    expect(markdown).toContain("- Status: blocked");
    expect(markdown).toContain("- Mode: manual verification");
    expect(markdown).toContain("- Source: manual-checklist:test");
    expect(markdown).toContain("- Evidence file: `build/education-smoke-status.json`");
    expect(markdown).toContain("2. Run `npm run smoke:education:gui` to execute the automated isolated GUI smoke.");
    expect(markdown).toContain("7. If Windows packaging is needed, run `npm run dist:win:education`.");
    expect(markdown).not.toMatch(/verification status[\s\S]*\n3\. If Windows packaging is needed/);
  });

  it("uses automated GUI smoke evidence as the RC verification status when present", () => {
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
        automatedStatus: EDUCATION_SMOKE_STATUS.PASSED,
        manualStatus: EDUCATION_SMOKE_STATUS.NOT_RUN,
        sourceOfTruth: "automated-gui-cdp",
        runtimeIsolation: {
          learnosHome: "build/learnos-gui-smoke-home",
          hanaHome: "build/learnos-gui-smoke-home",
          legacyImportEnabled: false,
        },
        checks: [
          { name: "welcome-visible-brand", status: EDUCATION_SMOKE_STATUS.PASSED },
          { name: "name-step-visible-brand", status: EDUCATION_SMOKE_STATUS.PASSED },
          { name: "launch-marker-home", status: EDUCATION_SMOKE_STATUS.PASSED },
          { name: "real-legacy-home-unchanged", status: EDUCATION_SMOKE_STATUS.PASSED },
        ],
        artifacts: {
          screenshot: "build/learnos-gui-smoke-artifacts/onboarding-name-step.png",
        },
      }, null, 2)}\n`,
      "utf-8",
    );

    const stdout = runNodeScript(RC_SCRIPT);

    expect(stdout).toContain("education-release-candidate.md");
    const markdown = fs.readFileSync(RC_PATH, "utf-8");
    expect(markdown).toContain("## verification status");
    expect(markdown).toContain("- Status: passed");
    expect(markdown).toContain("- Mode: automated GUI smoke");
    expect(markdown).toContain("- Source: automated-gui-cdp");
    expect(markdown).toContain("- Evidence file: `build/education-smoke-status.json`");
    expect(markdown).toContain("- Runtime home: `build/learnos-gui-smoke-home`");
    expect(markdown).toContain("- Compatibility home: `build/learnos-gui-smoke-home`");
    expect(markdown).toContain("- Legacy import enabled: false");
    expect(markdown).toContain("- Screenshot: `build/learnos-gui-smoke-artifacts/onboarding-name-step.png`");
    expect(markdown).toContain("`welcome-visible-brand`");
    expect(markdown).toContain("`name-step-visible-brand`");
    expect(markdown).toContain("`launch-marker-home`");
    expect(markdown).toContain("`real-legacy-home-unchanged`");
    expect(markdown).toContain("Manual checklist evidence is still required for full teaching-workflow sign-off.");
  });

  it("keeps P4 status documents aligned to the automated GUI smoke gate", () => {
    const rootReport = fs.readFileSync(
      path.join(ROOT, "docs", "learnos-program", "p4-independence", "p4-root-promotion-report.md"),
      "utf-8",
    );
    const corePlan = fs.readFileSync(
      path.join(ROOT, "docs", "learnos-program", "p4-independence", "p4-core-plan.md"),
      "utf-8",
    );
    const checklist = fs.readFileSync(path.join(ROOT, "docs", "testing", "education-smoke-checklist.md"), "utf-8");

    for (const document of [rootReport, corePlan, checklist]) {
      expect(document).not.toContain("do not treat GUI smoke as a routine gate");
      expect(document).not.toContain("Runtime-home isolation is not strict enough");
      expect(document).not.toContain("missing isolated smoke helper");
    }

    expect(rootReport).toContain("sourceOfTruth: automated-gui-cdp");
    expect(corePlan).toContain("`npm run smoke:education:gui`");
    expect(corePlan).toContain("automatedStatus");
    expect(corePlan).toContain("automated-gui-cdp");
    expect(checklist).toContain("automated-gui-cdp");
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
