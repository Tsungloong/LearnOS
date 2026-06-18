import { describe, expect, it } from "vitest";
import path from "node:path";

import {
  resolveHanakoHome,
  resolveLearnOSHome,
  resolveLearnOSPiAgentDir,
  resolveRuntimeHome,
  withLearnOSPiSdkEnv,
} from "../shared/hana-runtime-paths.ts";

describe("LearnOS runtime paths", () => {
  it("defaults new runtime homes to .learnos", () => {
    const homeDir = path.join("C:", "Users", "Test");

    expect(resolveLearnOSHome(undefined, homeDir, {})).toBe(path.join(homeDir, ".learnos"));
  });

  it("prefers LEARNOS_HOME over HANA_HOME", () => {
    const homeDir = path.join("C:", "Users", "Test");

    expect(resolveRuntimeHome(undefined, homeDir, {
      LEARNOS_HOME: "~/LearnOSData",
      HANA_HOME: "~/OldHanaData",
    })).toBe(path.join(homeDir, "LearnOSData"));
  });

  it("uses HANA_HOME as a legacy fallback when LEARNOS_HOME is absent", () => {
    const homeDir = path.join("C:", "Users", "Test");

    expect(resolveRuntimeHome(undefined, homeDir, { HANA_HOME: "~/.hanako-dev" }))
      .toBe(path.join(homeDir, ".hanako-dev"));
  });

  it("keeps resolveHanakoHome as a legacy explicit .hanako helper", () => {
    const homeDir = path.join("C:", "Users", "Test");

    expect(resolveHanakoHome(undefined, homeDir)).toBe(path.join(homeDir, ".hanako"));
  });

  it("derives Pi SDK directories from the LearnOS runtime home", () => {
    const learnosHome = path.join("C:", "Users", "Test", ".learnos");

    expect(resolveLearnOSPiAgentDir(learnosHome)).toBe(path.join(learnosHome, ".pi", "agent"));
    expect(withLearnOSPiSdkEnv({ PATH: "x" }, learnosHome)).toEqual({
      PATH: "x",
      PI_CODING_AGENT_DIR: path.join(learnosHome, ".pi", "agent"),
    });
  });
});
