import fs from "node:fs";
import os from "node:os";
import path from "node:path";

function resolveHome(input, homeDir = os.homedir()) {
  if (!input) return null;
  const expanded = input === "~"
    ? homeDir
    : input.startsWith("~/") || input.startsWith(`~${path.sep}`)
      ? path.join(homeDir, input.slice(2))
      : input;
  return path.resolve(expanded);
}

function defaultSmokeHome() {
  return path.join(os.tmpdir(), `learnos-smoke-${Date.now()}-${process.pid}`);
}

export function assertLearnOSSmokeIsolation(env = process.env, {
  homeDir = os.homedir(),
} = {}) {
  const learnosHome = resolveHome(env.LEARNOS_HOME, homeDir);
  const hanaHome = resolveHome(env.HANA_HOME, homeDir);
  const realLegacyHome = path.resolve(homeDir, ".hanako");

  if (!learnosHome || !hanaHome) {
    throw new Error("LearnOS smoke isolation requires both LEARNOS_HOME and HANA_HOME.");
  }
  if (learnosHome !== hanaHome) {
    throw new Error("LearnOS smoke isolation requires LEARNOS_HOME and HANA_HOME to use the same temporary directory.");
  }
  if (learnosHome === realLegacyHome) {
    throw new Error("LearnOS smoke isolation refuses to use the real legacy Hana home.");
  }
  if (env.LEARNOS_IMPORT_HANA_HOME === "1") {
    throw new Error("LearnOS smoke isolation disables legacy import; LEARNOS_IMPORT_HANA_HOME must not be 1.");
  }

  return {
    learnosHome,
    hanaHome,
    realLegacyHome,
  };
}

export function prepareLearnOSSmokeIsolation(env = process.env, {
  homeDir = os.homedir(),
  smokeHome = defaultSmokeHome(),
} = {}) {
  const legacyHome = resolveHome(env.HANA_HOME, homeDir) || path.resolve(homeDir, ".hanako");
  const resolvedSmokeHome = path.resolve(smokeHome);

  env.LEARNOS_HOME = resolvedSmokeHome;
  env.HANA_HOME = resolvedSmokeHome;
  env.LEARNOS_IMPORT_HANA_HOME = "0";

  const result = assertLearnOSSmokeIsolation(env, { homeDir });
  fs.mkdirSync(result.learnosHome, { recursive: true });

  return {
    ...result,
    legacyHome,
  };
}
