import { describe, expect, it } from "vitest";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";

import {
  assertLearnOSSmokeIsolation,
  prepareLearnOSSmokeIsolation,
} from "../scripts/learnos-smoke-isolation.js";

describe("LearnOS smoke runtime isolation", () => {
  it("prepares a temporary LearnOS home and mirrors HANA_HOME as a compatibility alias", () => {
    const root = fs.mkdtempSync(path.join(os.tmpdir(), "learnos-smoke-root-"));
    const fakeUserHome = path.join(root, "user");
    const smokeHome = path.join(root, "smoke-home");
    const env: Record<string, string> = {
      HANA_HOME: path.join(fakeUserHome, ".hanako"),
      LEARNOS_IMPORT_HANA_HOME: "1",
    };

    try {
      const result = prepareLearnOSSmokeIsolation(env, {
        homeDir: fakeUserHome,
        smokeHome,
      });

      expect(result.learnosHome).toBe(smokeHome);
      expect(result.legacyHome).toBe(path.join(fakeUserHome, ".hanako"));
      expect(env.LEARNOS_HOME).toBe(smokeHome);
      expect(env.HANA_HOME).toBe(smokeHome);
      expect(env.LEARNOS_IMPORT_HANA_HOME).toBe("0");
      expect(fs.statSync(smokeHome).isDirectory()).toBe(true);
    } finally {
      fs.rmSync(root, { recursive: true, force: true });
    }
  });

  it("fails fast when smoke would use the user's real .hanako as the runtime home", () => {
    const homeDir = path.join("C:", "Users", "Learner");
    const legacyHome = path.join(homeDir, ".hanako");

    expect(() => assertLearnOSSmokeIsolation({
      LEARNOS_HOME: legacyHome,
      HANA_HOME: legacyHome,
    }, { homeDir })).toThrow(/real legacy Hana home/i);
  });

  it("fails fast unless LEARNOS_HOME and HANA_HOME point at the same smoke home", () => {
    const homeDir = path.join("C:", "Users", "Learner");

    expect(() => assertLearnOSSmokeIsolation({
      LEARNOS_HOME: path.join(homeDir, ".learnos-smoke"),
      HANA_HOME: path.join(homeDir, ".hanako-dev"),
    }, { homeDir })).toThrow(/same temporary directory/i);
  });
});
