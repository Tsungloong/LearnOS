import fs from "fs";
import path from "path";
import os from "os";
import crypto from "crypto";
import { extractZip } from "../../../lib/extract-zip.ts";
import { registerSessionFileFromRequest } from "../../../lib/session-files/session-file-response.ts";
import { comparePluginVersions } from "../../../lib/plugin-versioning.ts";
import {
  createPluginInstallBackup,
  restorePluginInstallBackup,
} from "../../../lib/plugin-install-backups.ts";
import { detectIncompatiblePluginFormat } from "../../../lib/plugin-format-guard.ts";
import { createModuleLogger } from "../../../lib/debug-log.ts";
import { createPluginRouteError, safePathSegment } from "./surface.ts";

const log = createModuleLogger("plugin-install");
const MAX_PLUGIN_RELEASE_PACKAGE_SIZE = 50 * 1024 * 1024;

export function assertInsideDir(childPath: string, parentDir: string) {
  const child = path.resolve(childPath);
  const parent = path.resolve(parentDir);
  const parentWithSep = parent.endsWith(path.sep) ? parent : `${parent}${path.sep}`;
  if (child !== parent && !child.startsWith(parentWithSep)) {
    throw createPluginRouteError("Plugin install target escaped plugins directory", 400, "PLUGIN_INSTALL_PATH_INVALID");
  }
}

export function readPluginDescriptorForInstall(pm: any, pluginDir: string) {
  const formatIssue = detectIncompatiblePluginFormat(pluginDir);
  if (formatIssue) {
    throw createPluginRouteError(formatIssue.message, 400, formatIssue.code);
  }
  if (typeof pm.readPluginDescriptor === "function") {
    return pm.readPluginDescriptor(pluginDir, path.basename(pluginDir));
  }
  const manifestPath = path.join(pluginDir, "manifest.json");
  if (!fs.existsSync(manifestPath)) {
    throw createPluginRouteError("Not a valid plugin directory", 400, "PLUGIN_INVALID");
  }
  const manifest = JSON.parse(fs.readFileSync(manifestPath, "utf8"));
  const id = manifest?.id || path.basename(pluginDir);
  return {
    id,
    name: manifest?.name || id,
    version: manifest?.version || "0.0.0",
    manifest,
    pluginDir,
  };
}

export function findInstalledPlugin(pm: any, pluginId: string, candidateDir?: string) {
  const plugins = typeof pm.listPlugins === "function" ? pm.listPlugins({ source: "community" }) : [];
  return plugins.find((plugin) => (
    plugin.id === pluginId
    || (candidateDir && plugin.pluginDir && path.resolve(plugin.pluginDir) === path.resolve(candidateDir))
  )) || null;
}

export function readInstalledVersion(pm: any, pluginId: string, targetDir: string) {
  const existing = findInstalledPlugin(pm, pluginId, targetDir);
  if (existing?.version) return existing.version;
  const manifestPath = path.join(targetDir, "manifest.json");
  if (!fs.existsSync(manifestPath)) return null;
  try {
    const manifest = JSON.parse(fs.readFileSync(manifestPath, "utf8"));
    return manifest?.version || null;
  } catch {
    return null;
  }
}

export function removePluginInstallRecord(engine: any, pluginId: string) {
  if (!pluginId) return;
  if (typeof engine?.removePluginInstallRecord === "function") {
    engine.removePluginInstallRecord(pluginId);
  }
}

export function reconcileMissingPluginDirectories(engine: any, pm: any) {
  const removed = typeof pm?.reconcileMissingPluginDirectories === "function"
    ? pm.reconcileMissingPluginDirectories()
    : [];
  if (!Array.isArray(removed) || removed.length === 0) return [];
  for (const entry of removed) {
    if ((entry?.source || "community") !== "community") continue;
    removePluginInstallRecord(engine, entry.id);
  }
  return removed;
}

export function defaultCommunityPluginDir(pm: any, pluginId: string) {
  const userPluginsDir = typeof pm?.getUserPluginsDir === "function"
    ? pm.getUserPluginsDir()
    : null;
  if (!userPluginsDir) return null;
  return path.join(userPluginsDir, safePathSegment(pluginId, pluginId));
}

export function readLiveOrReconciledInstallRecord(engine: any, pm: any, pluginId: string, installedPlugin: any) {
  if (installedPlugin) return null;
  const record = typeof engine?.getPluginInstallRecord === "function"
    ? engine.getPluginInstallRecord(pluginId)
    : null;
  if (!record) return null;
  const defaultDir = defaultCommunityPluginDir(pm, pluginId);
  if (defaultDir && !fs.existsSync(defaultDir)) {
    removePluginInstallRecord(engine, pluginId);
    return null;
  }
  return record;
}

export function getInstallTargetDir(pm: any, desc: any, stagedDir: string, userPluginsDir: string) {
  const idSegment = safePathSegment(desc.id, path.basename(stagedDir));
  const defaultTarget = path.join(userPluginsDir, idSegment);
  const existing = findInstalledPlugin(pm, desc.id, defaultTarget);
  const targetDir = existing?.pluginDir || defaultTarget;
  assertInsideDir(targetDir, userPluginsDir);
  return targetDir;
}

export async function stagePluginSource({ pm, sourcePath, userPluginsDir }: { pm: any; sourcePath: string; userPluginsDir: string }) {
  const stat = fs.statSync(sourcePath);
  const cleanupPaths = [];
  fs.mkdirSync(userPluginsDir, { recursive: true });
  const tmpTarget = fs.mkdtempSync(path.join(userPluginsDir, ".installing-"));
  cleanupPaths.push(tmpTarget);

  try {
    let pluginSrc = null;
    if (sourcePath.endsWith(".zip")) {
      const extractDir = fs.mkdtempSync(path.join(os.tmpdir(), "plugin-install-"));
      cleanupPaths.push(extractDir);
      await extractZip(sourcePath, extractDir);
      const entries = fs.readdirSync(extractDir, { withFileTypes: true });
      pluginSrc = entries.length === 1 && entries[0].isDirectory()
        ? path.join(extractDir, entries[0].name)
        : extractDir;
    } else if (stat.isDirectory()) {
      pluginSrc = sourcePath;
    } else {
      throw createPluginRouteError("Path must be a .zip file or directory", 400, "PLUGIN_INSTALL_SOURCE_INVALID");
    }

    const formatIssue = detectIncompatiblePluginFormat(pluginSrc);
    if (formatIssue) {
      throw createPluginRouteError(formatIssue.message, 400, formatIssue.code);
    }
    fs.cpSync(pluginSrc, tmpTarget, { recursive: true });
    if (!pm.isValidPluginDir(tmpTarget)) {
      throw createPluginRouteError("Not a valid plugin directory", 400, "PLUGIN_INVALID");
    }
    return { stagedDir: tmpTarget, cleanupPaths };
  } catch (err) {
    for (const cleanupPath of cleanupPaths) {
      fs.rmSync(cleanupPath, { recursive: true, force: true });
    }
    throw err;
  }
}

export function assertExpectedPlugin(desc: any, { expectedPluginId, expectedVersion }: { expectedPluginId?: string; expectedVersion?: string }) {
  if (expectedPluginId && desc.id !== expectedPluginId) {
    throw createPluginRouteError(
      `Marketplace package id mismatch: expected "${expectedPluginId}", got "${desc.id}"`,
      409,
      "PLUGIN_PACKAGE_ID_MISMATCH",
    );
  }
  if (expectedVersion && comparePluginVersions(desc.version, expectedVersion) !== 0) {
    throw createPluginRouteError(
      `Marketplace package version mismatch: expected v${expectedVersion}, got v${desc.version}`,
      409,
      "PLUGIN_PACKAGE_VERSION_MISMATCH",
    );
  }
}

export function assertInstallEntryHealthy(entry: any) {
  if (!entry) {
    throw createPluginRouteError("Plugin install failed", 500, "PLUGIN_INSTALL_FAILED");
  }
  if (entry.status === "failed") {
    throw createPluginRouteError(entry.error || "Plugin install failed", 500, "PLUGIN_INSTALL_FAILED");
  }
  if (entry.status === "incompatible") {
    throw createPluginRouteError(entry.error || "Plugin is incompatible with this app version", 409, "PLUGIN_VERSION_INCOMPATIBLE");
  }
}

export async function restoreAfterFailedInstall({ engine, pm, backup, targetDir, desc }: { engine: any; pm: any; backup: any; targetDir: string; desc: any }) {
  if (backup && restorePluginInstallBackup(backup, targetDir)) {
    try {
      await pm.installPlugin(targetDir, { source: "community" });
      await engine.syncPluginExtensions();
    } catch (restoreErr) {
      log.warn(`failed to reload restored plugin "${desc.id}": ${restoreErr.message}`);
    }
    return;
  }
  fs.rmSync(targetDir, { recursive: true, force: true });
  if (desc?.id && typeof pm.removePlugin === "function") {
    try {
      await pm.removePlugin(desc.id, { source: "community", persist: false });
    } catch {
      // The failed install may not have reached the plugin registry.
    }
  }
}

export async function installPluginFromPath({
  engine,
  pm,
  sourcePath,
  sessionPath,
  expectedPluginId,
  expectedVersion,
  allowDowngrade = false,
  installRecord = {},
}: {
  engine?: any;
  pm?: any;
  sourcePath?: any;
  sessionPath?: any;
  expectedPluginId?: string;
  expectedVersion?: string;
  allowDowngrade?: boolean;
  installRecord?: Record<string, any>;
} = {}) {
  fs.statSync(sourcePath);
  const sourceFile = registerSessionFileFromRequest(engine, {
    sessionPath,
    filePath: sourcePath,
    label: path.basename(sourcePath),
    origin: "plugin_install_source",
    storageKind: "install_source",
  } as any);
  const userPluginsDir = pm.getUserPluginsDir();
  const { stagedDir, cleanupPaths } = await stagePluginSource({ pm, sourcePath, userPluginsDir });
  let desc = null;
  let targetDir = null;
  let backup = null;

  try {
    desc = readPluginDescriptorForInstall(pm, stagedDir);
    assertExpectedPlugin(desc, { expectedPluginId, expectedVersion });
    targetDir = getInstallTargetDir(pm, desc, stagedDir, userPluginsDir);
    const installedVersion = readInstalledVersion(pm, desc.id, targetDir);
    if (installedVersion && comparePluginVersions(desc.version, installedVersion) < 0 && !allowDowngrade) {
      throw createPluginRouteError(
        `Installing v${desc.version} would downgrade installed v${installedVersion}`,
        409,
        "PLUGIN_VERSION_DOWNGRADE",
      );
    }

    backup = createPluginInstallBackup({
      hanakoHome: engine.hanakoHome,
      pluginId: desc.id,
      pluginDir: targetDir,
      version: installedVersion,
    } as any);
    fs.rmSync(targetDir, { recursive: true, force: true });
    fs.renameSync(stagedDir, targetDir);

    let entry;
    try {
      entry = await pm.installPlugin(targetDir, { source: "community" });
      assertInstallEntryHealthy(entry);
      await engine.syncPluginExtensions();
    } catch (err) {
      await restoreAfterFailedInstall({ engine, pm, backup, targetDir, desc });
      throw err;
    }

    engine.recordPluginInstall?.({
      pluginId: entry.id || desc.id,
      installedVersion: entry.version || desc.version,
      source: "local",
      sourcePath,
      ...installRecord,
    });

    return {
      ...entry,
      ...(sourceFile ? { sourceFile } : {}),
    };
  } finally {
    for (const cleanupPath of cleanupPaths) {
      fs.rmSync(cleanupPath, { recursive: true, force: true });
    }
  }
}

export function decodeHttpConfigValues(values: any) {
  if (!values || typeof values !== "object" || Array.isArray(values)) return {};
  return Object.fromEntries(
    Object.entries(values).map(([key, value]) => [key, value === null ? undefined : value]),
  );
}

export function decodeHttpConfigBody(body: any) {
  if (!body || typeof body !== "object" || Array.isArray(body)) {
    return { values: {}, scope: "global", agentId: undefined, sessionPath: undefined };
  }
  const hasValuesEnvelope = Object.prototype.hasOwnProperty.call(body, "values");
  const rawValues = hasValuesEnvelope
    ? body.values
    : Object.fromEntries(
        Object.entries(body).filter(([key]) => !["scope", "agentId", "sessionPath"].includes(key)),
      );
  return {
    values: decodeHttpConfigValues(rawValues),
    scope: body.scope || "global",
    agentId: body.agentId,
    sessionPath: body.sessionPath,
  };
}

export function validateImageGenDefaultImageModel(engine: any, values: any) {
  if (!values || typeof values !== "object" || Array.isArray(values)) return null;
  if (!Object.prototype.hasOwnProperty.call(values, "defaultImageModel")) return null;
  const value = values.defaultImageModel;
  if (value === undefined || value === null) return null;
  if (!value || typeof value !== "object" || Array.isArray(value)) {
    return "defaultImageModel must be an object with provider and id";
  }
  const providerId = typeof value.provider === "string" ? value.provider.trim() : "";
  const modelId = typeof value.id === "string" ? value.id.trim() : "";
  if (!providerId || !modelId) return "defaultImageModel requires provider and id";

  const providerRegistry = engine?.providerRegistry;
  if (typeof providerRegistry?.resolveMediaModel !== "function") return null;

  let resolved;
  try {
    resolved = providerRegistry.resolveMediaModel({
      providerId,
      modelId,
      capability: "image_generation",
    });
  } catch (err) {
    return err?.message || String(err);
  }

  const protocolId = resolved?.model?.protocolId;
  if (!protocolId) return `Media model "${providerId}/${modelId}" missing protocolId`;

  const imageGenCtx = engine?.pluginManager?.getPlugin?.("image-gen")?.ctx;
  const adapterRegistry = imageGenCtx?._mediaGen?.registry;
  if (!adapterRegistry) return null;

  const adapter = adapterRegistry.getProtocol?.(protocolId) || adapterRegistry.get?.(providerId);
  if (!adapter) return `No image generation adapter registered for protocol "${protocolId}"`;
  return null;
}

export async function downloadMarketplaceRelease({ engine, plugin }: { engine: any; plugin: any }) {
  const dist = plugin?.distribution;
  if (!dist || dist.kind !== "release") {
    const err = new Error("Plugin has no release distribution") as Error & { status: number };
    err.status = 400;
    throw err;
  }
  if (!dist.packageUrl || !dist.sha256) {
    const err = new Error("Plugin release distribution is missing packageUrl or sha256") as Error & { status: number };
    err.status = 400;
    throw err;
  }

  const expectedSha256 = String(dist.sha256).trim();
  if (!/^[a-f0-9]{64}$/.test(expectedSha256)) {
    const err = new Error("Plugin release sha256 must be 64 lowercase hex characters") as Error & { status: number };
    err.status = 400;
    throw err;
  }

  const packageUrl = new URL(dist.packageUrl);
  if (packageUrl.protocol !== "https:") {
    const err = new Error("Plugin release packageUrl must use https") as Error & { status: number };
    err.status = 400;
    throw err;
  }

  const fetchImpl = engine.fetch || globalThis.fetch;
  if (typeof fetchImpl !== "function") {
    const err = new Error("fetch is unavailable") as Error & { status: number };
    err.status = 500;
    throw err;
  }
  if (!engine.hanakoHome) {
    const err = new Error("HANA_HOME is unavailable for plugin release installation") as Error & { status: number };
    err.status = 500;
    throw err;
  }

  const res = await fetchImpl(packageUrl.toString());
  if (!res.ok) {
    const err = new Error(`Plugin release download failed: ${res.status}`) as Error & { status: number };
    err.status = 502;
    throw err;
  }
  const contentLength = Number(res.headers?.get?.("content-length") || 0);
  if (contentLength > MAX_PLUGIN_RELEASE_PACKAGE_SIZE) {
    const err = new Error("Plugin release package is too large") as Error & { status: number };
    err.status = 413;
    throw err;
  }

  const body = Buffer.from(await res.arrayBuffer());
  if (body.length > MAX_PLUGIN_RELEASE_PACKAGE_SIZE) {
    const err = new Error("Plugin release package is too large") as Error & { status: number };
    err.status = 413;
    throw err;
  }
  const actualSha256 = crypto.createHash("sha256").update(body).digest("hex");
  if (actualSha256 !== expectedSha256) {
    const err = new Error("Plugin release sha256 mismatch") as Error & { status: number };
    err.status = 502;
    throw err;
  }

  const pluginId = safePathSegment(plugin.id, "plugin");
  const version = safePathSegment(plugin.version, "0.0.0");
  const downloadsDir = path.join(engine.hanakoHome, "plugin-install-sources", pluginId, version);
  fs.mkdirSync(downloadsDir, { recursive: true });
  const packagePath = path.join(downloadsDir, `${pluginId}-${version}.zip`);
  fs.writeFileSync(packagePath, body);
  return packagePath;
}

