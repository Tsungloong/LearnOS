/**
 * First-run bootstrap.
 *
 * Runs before server/engine startup to ensure the runtime home has the
 * expected directory shape and at least one usable agent.
 */

import fs from "fs";
import path from "path";
import YAML from "js-yaml";
import { safeCopyDir } from "../shared/safe-fs.ts";
import { AppError } from "../shared/errors.ts";
import { errorBus } from "../shared/error-bus.ts";
import {
  DEFAULT_HEARTBEAT_INTERVAL_MINUTES,
  ensureDefaultWorkspace,
} from "../shared/default-workspace.ts";
import { createModuleLogger } from "../lib/debug-log.ts";
import { USER_PROFILE_FILENAME } from "../lib/user-profile-store.ts";

const log = createModuleLogger("first-run");

const DEFAULT_AGENT_ID = "learnos";
const LEGACY_DEFAULT_AGENT_ID = "hanako";
const DEFAULT_AGENT_NAME = "LearnOS";
const DEFAULT_AGENT_YUAN = "tutor";
const INITIAL_TEACHER_AGENT_ORDER = [LEGACY_DEFAULT_AGENT_ID, "butter", "ming", DEFAULT_AGENT_ID];
const EDUCATION_ROLE_TEMPLATE_SEEDS = [
  { templateId: "yan", agentId: "education-yan" },
  { templateId: "heng", agentId: "education-heng" },
  { templateId: "lan", agentId: "education-lan" },
  { templateId: "qi", agentId: "education-qi" },
  { templateId: "zhou", agentId: "education-zhou" },
  { templateId: "deng", agentId: "education-deng" },
  { templateId: "yu", agentId: "education-yu" },
];
const EDUCATION_ROLE_CARD_FILES = [
  "config.yaml",
  "identity.md",
  "ishiki.md",
  "public-ishiki.md",
  "description.md",
  "pinned.md",
];

export interface InvalidAgentDirReport {
  id: string;
  reason: "config_missing" | "config_unreadable";
}

export interface FirstRunReport {
  invalidAgentDirs: InvalidAgentDirReport[];
  repairedDefaultAgent: boolean;
  defaultConfigBackupPath: string | null;
}

type AgentDirState = "valid" | "config_missing" | "config_unreadable";

export function ensureFirstRun(hanakoHome, productDir): FirstRunReport {
  fs.mkdirSync(path.join(hanakoHome, "agents"), { recursive: true });
  fs.mkdirSync(path.join(hanakoHome, "user"), { recursive: true });

  const agentsDir = path.join(hanakoHome, "agents");
  const agentEntries = fs.readdirSync(agentsDir, { withFileTypes: true })
    .filter((entry) => entry.isDirectory() && !entry.name.startsWith("."));

  const invalidAgentDirs: InvalidAgentDirReport[] = [];
  const validAgentIds = new Set<string>();
  let defaultAgentState: AgentDirState | null = null;
  let legacyDefaultAgentState: AgentDirState | null = null;

  for (const entry of agentEntries) {
    const cls = classifyAgentDirectoryForStartup(agentsDir, entry.name);
    const state: AgentDirState = cls.status === "valid" ? "valid" : cls.reason;

    if (entry.name === DEFAULT_AGENT_ID) {
      defaultAgentState = state;
      if (state === "valid") validAgentIds.add(entry.name);
      continue;
    }

    if (entry.name === LEGACY_DEFAULT_AGENT_ID) {
      legacyDefaultAgentState = state;
      if (state === "valid") validAgentIds.add(entry.name);
      continue;
    }

    if (state === "valid") {
      validAgentIds.add(entry.name);
      continue;
    }

    invalidAgentDirs.push({ id: entry.name, reason: state });
    const detail = cls.status === "invalid" ? cls.detail : "";
    log.warn(
      `invalid agent directory "${entry.name}": `
      + (state === "config_missing" ? "config.yaml missing" : `config.yaml is not readable: ${detail}`)
      + "; skipped during startup, contents preserved for manual review.",
    );
  }

  const hasAgent = validAgentIds.size > 0;
  const needsDefaultAgentRepair = defaultAgentState === "config_missing" || defaultAgentState === "config_unreadable";
  const needsLegacyDefaultAgentRepair = legacyDefaultAgentState === "config_missing" || legacyDefaultAgentState === "config_unreadable";

  let repairedDefaultAgent = false;
  let defaultConfigBackupPath: string | null = null;

  if (needsLegacyDefaultAgentRepair) {
    if (legacyDefaultAgentState === "config_unreadable") {
      defaultConfigBackupPath = backupUnreadableDefaultConfig(agentsDir, LEGACY_DEFAULT_AGENT_ID);
      log.warn(`Legacy default agent config.yaml is unreadable; backed up to ${defaultConfigBackupPath}`);
    }
    log.log("Repairing incomplete legacy default agent data...");
    seedDefaultAgent(agentsDir, productDir, LEGACY_DEFAULT_AGENT_ID);
    repairedDefaultAgent = true;
    validAgentIds.add(LEGACY_DEFAULT_AGENT_ID);
  } else if (!hasAgent || needsDefaultAgentRepair) {
    if (defaultAgentState === "config_unreadable") {
      defaultConfigBackupPath = backupUnreadableDefaultConfig(agentsDir, DEFAULT_AGENT_ID);
      log.warn(`Default agent config.yaml is unreadable; backed up to ${defaultConfigBackupPath}`);
    }
    log.log(needsDefaultAgentRepair ? "Repairing incomplete default agent data..." : "First launch: creating the default agent...");
    seedDefaultAgent(agentsDir, productDir, DEFAULT_AGENT_ID);
    repairedDefaultAgent = true;
    validAgentIds.add(DEFAULT_AGENT_ID);
  }

  const skillsSrc = path.join(productDir, "..", "skills2set");
  const skillsDst = path.join(hanakoHome, "skills");
  fs.mkdirSync(skillsDst, { recursive: true });
  if (fs.existsSync(skillsSrc)) {
    syncSkills(skillsSrc, skillsDst);
  }

  seedEducationRoleAgents(agentsDir, productDir, validAgentIds);

  touchIfMissing(path.join(hanakoHome, "user", USER_PROFILE_FILENAME));
  for (const agentId of validAgentIds) {
    touchIfMissing(path.join(agentsDir, agentId, "pinned.md"));
  }

  const prefsPath = path.join(hanakoHome, "user", "preferences.json");
  writeFirstRunPreferences(prefsPath, validAgentIds);

  return { invalidAgentDirs, repairedDefaultAgent, defaultConfigBackupPath };
}

type AgentDirClassification =
  | { status: "valid" }
  | { status: "invalid"; reason: "config_missing" | "config_unreadable"; detail?: string };

function classifyAgentDirectoryForStartup(agentsDir, agentId): AgentDirClassification {
  const cfgPath = path.join(agentsDir, agentId, "config.yaml");
  if (!fs.existsSync(cfgPath)) {
    return { status: "invalid", reason: "config_missing" };
  }

  try {
    void YAML.load(fs.readFileSync(cfgPath, "utf-8"));
    return { status: "valid" };
  } catch (err) {
    return { status: "invalid", reason: "config_unreadable", detail: err?.message || String(err) };
  }
}

function choosePrimaryAgent(validAgentIds: Set<string>): string {
  if (validAgentIds.has(DEFAULT_AGENT_ID)) return DEFAULT_AGENT_ID;
  if (validAgentIds.has(LEGACY_DEFAULT_AGENT_ID)) return LEGACY_DEFAULT_AGENT_ID;
  return Array.from(validAgentIds)[0] || DEFAULT_AGENT_ID;
}

function writeFirstRunPreferences(prefsPath, validAgentIds: Set<string>) {
  const prefs = readPreferences(prefsPath);
  if (!prefs.primaryAgent) {
    prefs.primaryAgent = choosePrimaryAgent(validAgentIds);
  }
  prefs.agentOrder = mergeAgentOrder(prefs.agentOrder, validAgentIds);
  fs.writeFileSync(prefsPath, JSON.stringify(prefs, null, 2) + "\n", "utf-8");
}

function readPreferences(prefsPath) {
  if (!fs.existsSync(prefsPath)) return {};

  try {
    return JSON.parse(fs.readFileSync(prefsPath, "utf-8")) || {};
  } catch (err) {
    log.warn(`preferences.json is unreadable during first-run; rewriting defaults: ${err?.message || String(err)}`);
    return {};
  }
}

function mergeAgentOrder(existingOrder, validAgentIds: Set<string>): string[] {
  const valid = validAgentIds;
  const next: string[] = [];
  const push = (agentId) => {
    if (!valid.has(agentId) || next.includes(agentId)) return;
    next.push(agentId);
  };

  for (const agentId of INITIAL_TEACHER_AGENT_ORDER) push(agentId);
  if (Array.isArray(existingOrder)) {
    for (const agentId of existingOrder) push(agentId);
  }
  for (const seed of EDUCATION_ROLE_TEMPLATE_SEEDS) push(seed.agentId);
  for (const agentId of valid) push(agentId);

  return next;
}

function backupUnreadableDefaultConfig(agentsDir, agentId): string {
  const cfgPath = path.join(agentsDir, agentId, "config.yaml");
  const stamp = new Date().toISOString().replace(/[:.]/g, "-");
  const backupPath = `${cfgPath}.broken-${stamp}`;
  fs.renameSync(cfgPath, backupPath);
  return backupPath;
}

function seedDefaultAgent(agentsDir, productDir, agentId = DEFAULT_AGENT_ID) {
  const agentDir = path.join(agentsDir, agentId);

  fs.mkdirSync(agentDir, { recursive: true });
  fs.mkdirSync(path.join(agentDir, "memory"), { recursive: true });
  fs.mkdirSync(path.join(agentDir, "sessions"), { recursive: true });
  fs.mkdirSync(path.join(agentDir, "avatars"), { recursive: true });
  fs.mkdirSync(path.join(agentDir, "desk"), { recursive: true });

  const cfgDest = path.join(agentDir, "config.yaml");
  const configSrc = path.join(productDir, "config.example.yaml");
  if (!fs.existsSync(configSrc)) {
    throw new Error(`first-run template missing: ${configSrc}`);
  }
  fs.copyFileSync(configSrc, cfgDest);

  const raw = YAML.load(fs.readFileSync(cfgDest, "utf-8")) || {};
  raw.agent = {
    ...(raw.agent || {}),
    name: DEFAULT_AGENT_NAME,
    yuan: agentId === LEGACY_DEFAULT_AGENT_ID ? (raw.agent?.yuan || LEGACY_DEFAULT_AGENT_ID) : DEFAULT_AGENT_YUAN,
  };
  raw.desk = {
    ...(raw.desk || {}),
    home_folder: ensureDefaultWorkspace(),
    heartbeat_enabled: false,
    heartbeat_interval: DEFAULT_HEARTBEAT_INTERVAL_MINUTES,
  };
  raw.memory = {
    ...(raw.memory || {}),
    enabled: true,
  };
  fs.writeFileSync(cfgDest, YAML.dump(raw, { indent: 2, lineWidth: -1, sortKeys: false, quotingType: "\"" }), "utf-8");

  let isZh = true;
  try {
    const cfg = YAML.load(fs.readFileSync(cfgDest, "utf-8")) || {};
    isZh = String(cfg.locale || "zh").startsWith("zh");
  } catch {
    isZh = true;
  }

  const langDir = isZh ? "" : "en/";
  const firstExisting = (paths) => paths.find((candidate) => fs.existsSync(candidate));

  const identitySrc = firstExisting([
    path.join(productDir, "identity-templates", `${langDir}${agentId}.md`),
    path.join(productDir, "identity-templates", `${agentId}.md`),
    ...(agentId !== LEGACY_DEFAULT_AGENT_ID ? [
      path.join(productDir, "identity-templates", `${langDir}${LEGACY_DEFAULT_AGENT_ID}.md`),
      path.join(productDir, "identity-templates", `${LEGACY_DEFAULT_AGENT_ID}.md`),
    ] : []),
    path.join(productDir, "identity.example.md"),
  ]);
  if (identitySrc) {
    fs.copyFileSync(identitySrc, path.join(agentDir, "identity.md"));
  }

  const ishikiSrc = firstExisting([
    path.join(productDir, "ishiki-templates", `${langDir}${agentId}.md`),
    path.join(productDir, "ishiki-templates", `${agentId}.md`),
    ...(agentId !== LEGACY_DEFAULT_AGENT_ID ? [
      path.join(productDir, "ishiki-templates", `${langDir}${LEGACY_DEFAULT_AGENT_ID}.md`),
      path.join(productDir, "ishiki-templates", `${LEGACY_DEFAULT_AGENT_ID}.md`),
    ] : []),
    path.join(productDir, "ishiki.example.md"),
  ]);
  if (ishikiSrc) {
    fs.copyFileSync(ishikiSrc, path.join(agentDir, "ishiki.md"));
  }

  const publicIshikiSrc = firstExisting([
    path.join(productDir, "public-ishiki-templates", `${langDir}${agentId}.md`),
    path.join(productDir, "public-ishiki-templates", `${agentId}.md`),
    ...(agentId !== LEGACY_DEFAULT_AGENT_ID ? [
      path.join(productDir, "public-ishiki-templates", `${langDir}${LEGACY_DEFAULT_AGENT_ID}.md`),
      path.join(productDir, "public-ishiki-templates", `${LEGACY_DEFAULT_AGENT_ID}.md`),
    ] : []),
  ]);
  if (publicIshikiSrc) {
    fs.copyFileSync(publicIshikiSrc, path.join(agentDir, "public-ishiki.md"));
  }

  log.log(`Default agent "${agentId}" has been created`);
}

function seedEducationRoleAgents(agentsDir, productDir, validAgentIds: Set<string>) {
  const templateRoot = path.join(productDir, "..", "plugins", "education-core", "agent-templates");
  if (!fs.existsSync(templateRoot)) return;

  for (const seed of EDUCATION_ROLE_TEMPLATE_SEEDS) {
    const sourceDir = path.join(templateRoot, seed.templateId);
    if (!fs.existsSync(path.join(sourceDir, "config.yaml"))) continue;

    const agentDir = path.join(agentsDir, seed.agentId);
    if (fs.existsSync(path.join(agentDir, ".deleted-agent.json"))) {
      validAgentIds.delete(seed.agentId);
      continue;
    }

    if (fs.existsSync(path.join(agentDir, "config.yaml"))) {
      const cls = classifyAgentDirectoryForStartup(agentsDir, seed.agentId);
      if (cls.status === "valid") validAgentIds.add(seed.agentId);
      continue;
    }

    fs.mkdirSync(agentDir, { recursive: true });
    fs.mkdirSync(path.join(agentDir, "memory"), { recursive: true });
    fs.mkdirSync(path.join(agentDir, "sessions"), { recursive: true });
    fs.mkdirSync(path.join(agentDir, "avatars"), { recursive: true });
    fs.mkdirSync(path.join(agentDir, "desk"), { recursive: true });

    for (const fileName of EDUCATION_ROLE_CARD_FILES) {
      const sourcePath = path.join(sourceDir, fileName);
      if (fs.existsSync(sourcePath)) {
        fs.copyFileSync(sourcePath, path.join(agentDir, fileName));
      }
    }

    validAgentIds.add(seed.agentId);
  }
}

function touchIfMissing(filePath) {
  if (!fs.existsSync(filePath)) fs.writeFileSync(filePath, "", "utf-8");
}

function syncSkills(srcDir, dstDir) {
  fs.mkdirSync(dstDir, { recursive: true });

  const entries = fs.readdirSync(srcDir, { withFileTypes: true });
  for (const entry of entries) {
    if (!entry.isDirectory() || entry.name.startsWith(".")) continue;

    const skillSrc = path.join(srcDir, entry.name);
    const skillDst = path.join(dstDir, entry.name);

    if (!fs.existsSync(path.join(skillSrc, "SKILL.md"))) continue;

    try {
      safeCopyDir(skillSrc, skillDst);
    } catch (err) {
      errorBus.report(new AppError("SKILL_SYNC_FAILED", {
        cause: err instanceof Error ? err : new Error(String(err)),
        context: { skill: entry.name },
      }));
    }
  }
}
