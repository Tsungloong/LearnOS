/** Domain migrations extracted from ../migrations.ts. Keep migration behavior and ordering in the facade. */
/** Domain migrations extracted from ../migrations.ts. Keep migration behavior and ordering in the facade. */
import fs from "fs";
import path from "path";
import YAML from "js-yaml";
import { atomicWriteSync, safeReadYAMLSync } from "../../shared/safe-fs.ts";
import { saveConfig } from "../../lib/memory/config-loader.ts";
import { SessionFileRegistry } from "../../lib/session-files/session-file-registry.ts";
import { persistBrowserScreenshotFileSync } from "../../lib/session-files/browser-screenshot-file.ts";
import { parseSkillMetadata } from "../../lib/skills/skill-metadata.ts";
import { safeConversationStem } from "../../lib/conversations/agent-phone-projection.ts";
import { agentPhoneRuntimePatchFromMeta, parseAgentPhoneProjectionFrontmatter, removeFrontmatterKeys } from "./channel-phone.ts";
import { collectLegacySessionJsonlPaths, legacyBrowserScreenshot, legacySessionFileRefs, registerLegacySessionFile } from "./legacy-session-files.ts";
import { normalizeLegacyMemoryMasterDefaults, repairLegacyDeepSeekProviderModelIds } from "./session-metadata.ts";
export const MIGRATION_SAFE_SKILL_NAME = /^[a-zA-Z0-9][a-zA-Z0-9_-]{0,63}$/;

export function sanitizeMigrationSkillName(raw, fallback = "skill") {
  const candidate = typeof raw === "string" ? raw.trim() : "";
  if (MIGRATION_SAFE_SKILL_NAME.test(candidate)) return candidate;
  const slug = candidate
    .replace(/[^a-zA-Z0-9_-]+/g, "-")
    .replace(/^[^a-zA-Z0-9]+/, "")
    .replace(/-+/g, "-")
    .slice(0, 64)
    .replace(/[-_]+$/, "");
  if (MIGRATION_SAFE_SKILL_NAME.test(slug)) return slug;
  const fallbackCandidate = typeof fallback === "string" ? fallback.trim() : "skill";
  if (MIGRATION_SAFE_SKILL_NAME.test(fallbackCandidate)) return fallbackCandidate;
  return "skill";
}

export function escapeYamlScalar(value) {
  const text = String(value);
  return MIGRATION_SAFE_SKILL_NAME.test(text) ? text : JSON.stringify(text);
}

export function upsertFrontmatterLine(frontmatter, key, value) {
  const line = `${key}: ${value}`;
  const re = new RegExp(`(^|\\r?\\n)${key.replace(/[.*+?^${}()|[\]\\]/g, "\\$&")}\\s*:\\s*.*(?=\\r?\\n|$)`, "m");
  if (re.test(frontmatter)) {
    return frontmatter.replace(re, (match, prefix = "") => `${prefix}${line}`);
  }
  const trimmed = frontmatter.replace(/\s*$/, "");
  return `${trimmed}${trimmed ? "\n" : ""}${line}`;
}

export function rewriteSkillContentForGlobalPool(content, skillName) {
  const body = typeof content === "string" ? content : "";
  const match = body.match(/^---\s*\r?\n([\s\S]*?)\r?\n---(\r?\n|$)([\s\S]*)$/);
  if (!match) {
    return [
      "---",
      `name: ${escapeYamlScalar(skillName)}`,
      "default-enabled: false",
      "---",
      "",
      body,
    ].join("\n");
  }

  let frontmatter = match[1] || "";
  frontmatter = upsertFrontmatterLine(frontmatter, "name", escapeYamlScalar(skillName));
  frontmatter = upsertFrontmatterLine(frontmatter, "default-enabled", "false");
  return `---\n${frontmatter}\n---${match[2] || "\n"}${match[3] || ""}`;
}

export function skillFileContent(dirPath) {
  return fs.readFileSync(path.join(dirPath, "SKILL.md"), "utf-8");
}

export function skillContentsEquivalent(a, b) {
  return String(a) === String(b);
}

export function uniqueMigratedSkillName(skillsDir, preferredName, sourceContent, agentId) {
  const preferredPath = path.join(skillsDir, preferredName, "SKILL.md");
  if (!fs.existsSync(preferredPath)) {
    return { name: preferredName, copy: true };
  }
  const existingContent = fs.readFileSync(preferredPath, "utf-8");
  if (skillContentsEquivalent(existingContent, sourceContent)) {
    return { name: preferredName, copy: false };
  }

  const suffixBase = sanitizeMigrationSkillName(agentId, "agent");
  let index = 0;
  while (index < 1000) {
    const suffix = index === 0 ? suffixBase : `${suffixBase}-${index + 1}`;
    const stemMax = Math.max(1, 64 - suffix.length - 1);
    const stem = preferredName.slice(0, stemMax).replace(/[-_]+$/, "") || "skill";
    const candidate = sanitizeMigrationSkillName(`${stem}-${suffix}`, `${stem}-agent`);
    const candidatePath = path.join(skillsDir, candidate, "SKILL.md");
    const rewritten = rewriteSkillContentForGlobalPool(sourceContent, candidate);
    if (!fs.existsSync(candidatePath)) {
      return { name: candidate, copy: true };
    }
    const existing = fs.readFileSync(candidatePath, "utf-8");
    if (skillContentsEquivalent(existing, rewritten)) {
      return { name: candidate, copy: false };
    }
    index += 1;
  }

  throw new Error(`unable to find a free skill name for migrated skill "${preferredName}"`);
}

export function copyMigratedSkillDir(srcDir, dstDir, skillName, content) {
  fs.mkdirSync(path.dirname(dstDir), { recursive: true });
  const tmpDir = `${dstDir}.tmp-${process.pid}-${Date.now()}`;
  try {
    fs.rmSync(tmpDir, { recursive: true, force: true });
    fs.cpSync(srcDir, tmpDir, { recursive: true });
    fs.writeFileSync(
      path.join(tmpDir, "SKILL.md"),
      rewriteSkillContentForGlobalPool(content, skillName),
      "utf-8",
    );
    fs.renameSync(tmpDir, dstDir);
  } catch (err) {
    fs.rmSync(tmpDir, { recursive: true, force: true });
    throw err;
  }
}

export function enableSkillForAgentConfig(configPath, skillNames) {
  if (!fs.existsSync(configPath)) return false;
  const cfg = safeReadYAMLSync(configPath, null, YAML) || {};
  const current = Array.isArray(cfg.skills?.enabled) ? cfg.skills.enabled : [];
  const next = [...current];
  let changed = false;
  for (const name of skillNames) {
    if (!next.includes(name)) {
      next.push(name);
      changed = true;
    }
  }
  if (!changed) return false;
  saveConfig(configPath, { skills: { enabled: next } });
  return true;
}

/**
 * #31 — learned-skills 收敛到全局 skill pool
 *
 * 旧结构把 Agent 自学技能放在 `agents/<id>/learned-skills/`，这会让“经验”、
 * “反省”和“技能安装”混在一起，也让列表刷新出现多条来源链。新结构只有一个
 * 全局 skill pool：迁移时复制旧技能到 `{HANA_HOME}/skills`，并只把复制后的
 * skill name 写入来源 Agent 的 enabled 列表。为避免未来新 Agent 默认打开这些
 * 个性化技能，迁移出的 SKILL.md 会显式写入 `default-enabled: false`。
 */
export function migrateLearnedSkillsToGlobalSkillPool(ctx) {
  const { hanakoHome, agentsDir, log } = ctx;
  const skillsDir = path.join(hanakoHome, "skills");
  fs.mkdirSync(skillsDir, { recursive: true });

  let migrated = 0;
  let reused = 0;
  let renamed = 0;
  let agentsPatched = 0;

  let agentDirs;
  try {
    agentDirs = fs.readdirSync(agentsDir, { withFileTypes: true }).filter(d => d.isDirectory());
  } catch {
    return;
  }

  for (const agentEntry of agentDirs) {
    const agentId = agentEntry.name;
    const agentDir = path.join(agentsDir, agentId);
    const learnedDir = path.join(agentDir, "learned-skills");
    if (!fs.existsSync(learnedDir)) continue;

    const enableNames = [];
    const skillEntries = fs.readdirSync(learnedDir, { withFileTypes: true }).filter(d => d.isDirectory());
    for (const skillEntry of skillEntries) {
      const srcDir = path.join(learnedDir, skillEntry.name);
      const skillFile = path.join(srcDir, "SKILL.md");
      if (!fs.existsSync(skillFile)) continue;

      const sourceContent = skillFileContent(srcDir);
      const meta = parseSkillMetadata(sourceContent, skillEntry.name);
      const baseName = sanitizeMigrationSkillName(meta.name || skillEntry.name, skillEntry.name);
      const target = uniqueMigratedSkillName(skillsDir, baseName, sourceContent, agentId);
      const dstDir = path.join(skillsDir, target.name);

      if (target.copy) {
        copyMigratedSkillDir(srcDir, dstDir, target.name, sourceContent);
        migrated += 1;
        if (target.name !== baseName) renamed += 1;
      } else {
        reused += 1;
      }
      enableNames.push(target.name);
    }

    if (enableNames.length > 0) {
      const configPath = path.join(agentDir, "config.yaml");
      if (enableSkillForAgentConfig(configPath, enableNames)) {
        agentsPatched += 1;
      }
    }

    fs.rmSync(learnedDir, { recursive: true, force: true });
  }

  log?.(`[migrations] #31: learned skills migrated to global pool (copied=${migrated}, reused=${reused}, renamed=${renamed}, agents=${agentsPatched})`);
}

export const AGENT_PHONE_RUNTIME_KEYS = new Set([
  "phoneSessionFile",
  "lastPhoneSessionUsedAt",
  "phoneSessionStartedAt",
  "promptSnapshot",
]);

export const AGENT_PHONE_PROJECTION_RUNTIME_KEYS = new Set([
  ...AGENT_PHONE_RUNTIME_KEYS,
  "toolNames",
  "lastRefreshedDate",
]);

/**
 * #32 — Agent Phone runtime 状态从 projection 迁入 sidecar
 *
 * projection 是每个 Agent 的手机视图记录，不应该决定下一次 session 如何恢复。
 * 老版本把 session file、prompt snapshot、toolNames 等运行时字段写进 projection，
 * 会让旧工具面和旧 prompt 反过来污染新一轮执行。迁移把可复用 session 所需字段
 * 搬到 `phone/session-runtime/*.json`，并从 projection 删除 runtime 残留。
 */
export function migrateAgentPhoneRuntimeOutOfProjection(ctx) {
  const { agentsDir, log } = ctx;
  let moved = 0;
  let cleaned = 0;

  let agentEntries;
  try {
    agentEntries = fs.readdirSync(agentsDir, { withFileTypes: true }).filter((entry) => entry.isDirectory());
  } catch {
    log?.("[migrations] #32: no agents dir");
    return;
  }

  for (const agentEntry of agentEntries) {
    const agentDir = path.join(agentsDir, agentEntry.name);
    const conversationsDir = path.join(agentDir, "phone", "conversations");
    let projectionEntries;
    try {
      projectionEntries = fs.readdirSync(conversationsDir, { withFileTypes: true })
        .filter((entry) => entry.isFile() && entry.name.endsWith(".md"));
    } catch {
      continue;
    }

    for (const projectionEntry of projectionEntries) {
      const projectionPath = path.join(conversationsDir, projectionEntry.name);
      let raw;
      try {
        raw = fs.readFileSync(projectionPath, "utf-8");
      } catch {
        continue;
      }
      const frontmatter = parseAgentPhoneProjectionFrontmatter(raw);
      if (!frontmatter) continue;

      const runtimePatch = agentPhoneRuntimePatchFromMeta(frontmatter.meta);
      const nextProjection = removeFrontmatterKeys(raw, AGENT_PHONE_PROJECTION_RUNTIME_KEYS);
      if (nextProjection !== raw) {
        atomicWriteSync(projectionPath, nextProjection);
        cleaned += 1;
      }

      if (!Object.keys(runtimePatch).length) continue;
      const conversationId = frontmatter.meta.get("conversationId");
      if (!conversationId || typeof conversationId !== "string") continue;

      const runtimeDir = path.join(agentDir, "phone", "session-runtime");
      const runtimePath = path.join(runtimeDir, `${safeConversationStem(conversationId)}.json`);
      fs.mkdirSync(runtimeDir, { recursive: true });

      let existing: any = {};
      try {
        const parsed = fs.existsSync(runtimePath)
          ? JSON.parse(fs.readFileSync(runtimePath, "utf-8"))
          : {};
        existing = parsed && typeof parsed === "object" && !Array.isArray(parsed) ? parsed : {};
      } catch {
        existing = {};
      }

      const nextRuntime = {
        ...existing,
        agentId: frontmatter.meta.get("agentId") || existing.agentId || agentEntry.name,
        conversationId,
        conversationType: frontmatter.meta.get("conversationType")
          || existing.conversationType
          || (conversationId.startsWith("dm:") ? "dm" : "channel"),
        ...runtimePatch,
        updatedAt: existing.updatedAt || new Date().toISOString(),
      };
      delete (nextRuntime as any).toolNames;
      atomicWriteSync(runtimePath, JSON.stringify(nextRuntime, null, 2) + "\n");
      moved += 1;
    }
  }

  log?.(`[migrations] #32: agent phone runtime moved (runtime=${moved}, projections=${cleaned})`);
}

/**
 * #10 — 清除 summarizer / compiler 残留字段
 *
 * 这两个角色在 v0.55 架构重构时被列入 schema，但业务路径从未接通过任何调用，
 * 此次连同 ROLE_TO_PREF_KEY / SHARED_MODEL_KEYS / config.example.yaml 一起清理。
 * 用户机器上可能有以下残留，全部 delete key（不是写 null）：
 *   - preferences.json 的 summarizer_model / compiler_model
 *   - 每个 agent config.yaml 的 models.summarizer / models.compiler
 *
 * 幂等：缺失字段直接跳过；不抛错，避免拦住启动。
 */
export function cleanupSummarizerCompilerRemnants(ctx) {
  const { agentsDir, prefs, log } = ctx;

  // ── preferences ──
  const preferences = prefs.getPreferences();
  let prefsChanged = false;
  for (const key of ["summarizer_model", "compiler_model"]) {
    if (Object.prototype.hasOwnProperty.call(preferences, key)) {
      delete preferences[key];
      prefsChanged = true;
      log(`[migrations] #10: removed preferences.${key}`);
    }
  }
  if (prefsChanged) prefs.savePreferences(preferences);

  // ── agent config.yaml ──
  let agentDirs;
  try {
    agentDirs = fs.readdirSync(agentsDir, { withFileTypes: true }).filter(d => d.isDirectory());
  } catch {
    agentDirs = [];
  }

  for (const dir of agentDirs) {
    const cfgPath = path.join(agentsDir, dir.name, "config.yaml");
    const config = safeReadYAMLSync(cfgPath, null, YAML);
    if (!config?.models || typeof config.models !== "object") continue;

    let changed = false;
    for (const role of ["summarizer", "compiler"]) {
      if (Object.prototype.hasOwnProperty.call(config.models, role)) {
        delete config.models[role];
        changed = true;
        log(`[migrations] #10 ${dir.name}: removed models.${role}`);
      }
    }

    if (changed) {
      const tmp = cfgPath + ".tmp";
      fs.writeFileSync(
        tmp,
        YAML.dump(config, { indent: 2, lineWidth: -1, sortKeys: false, quotingType: "\"" }),
        "utf-8"
      );
      fs.renameSync(tmp, cfgPath);
    }
  }
}

/**
 * #12 — 老 session 文件引用补齐到 sidecar
 *
 * 这次 StageFile 收口后，历史消息恢复需要能从 sidecar 查询文件生命周期。
 * 老 JSONL 里可能只有 toolResult.details.files / artifactFile / inline screenshot，
 * 因此迁移只做两件事：
 *   1. 扫描历史消息里的本地文件路径，注册到对应 session 的 .files.json；
 *   2. 把旧 browser inline screenshot 物化成 session-files 缓存图片并注册。
 *
 * 迁移不重写 JSONL。恢复时由 sessions route 按 fileId / filePath / deterministic screenshot
 * path 回填 block 的生命周期字段。
 */
export function backfillLegacySessionFiles(ctx) {
  const { hanakoHome, agentsDir, log } = ctx;
  if (!hanakoHome || !agentsDir) return;

  const registry = new SessionFileRegistry({
    managedCacheRoot: path.join(hanakoHome, "session-files"),
  });
  const sessionPaths = collectLegacySessionJsonlPaths(agentsDir);
  let registered = 0;
  let materialized = 0;
  let skipped = 0;

  for (const sessionPath of sessionPaths) {
    let lines;
    try {
      lines = fs.readFileSync(sessionPath, "utf-8").split("\n").filter(Boolean);
    } catch (err) {
      skipped++;
      log(`[migrations] #12: skipped unreadable session ${sessionPath} (${err.message})`);
      continue;
    }

    for (const line of lines) {
      let entry;
      try {
        entry = JSON.parse(line);
      } catch {
        skipped++;
        continue;
      }
      const msg = entry?.message;
      if (entry?.type !== "message" || msg?.role !== "toolResult") continue;

      for (const ref of legacySessionFileRefs(msg)) {
        const ok = registerLegacySessionFile({ registry, sessionPath, ref, hanakoHome, log });
        if (ok) registered++;
        else skipped++;
      }

      const screenshot = legacyBrowserScreenshot(msg);
      if (screenshot?.base64) {
        try {
          persistBrowserScreenshotFileSync({
            hanakoHome,
            sessionPath,
            base64: screenshot.base64,
            mimeType: screenshot.mimeType || "image/png",
            registerSessionFile: (record) => registry.registerFile(record),
          });
          materialized++;
        } catch (err) {
          skipped++;
          log(`[migrations] #12: skipped browser screenshot in ${sessionPath} (${err.message})`);
        }
      }
    }
  }

  log(`[migrations] #12: session file sidecars backfilled (files=${registered}, screenshots=${materialized}, skipped=${skipped})`);
}

/**
 * #13 — 最近兼容状态显式化
 *
 * v0.142.x 连续收紧了两个运行时契约：
 *   1. 官方 DeepSeek provider 不能把 provider id "deepseek" 当作模型 id；
 *   2. v0.142.x 时新建 agent 的 memory.enabled 曾改为默认关闭。
 *
 * 老数据里这两处都可能靠“隐式旧语义”存活：DeepSeek 旧列表可能含非法 id；
 * 老 agent 缺 memory.enabled 时，旧运行时一直按开启处理。迁移只修磁盘真相源，
 * 不把兼容判断散落到同步模型、Agent 初始化或前端读配置路径里。
 * 当前版本的新写入路径重新默认开启，迁移仍不覆盖已有显式用户选择。
 */
export function normalizeRecentLegacyCompatibilityState(ctx) {
  const deepseekPatched = repairLegacyDeepSeekProviderModelIds(ctx);
  const memoryPatched = normalizeLegacyMemoryMasterDefaults(ctx);
  ctx.log?.(`[migrations] #13: recent compatibility normalized (deepseek=${deepseekPatched}, memory=${memoryPatched})`);
}
