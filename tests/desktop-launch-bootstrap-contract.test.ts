import { describe, expect, it } from "vitest";
import fs from "fs";
import path from "path";

const root = process.cwd();
const packageJson = JSON.parse(fs.readFileSync(path.join(root, "package.json"), "utf-8"));
const bootstrapPath = path.join(root, "desktop", "bootstrap.cjs");

describe("desktop launch bootstrap contract", () => {
  it("routes dev and packaged Electron through the pre-main bootstrap", () => {
    expect(packageJson.main).toBe("desktop/bootstrap.cjs");
    expect(packageJson.build?.extraMetadata?.main).toBe("desktop/bootstrap.cjs");
    expect(packageJson.build?.files).toContain("desktop/bootstrap.cjs");
    expect(packageJson.build?.files).toContain("desktop/src/shared/launch-integrity.cjs");
    expect(packageJson.build?.files).toContain("shared/hana-runtime-paths.cjs");
    expect(packageJson.build?.files).toContain("shared/runtime-home-migration.cjs");
    expect(packageJson.build?.files).toContain("desktop/main.bundle.cjs");
  });

  it("registers diagnostics before loading the full desktop main", () => {
    expect(fs.existsSync(bootstrapPath)).toBe(true);
    if (!fs.existsSync(bootstrapPath)) return;

    const source = fs.readFileSync(bootstrapPath, "utf-8");
    const uncaughtIndex = source.indexOf("uncaughtException");
    const rejectionIndex = source.indexOf("unhandledRejection");
    const markerIndex = source.indexOf("writeLaunchMarker");
    const loadIndex = source.indexOf("loadDesktopMain");

    expect(uncaughtIndex).toBeGreaterThan(-1);
    expect(rejectionIndex).toBeGreaterThan(-1);
    expect(markerIndex).toBeGreaterThan(-1);
    expect(loadIndex).toBeGreaterThan(-1);
    expect(uncaughtIndex).toBeLessThan(loadIndex);
    expect(rejectionIndex).toBeLessThan(loadIndex);
    expect(markerIndex).toBeLessThan(loadIndex);
    expect(source).toContain("main.bundle.cjs");
    expect(source).toContain("main.cjs");
    expect(source).toContain("resolveRuntimeHome");
    expect(source).toContain("prepareLearnOSHome");
    expect(source).toContain("process.env.LEARNOS_HOME");
    expect(source).toContain("LearnOS Launch Failed");
  });

  it("normalizes legacy HANA_HOME to the active LearnOS runtime home before server startup continues", () => {
    const source = fs.readFileSync(path.join(root, "server", "index.ts"), "utf-8");
    const learnosIndex = source.indexOf("process.env.LEARNOS_HOME = hanakoHome");
    const hanaIndex = source.indexOf("process.env.HANA_HOME = hanakoHome");

    expect(learnosIndex).toBeGreaterThan(-1);
    expect(hanaIndex).toBeGreaterThan(-1);
    expect(source).not.toContain("process.env.HANA_HOME = process.env.HANA_HOME || hanakoHome");
    expect(learnosIndex).toBeLessThan(hanaIndex);
  });
});
