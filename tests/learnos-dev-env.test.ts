import { describe, expect, it } from "vitest";
import fs from "node:fs";
import path from "node:path";
import { homedir } from "node:os";

import { applyDevEnvironment, defaultDevLearnOSHome } from "../scripts/dev-env.js";

describe("LearnOS dev environment", () => {
  it("prefers LEARNOS_HOME while keeping HANA_HOME as a compatibility alias", () => {
    const env: Record<string, string> = {};

    applyDevEnvironment(env, { nodeBin: "node-test" });

    expect(defaultDevLearnOSHome()).toBe(path.join(homedir(), ".learnos-dev"));
    expect(env.LEARNOS_HOME).toBe(path.join(homedir(), ".learnos-dev"));
    expect(env.HANA_HOME).toBe(env.LEARNOS_HOME);
    expect(env.HANA_DEV_NODE_BIN).toBe("node-test");
  });

  it("does not overwrite an explicit legacy HANA_HOME", () => {
    const env: Record<string, string> = { HANA_HOME: "legacy-home" };

    applyDevEnvironment(env, { nodeBin: "node-test" });

    expect(env.LEARNOS_HOME).toBe(path.join(homedir(), ".learnos-dev"));
    expect(env.HANA_HOME).toBe("legacy-home");
  });

  it("points dev-web server-info reads at the LearnOS dev home", () => {
    const source = fs.readFileSync(path.join(process.cwd(), "scripts", "dev-web.js"), "utf-8");

    expect(source).toContain("defaultDevLearnOSHome");
    expect(source).toContain("process.env.LEARNOS_HOME || defaultDevLearnOSHome()");
    expect(source).not.toContain("defaultDevHanaHome");
  });
});
