const os = require("os");
const path = require("path");
const fs = require("fs");

const PI_SDK_AGENT_DIR_ENV = "PI_CODING_AGENT_DIR";
const LEARNOS_HOME_ENV = "LEARNOS_HOME";
const HANA_HOME_ENV = "HANA_HOME";
const LEARNOS_HOME_DIR = ".learnos";
const HANA_HOME_DIR = ".hanako";

function expandHome(input, homeDir = os.homedir()) {
  if (!input) return input;
  if (input === "~") return homeDir;
  if (input.startsWith("~/") || input.startsWith("~" + path.sep)) {
    return path.join(homeDir, input.slice(2));
  }
  return input;
}

function resolveHanakoHome(input, homeDir = os.homedir()) {
  const raw = input || path.join(homeDir, HANA_HOME_DIR);
  return path.resolve(expandHome(raw, homeDir));
}

function resolveLearnOSHome(input, homeDir = os.homedir(), env = process.env) {
  const raw = input || env[LEARNOS_HOME_ENV] || path.join(homeDir, LEARNOS_HOME_DIR);
  return path.resolve(expandHome(raw, homeDir));
}

function resolveRuntimeHome(input, homeDir = os.homedir(), env = process.env) {
  const raw = input
    || env[LEARNOS_HOME_ENV]
    || env[HANA_HOME_ENV]
    || path.join(homeDir, LEARNOS_HOME_DIR);
  return path.resolve(expandHome(raw, homeDir));
}

function resolveHanaPiRoot(hanakoHome) {
  if (!hanakoHome || typeof hanakoHome !== "string") {
    throw new Error("resolveHanaPiRoot: hanakoHome is required");
  }
  return path.join(hanakoHome, ".pi");
}

function resolveHanaPiAgentDir(hanakoHome) {
  return path.join(resolveHanaPiRoot(hanakoHome), "agent");
}

function resolveHanaPiProjectDir(hanakoHome) {
  return path.join(resolveHanaPiRoot(hanakoHome), "project");
}

function resolveLearnOSPiRoot(learnosHome) {
  if (!learnosHome || typeof learnosHome !== "string") {
    throw new Error("resolveLearnOSPiRoot: learnosHome is required");
  }
  return path.join(learnosHome, ".pi");
}

function resolveLearnOSPiAgentDir(learnosHome) {
  return path.join(resolveLearnOSPiRoot(learnosHome), "agent");
}

function resolveLearnOSPiProjectDir(learnosHome) {
  return path.join(resolveLearnOSPiRoot(learnosHome), "project");
}

function withHanaPiSdkEnv(env, hanakoHome) {
  return {
    ...env,
    [PI_SDK_AGENT_DIR_ENV]: resolveHanaPiAgentDir(hanakoHome),
  };
}

function withLearnOSPiSdkEnv(env, learnosHome) {
  return {
    ...env,
    [PI_SDK_AGENT_DIR_ENV]: resolveLearnOSPiAgentDir(learnosHome),
  };
}

function ensureHanaPiSdkDirs(hanakoHome) {
  fs.mkdirSync(resolveHanaPiAgentDir(hanakoHome), { recursive: true });
  fs.mkdirSync(resolveHanaPiProjectDir(hanakoHome), { recursive: true });
}

function configureProcessPiSdkEnv(hanakoHome, env = process.env) {
  const agentDir = resolveHanaPiAgentDir(hanakoHome);
  env[PI_SDK_AGENT_DIR_ENV] = agentDir;
  return agentDir;
}

module.exports = {
  HANA_HOME_DIR,
  HANA_HOME_ENV,
  LEARNOS_HOME_DIR,
  LEARNOS_HOME_ENV,
  PI_SDK_AGENT_DIR_ENV,
  configureProcessPiSdkEnv,
  ensureHanaPiSdkDirs,
  resolveHanakoHome,
  resolveHanaPiAgentDir,
  resolveHanaPiProjectDir,
  resolveHanaPiRoot,
  resolveLearnOSHome,
  resolveLearnOSPiAgentDir,
  resolveLearnOSPiProjectDir,
  resolveLearnOSPiRoot,
  resolveRuntimeHome,
  withHanaPiSdkEnv,
  withLearnOSPiSdkEnv,
};
