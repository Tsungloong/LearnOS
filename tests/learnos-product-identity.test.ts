import { describe, expect, it } from "vitest";
import fs from "node:fs";
import path from "node:path";

import {
  LEARNOS_APP_ID,
  LEARNOS_DISPLAY_NAME,
  LEARNOS_HOME_DIR,
  LEARNOS_HOME_ENV,
  LEARNOS_PRODUCT_ID,
  LEGACY_HANA_HOME_DIR,
  LEGACY_HANA_HOME_ENV,
  LEGACY_PRODUCT_NAMES,
} from "../shared/product-identity.ts";
import { ACTIVE_PRODUCT_PROFILE } from "../shared/product-profile.ts";

describe("LearnOS product identity", () => {
  it("defines LearnOS as the primary product identity with Hana as legacy", () => {
    expect(LEARNOS_PRODUCT_ID).toBe("learnos");
    expect(LEARNOS_DISPLAY_NAME).toBe("LearnOS");
    expect(LEARNOS_APP_ID).toBe("ai.learnos.app");
    expect(LEARNOS_HOME_ENV).toBe("LEARNOS_HOME");
    expect(LEARNOS_HOME_DIR).toBe(".learnos");
    expect(LEGACY_HANA_HOME_ENV).toBe("HANA_HOME");
    expect(LEGACY_HANA_HOME_DIR).toBe(".hanako");
    expect(LEGACY_PRODUCT_NAMES).toEqual(["HanaAgent", "OpenHanako", "MyTeacher"]);
  });

  it("keeps the active profile education-enabled but LearnOS-branded", () => {
    expect(ACTIVE_PRODUCT_PROFILE.id).toBe("learnos");
    expect(ACTIVE_PRODUCT_PROFILE.educationPluginEnabled).toBe(true);
    expect(ACTIVE_PRODUCT_PROFILE.exposesComputerUse).toBe(false);
  });

  it("uses LearnOS package, CLI, and electron-builder identity", () => {
    const pkg = JSON.parse(fs.readFileSync(path.join(process.cwd(), "package.json"), "utf-8"));

    expect(pkg.name).toBe("learnos");
    expect(pkg.description).toContain("LearnOS");
    expect(pkg.bin).toMatchObject({
      learnos: "cli/entry.ts",
      hana: "cli/entry.ts",
    });
    expect(pkg.build.appId).toBe("ai.learnos.app");
    expect(pkg.build.productName).toBe("LearnOS");
    expect(pkg.build.win.executableName).toBe("LearnOS");
    expect(pkg.build.nsis.shortcutName).toBe("LearnOS");
    expect(pkg.build.dmg.title).toBe("LearnOS");
    expect(pkg.scripts["install:local"]).toContain("/Applications/LearnOS.app");
    expect(pkg.scripts["install:local"]).not.toContain("dist/mac-arm64/HanaAgent.app");
  });

  it("uses a LearnOS default first-run agent while keeping the compatible hanako yuan", () => {
    const template = fs.readFileSync(path.join(process.cwd(), "lib", "config.example.yaml"), "utf-8");

    expect(template).toMatch(/name:\s+LearnOS/);
    expect(template).toMatch(/yuan:\s+hanako/);
    expect(template).not.toMatch(/name:\s+Hanako/);
  });
});
