/** shell-discovery responsibilities extracted from ../win32-exec.ts. */
/** shell-discovery responsibilities extracted from ../win32-exec.ts. */
import { existsSync } from "fs";
import path, { dirname, join, resolve } from "path";
import { spawnSync } from "child_process";
import { resourceSiblingDir } from ".././win32-sandbox-helper.ts";
import { createModuleLogger } from "../../debug-log.ts";
import { isWin32PathLike } from "../../shell/shell-utils.ts";
import { getShellEnvForCandidate } from "./runtime-env.ts";
export const log = createModuleLogger("win32-exec");

// ── Shell 查找 ──

export let _cachedShell = null; // { shell, args, label }

export function clearCachedShell() {
  _cachedShell = null;
}

export const PROBE_TOKEN = "__hana_probe_ok__";
export const PYTHON_COMMANDS = new Set(["python", "python.exe", "python3", "python3.exe"]);
export const NODE_COMMANDS = new Set(["node", "node.exe"]);
export const POWERSHELL_COMMANDS = new Set(["powershell", "powershell.exe", "pwsh", "pwsh.exe"]);
export const WIN32_SANDBOX_ENV_DIR = "win32-sandbox-env";
export const STATUS_DLL_INIT_FAILED_UNSIGNED = 0xC0000142;
export const STATUS_DLL_INIT_FAILED_SIGNED = -1073741502;
export const WIN32_SANDBOX_HELPER_LAUNCH_FAILURE_RE = /hana-win-sandbox:\s+CreateProcessAsUserW failed/i;
export const WIN32_DIAGNOSTIC_OUTPUT_PREVIEW_LIMIT = 8192;

// 枚举 Windows 盘符 C-Z（A/B 是软盘遗留，不扫）。
// 用户可能把 Git/MSYS2/Cygwin 装在任意非 C 盘（如 D:\Git、E:\msys64），
// 硬编码只找 C:/D: 在非这两个盘的机器上会直接失去 fallback。
export const DRIVE_LETTERS = "CDEFGHIJKLMNOPQRSTUVWXYZ".split("");

export function joinRuntimePath(root, ...segments) {
  return isWin32PathLike(root) ? path.win32.join(root, ...segments) : join(root, ...segments);
}

export function dirnameRuntimePath(filePath) {
  return isWin32PathLike(filePath) ? path.win32.dirname(filePath) : dirname(filePath);
}

export function basenameRuntimePath(filePath) {
  return isWin32PathLike(filePath) ? path.win32.basename(filePath) : path.basename(filePath);
}

export function resolveRuntimePath(root, target) {
  return isWin32PathLike(root) || isWin32PathLike(target)
    ? path.win32.resolve(root || "", target)
    : resolve(root || "", target);
}

export function normalizeRuntimePathForCompare(target) {
  const raw = String(target || "");
  return (isWin32PathLike(raw) ? path.win32.normalize(raw) : path.resolve(raw)).toLowerCase();
}

export function runtimePathsEqual(a, b) {
  return normalizeRuntimePathForCompare(a) === normalizeRuntimePathForCompare(b);
}

export function isInsideRuntimeRoot(target, root) {
  if (!target || !root) return false;
  const winPath = isWin32PathLike(target) || isWin32PathLike(root);
  const targetNorm = normalizeRuntimePathForCompare(target);
  const rootNorm = normalizeRuntimePathForCompare(root);
  const rel = winPath ? path.win32.relative(rootNorm, targetNorm) : path.relative(rootNorm, targetNorm);
  const isAbs = winPath ? path.win32.isAbsolute(rel) : path.isAbsolute(rel);
  return rel === "" || (!!rel && !rel.startsWith("..") && !isAbs);
}

export function pushUniqueRuntimePath(list, item) {
  if (!item) return;
  const key = String(item).toLowerCase();
  if (list.some(existing => String(existing).toLowerCase() === key)) return;
  list.push(item);
}

export function getBundledGitRoots(env = process.env, deps: Record<string, any> = {}) {
  const resourcesPath = deps.resourcesPath !== undefined ? deps.resourcesPath : (process as any).resourcesPath;
  const resolveResourceSibling = deps.resourceSiblingDir || ((name, options) => resourceSiblingDir(name, options));
  const roots = [
    resourcesPath ? joinRuntimePath(resourcesPath, "git") : null,
    env.HANA_ROOT ? resolve(env.HANA_ROOT, "..", "git") : null,
    resolveResourceSibling("git", { env }),
  ].filter(Boolean);

  const found = [];
  for (const root of roots) {
    pushUniqueRuntimePath(found, root);
  }
  return found;
}

/**
 * 对候选 shell 做 probe：用 spawnSync 跑 echo，确认 shell 可正常启动
 */
export function probeShell(shell, args, env = process.env) {
  try {
    const result = spawnSync(shell, [...args, `echo ${PROBE_TOKEN}`], {
      encoding: "utf-8",
      timeout: 5000,
      windowsHide: true,
      stdio: ["ignore", "pipe", "pipe"],
      env,
    });
    const stdout = (result.stdout || "").trim();
    // 检查 exit code + stdout 有实际输出 + 包含 probe token
    // 避免 shell 启动成功但 stdout pipe 失效（Windows detached 进程常见问题）
    return result.status === 0 && stdout.length > 0 && stdout.includes(PROBE_TOKEN);
  } catch {
    return false;
  }
}

/**
 * 收集所有磁盘上存在的 shell 候选（不缓存、不 probe）
 *
 * 只收集 bash 兼容 shell（PI SDK 生成 POSIX shell 命令，PowerShell 语法不兼容）。
 *
 * 查找顺序：
 * 1. 系统 Git Bash（标准 + 常见安装位置）
 * 2. 注册表查询 Git 安装路径
 * 3. 内嵌 PortableGit 的 POSIX runtime（打包进 resources/git/）
 * 4. PATH 上的 bash.exe / sh.exe
 * 5. MSYS2 / Cygwin
 */
export function getBundledShellCandidates(env = process.env, deps: Record<string, any> = {}) {
  const exists = deps.exists || existsSync;
  const found = [];
  const gitRoots = getBundledGitRoots(env, deps);
  for (const gitRoot of gitRoots) {
    const shellCandidates = [
      { relative: ["bin", "bash.exe"], args: ["-lc"], label: "PortableGit bash.exe" },
      { relative: ["usr", "bin", "bash.exe"], args: ["-lc"], label: "PortableGit usr/bin/bash.exe" },
      { relative: ["mingw64", "bin", "bash.exe"], args: ["-lc"], label: "PortableGit mingw64/bin/bash.exe" },
      { relative: ["mingw64", "bin", "sh.exe"], args: ["-c"], label: "PortableGit sh.exe" },
      { relative: ["mingw64", "bin", "ash.exe"], args: ["-c"], label: "Legacy MinGit ash.exe" },
      { relative: ["mingw64", "bin", "busybox.exe"], args: ["sh", "-c"], label: "Legacy MinGit busybox.exe" },
    ];
    for (const candidate of shellCandidates) {
      const shell = joinRuntimePath(gitRoot, ...candidate.relative);
      if (exists(shell) && !found.some(c => c.shell === shell)) {
        found.push({
          shell,
          args: candidate.args,
          label: `Bundled ${candidate.label} (${shell})`,
          bundledRoot: gitRoot,
        });
      }
    }
  }
  return found;
}

export function getBundledGitCandidates(env = process.env, deps: Record<string, any> = {}) {
  const exists = deps.exists || existsSync;
  const found = [];
  for (const gitRoot of getBundledGitRoots(env, deps)) {
    for (const relative of [
      ["cmd", "git.exe"],
      ["mingw64", "bin", "git.exe"],
    ]) {
      const git = joinRuntimePath(gitRoot, ...relative);
      if (exists(git) && !found.some(c => c.git === git)) {
        found.push({
          git,
          label: `Bundled PortableGit git.exe (${git})`,
          bundledRoot: gitRoot,
        });
      }
    }
  }
  return found;
}

export function getAllGitCandidates({ bundledOnly = false, env = process.env } = {}) {
  const found = [...getBundledGitCandidates(env)];
  if (bundledOnly) return found;

  const addIfExists = (git, label) => {
    if (!git || !existsSync(git)) return;
    if (found.some(c => String(c.git).toLowerCase() === String(git).toLowerCase())) return;
    found.push({ git, label });
  };

  try {
    const result = spawnSync("where", ["git.exe"], {
      encoding: "utf-8",
      timeout: 5000,
      windowsHide: true,
    });
    if (result.status === 0 && result.stdout) {
      for (const line of result.stdout.trim().split(/\r?\n/)) {
        const candidate = line.trim();
        if (!candidate) continue;
        addIfExists(candidate, `PATH git.exe (${candidate})`);
        if (found.some(c => c.git === candidate)) break;
      }
    }
  } catch {}

  const gitRoots = [];
  if (env.ProgramFiles) gitRoots.push(`${env.ProgramFiles}\\Git`);
  if (env["ProgramFiles(x86)"]) gitRoots.push(`${env["ProgramFiles(x86)"]}\\Git`);
  if (env.LOCALAPPDATA) gitRoots.push(`${env.LOCALAPPDATA}\\Programs\\Git`);
  if (env.USERPROFILE) gitRoots.push(`${env.USERPROFILE}\\scoop\\apps\\git\\current`);
  for (const d of DRIVE_LETTERS) gitRoots.push(`${d}:\\Git`);

  for (const root of gitRoots) {
    addIfExists(`${root}\\cmd\\git.exe`, `Git for Windows (${root}\\cmd\\git.exe)`);
  }

  return found;
}

export function findGitRuntime({ env = process.env, bundledOnly = false } = {}) {
  const candidates = getAllGitCandidates({ env, bundledOnly });
  const gitRuntime = candidates[0] ?? null;
  if (gitRuntime) return gitRuntime;

  if (bundledOnly) {
    throw new Error(
      "[win32-exec] Sandboxed Git commands require bundled Git runtime, " +
      "but resources/git/cmd/git.exe was not found. Rebuild the Windows package with vendor/git-portable."
    );
  }

  throw new Error(
    "[win32-exec] No usable git.exe found. Install Git for Windows or rebuild HanaAgent with bundled PortableGit."
  );
}

export function getAllShellCandidates({ preferBundled = false, bundledOnly = false, env = process.env } = {}) {
  const found = [];
  const bundled = getBundledShellCandidates(env);

  if (preferBundled) found.push(...bundled);
  if (bundledOnly) return found;

  // ── 1. 系统 Git Bash 标准 + 常见安装位置 ──
  const gitBashPaths = [];
  if (env.ProgramFiles) {
    gitBashPaths.push(`${env.ProgramFiles}\\Git\\bin\\bash.exe`);
  }
  if (env["ProgramFiles(x86)"]) {
    gitBashPaths.push(`${env["ProgramFiles(x86)"]}\\Git\\bin\\bash.exe`);
  }
  if (env.LOCALAPPDATA) {
    gitBashPaths.push(`${env.LOCALAPPDATA}\\Programs\\Git\\bin\\bash.exe`);
  }
  if (env.USERPROFILE) {
    gitBashPaths.push(`${env.USERPROFILE}\\scoop\\apps\\git\\current\\bin\\bash.exe`);
  }
  // 绿色版 / 根目录安装：扫 C-Z 盘，覆盖 E:\Git、F:\Git 等非标准盘符
  for (const d of DRIVE_LETTERS) {
    gitBashPaths.push(`${d}:\\Git\\bin\\bash.exe`);
  }

  for (const p of gitBashPaths) {
    if (existsSync(p)) {
      found.push({ shell: p, args: ["-c"], label: `Git Bash (${p})` });
    }
  }

  // ── 2. 注册表查询 Git 安装路径 ──
  for (const regKey of [
    "HKLM\\SOFTWARE\\GitForWindows",
    "HKCU\\SOFTWARE\\GitForWindows",
    "HKLM\\SOFTWARE\\WOW6432Node\\GitForWindows",
  ]) {
    try {
      const result = spawnSync("reg", ["query", regKey, "/v", "InstallPath"], {
        encoding: "utf-8",
        timeout: 5000,
        windowsHide: true,
      });
      if (result.status === 0 && result.stdout) {
        const match = result.stdout.match(/InstallPath\s+REG_SZ\s+(.+)/i);
        if (match) {
          const gitBash = join(match[1].trim(), "bin", "bash.exe");
          if (existsSync(gitBash) && !found.some(c => c.shell === gitBash)) {
            found.push({ shell: gitBash, args: ["-c"], label: `Git Bash via registry ${regKey} (${gitBash})` });
          }
        }
      }
    } catch {}
  }

  // ── 3. 内嵌 PortableGit 的 POSIX runtime ──
  if (!preferBundled) {
    for (const candidate of bundled) {
      if (!found.some(c => c.shell === candidate.shell)) found.push(candidate);
    }
  }

  // ── 4. PATH 上的 bash.exe / sh.exe ──
  for (const name of ["bash.exe", "sh.exe"]) {
    try {
      const result = spawnSync("where", [name], { encoding: "utf-8", timeout: 5000, windowsHide: true });
      if (result.status === 0 && result.stdout) {
        for (const line of result.stdout.trim().split(/\r?\n/)) {
          const candidate = line.trim();
          if (!candidate || !existsSync(candidate)) continue;
          if (found.some(c => c.shell === candidate)) continue;
          // System32/SysWOW64 下的 bash.exe 是 WSL launcher，不是真正的 bash shell
          // WSL 进入不同的文件系统命名空间，cwd/PATH/编码全对不上
          const lower = candidate.toLowerCase();
          if (lower.includes("\\windows\\system32\\") || lower.includes("\\windows\\syswow64\\")) continue;
          found.push({ shell: candidate, args: ["-c"], label: `PATH ${name} (${candidate})` });
          break;
        }
      }
    } catch {}
  }

  // ── 5. MSYS2 / Cygwin ──
  // 默认装在盘符根下的 msys64 / cygwin64 / cygwin，扫 C-Z 盘覆盖非 C 盘安装
  for (const d of DRIVE_LETTERS) {
    for (const p of [
      `${d}:\\msys64\\usr\\bin\\bash.exe`,
      `${d}:\\cygwin64\\bin\\bash.exe`,
      `${d}:\\cygwin\\bin\\bash.exe`,
    ]) {
      if (existsSync(p) && !found.some(c => c.shell === p)) {
        found.push({ shell: p, args: ["-c"], label: `MSYS2/Cygwin (${p})` });
      }
    }
  }

  // PowerShell 不在候选列表中：PI SDK 生成 bash 语法（&&、管道、command substitution 等），
  // PowerShell 语法完全不兼容，静默降级只会让每条命令以莫名方式失败。
  // 如果所有 bash 兼容 shell 都不可用，应该 fail fast 并给出明确的安装指引。

  return found;
}

/**
 * 从候选列表中找到第一个 probe 成功的 shell 并缓存
 * @param {string} [startAfter] - 跳过此路径及之前的所有候选（用于降级重试）
 */
export function shellCacheMatchesOptions(shellInfo: any, options: Record<string, any> = {}) {
  if (!shellInfo) return false;
  if (options.bundledOnly && !shellInfo.bundledRoot) return false;
  if (options.preferBundled && !shellInfo.bundledRoot) return false;
  return true;
}

export function findAndCacheShell(startAfter: any, options: Record<string, any> = {}) {
  // 有缓存且不是降级重试 → 直接返回
  if (_cachedShell && !startAfter && shellCacheMatchesOptions(_cachedShell, options)) return _cachedShell;

  const candidates = getAllShellCandidates(options);

  // 降级重试：跳过 startAfter 及之前的候选
  let startIdx = 0;
  if (startAfter) {
    const idx = candidates.findIndex(c => c.shell === startAfter);
    if (idx >= 0) startIdx = idx + 1;
  }

  const failures = [];

  for (let i = startIdx; i < candidates.length; i++) {
    const c = candidates[i];
    const probeEnv = getShellEnvForCandidate(options.env || process.env, c);
    if (probeShell(c.shell, c.args, probeEnv)) {
      _cachedShell = c;
      return c;
    }
    failures.push(c.label);
  }

  // 全部失败
  const allLabels = startAfter
    ? [`(前序已跳过)`, ...failures]
    : candidates.map(c => c.label);
  if (options.bundledOnly) {
    throw new Error(
      `[win32-exec] Sandboxed POSIX commands require bundled POSIX runtime under resources/git.\n` +
      `Tried bundled candidates:\n${allLabels.map(s => `  - ${s}`).join("\n") || "  - (none found)"}\n\n` +
      `Rebuild the Windows package with vendor/git-portable, or disable sandbox explicitly.`
    );
  }
  throw new Error(
    `[win32-exec] No usable bash-compatible shell found.\n` +
    `Tried (probe failed):\n${allLabels.map(s => `  - ${s}`).join("\n")}\n\n` +
    `Suggestions:\n` +
    `  1. Install Git for Windows: https://git-scm.com/download/win\n` +
    `  2. Make sure bash.exe has execute permission\n` +
    `  3. If using antivirus software, check if it blocks bash.exe`
  );
}
