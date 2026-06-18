import fs from "node:fs";
import path from "node:path";
import { describe, expect, it } from "vitest";

describe("LearnOS GUI smoke contract", () => {
  it("exposes an automated GUI smoke gate in package scripts", () => {
    const pkg = JSON.parse(fs.readFileSync(path.join(process.cwd(), "package.json"), "utf-8"));

    expect(pkg.scripts["smoke:education:gui"]).toBe("node scripts/run-learnos-gui-smoke.mjs");
    expect(pkg.scripts["smoke:learnos:gui"]).toBe("npm run smoke:education:gui");
  });

  it("runs through isolated Electron CDP and writes automated status evidence", () => {
    const source = fs.readFileSync(path.join(process.cwd(), "scripts", "run-learnos-gui-smoke.mjs"), "utf-8");

    expect(source).toContain("prepareLearnOSSmokeIsolation");
    expect(source).toContain("LEARNOS_GUI_SMOKE_CDP_PORT");
    expect(source).toContain("LEARNOS_GUI_SMOKE_RENDERER_PORT");
    expect(source).toContain("LEARNOS_GUI_SMOKE_SERVER_PORT");
    expect(source).toContain("writeSmokeServerNetworkConfig");
    expect(source).toContain("sanitizeEnv");
    expect(source).toContain("containsLearnOSBrand");
    expect(source).toContain("/\\blearnos\\b/i");
    expect(source).toContain('spawnCommand = process.platform === "win32" ? "cmd.exe"');
    expect(source).toContain("windowsCmdQuote");
    expect(source).toContain('import WebSocket from "ws"');
    expect(source).toContain("connectCdp");
    expect(source).toContain("automated-gui-cdp");
    expect(source).toContain("LEARNOS_IMPORT_HANA_HOME");
    expect(source).toContain("realLegacyHomeSnapshot");
    expect(source).toContain("terminateProcessTree");
    expect(source).not.toContain("manualStatus");
  });

  it("lets GUI smoke choose an isolated Vite renderer port", () => {
    const launcher = fs.readFileSync(path.join(process.cwd(), "scripts", "launch.js"), "utf-8");

    expect(launcher).toContain('process.env.VITE_DEV_URL = process.env.VITE_DEV_URL || "http://localhost:5173"');
  });
});
