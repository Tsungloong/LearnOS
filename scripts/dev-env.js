import { homedir } from "node:os";
import { join } from "node:path";

export function defaultDevLearnOSHome() {
  return join(homedir(), ".learnos-dev");
}

export function defaultDevHanaHome() {
  return join(homedir(), ".hanako-dev");
}

export function applyDevEnvironment(env = process.env, {
  nodeBin = process.execPath,
} = {}) {
  env.LEARNOS_HOME = env.LEARNOS_HOME || defaultDevLearnOSHome();
  env.HANA_HOME = env.HANA_HOME || env.LEARNOS_HOME;
  env.HANA_DEV_NODE_BIN = nodeBin;
  return env;
}
