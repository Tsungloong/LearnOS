/** runtime-env responsibilities extracted from ../win32-exec.ts. */
/** runtime-env responsibilities extracted from ../win32-exec.ts. */
import { existsSync, mkdirSync } from "fs";
import path from "path";
import { spawnSync } from "child_process";
import { isWin32PathLike, normalizeBackslashEscapedDoubleQuotes, quoteCmdArg, resolveWin32PowerShellExecutable, splitShellLikeArgs as splitShellLikeArgsBase } from "../../shell/shell-utils.ts";
import { sandboxIsEnabled } from "./diagnostics.ts";
import { NODE_COMMANDS, POWERSHELL_COMMANDS, PYTHON_COMMANDS, WIN32_SANDBOX_ENV_DIR, basenameRuntimePath, dirnameRuntimePath, findAndCacheShell, isInsideRuntimeRoot, joinRuntimePath, resolveRuntimePath, runtimePathsEqual } from "./shell-discovery.ts";
// ── Spawn 错误判断 ──

export const SPAWN_ERROR_CODES = new Set(["ENOENT", "EACCES", "EPERM", "UNKNOWN"]);

/**
 * 判断是否为 shell 启动失败的 spawn 级错误
 * 区分于：命令级错误（shell 启动了但命令返回非零）、abort/timeout、cwd 不存在等
 *
 * Node.js spawn 在 shell 可执行文件不存在时：err.code="ENOENT", err.path=shellPath
 * 在 cwd 不存在时也抛 ENOENT，但 err.path 不等于 shell 路径
 * 只有确认是 shell 本身的问题才触发降级重试
 */
export function isShellSpawnError(err, shellPath) {
  if (!err || typeof err.code !== "string") return false;
  if (!SPAWN_ERROR_CODES.has(err.code)) return false;
  // ENOENT 特殊处理：只有 err.path 指向 shell 可执行文件时才算 shell 问题
  // cwd 不存在也会 ENOENT，但 err.path 会是 undefined 或其他值
  if (err.code === "ENOENT" && err.path && err.path !== shellPath) return false;
  return true;
}

/**
 * 包装错误信息，附带完整诊断
 */
export function enrichError(retryErr, primaryShell, originalErr) {
  const msg = [
    `[win32-exec] Cannot execute shell command.`,
    ``,
    `Primary shell: ${primaryShell.label}`,
    `  Error: ${originalErr.message} (${originalErr.code || "unknown"})`,
    ``,
    `Fallback also failed: ${retryErr.message}`,
    ``,
    `Suggestions:`,
    `  1. Reinstall Git for Windows: https://git-scm.com/download/win`,
    `  2. Make sure bash.exe has execute permission`,
    `  3. If using antivirus software, check if it blocks bash.exe`,
  ].join("\n");

  const enriched: any = new Error(msg);
  enriched.code = originalErr.code;
  return enriched;
}

// ── Shell 环境 ──

/**
 * 构建干净的 shell 执行环境
 * 移除 ELECTRON_RUN_AS_NODE（不应泄漏到用户命令子进程）
 */
export function cleanShellEnv(baseEnv) {
  const env = { ...baseEnv };
  delete env.ELECTRON_RUN_AS_NODE;
  return env;
}

export function withWin32Utf8Defaults(baseEnv) {
  const env = cleanShellEnv(baseEnv);
  if (env.PYTHONUTF8 == null) env.PYTHONUTF8 = "1";
  if (env.PYTHONIOENCODING == null) env.PYTHONIOENCODING = "utf-8";
  if (env.LANG == null) env.LANG = "C.UTF-8";
  if (env.LC_ALL == null) env.LC_ALL = "C.UTF-8";
  return env;
}

export function setEnvCaseInsensitive(env, key, value) {
  const target = key.toLowerCase();
  for (const existing of Object.keys(env)) {
    if (existing !== key && existing.toLowerCase() === target) {
      delete env[existing];
    }
  }
  env[key] = value;
}

export function withWin32SandboxRuntimeEnv(baseEnv, sandbox) {
  const env = withWin32Utf8Defaults(baseEnv);
  if (!sandboxIsEnabled(sandbox) || !sandbox?.hanakoHome) return env;

  const root = joinRuntimePath(sandbox.hanakoHome, ".ephemeral", WIN32_SANDBOX_ENV_DIR);
  const tempDir = joinRuntimePath(root, "Temp");
  const localAppDataDir = joinRuntimePath(root, "LocalAppData");
  const appDataDir = joinRuntimePath(root, "AppData", "Roaming");
  const npmCacheDir = joinRuntimePath(root, "npm-cache");
  const pipCacheDir = joinRuntimePath(root, "pip-cache");

  for (const dir of [tempDir, localAppDataDir, appDataDir, npmCacheDir, pipCacheDir]) {
    mkdirSync(dir, { recursive: true });
  }

  setEnvCaseInsensitive(env, "TEMP", tempDir);
  setEnvCaseInsensitive(env, "TMP", tempDir);
  setEnvCaseInsensitive(env, "LOCALAPPDATA", localAppDataDir);
  setEnvCaseInsensitive(env, "APPDATA", appDataDir);
  setEnvCaseInsensitive(env, "npm_config_cache", npmCacheDir);
  setEnvCaseInsensitive(env, "PIP_CACHE_DIR", pipCacheDir);
  return env;
}

export function getShellEnv() {
  const pathKey = Object.keys(process.env).find((k) => k.toLowerCase() === "path") ?? "PATH";
  return withWin32Utf8Defaults({ ...process.env, [pathKey]: process.env[pathKey] ?? "" });
}

export function getRuntimeEnvForCandidate(baseEnv, runtimeInfo) {
  const env = cleanShellEnv(baseEnv || {});
  const pathKey = Object.keys(env).find((k) => k.toLowerCase() === "path") ?? "PATH";
  const current = String(env[pathKey] ?? "");
  const executable = runtimeInfo?.shell || runtimeInfo?.git || runtimeInfo?.executable;
  const isWinPath = isWin32PathLike(executable || "");
  const delimiter = current.includes(";") || isWinPath ? ";" : path.delimiter;
  const dirs = [];
  if (executable) dirs.push(dirnameRuntimePath(executable));
  if (runtimeInfo?.bundledRoot) {
    dirs.push(...getBundledRuntimePathDirs(runtimeInfo.bundledRoot));
  }
  for (const dir of runtimeInfo?.extraPathDirs || []) dirs.push(dir);
  const existing = new Set(current.split(delimiter).filter(Boolean).map((entry) => entry.toLowerCase()));
  const prepend = [];
  for (const dir of dirs) {
    if (!dir) continue;
    const key = dir.toLowerCase();
    if (existing.has(key) || prepend.some((entry) => entry.toLowerCase() === key)) continue;
    prepend.push(dir);
  }
  env[pathKey] = [...prepend, ...current.split(delimiter).filter(Boolean)].join(delimiter);
  return env;
}

export function getBundledRuntimePathDirs(bundledRoot) {
  return [
    joinRuntimePath(bundledRoot, "bin"),
    joinRuntimePath(bundledRoot, "usr", "bin"),
    joinRuntimePath(bundledRoot, "mingw64", "bin"),
    joinRuntimePath(bundledRoot, "cmd"),
  ];
}

export function getShellEnvForCandidate(baseEnv, shellInfo) {
  return getRuntimeEnvForCandidate(baseEnv, shellInfo);
}

export function resolveWin32ShellRuntime(options = {}) {
  return findAndCacheShell(null, options);
}

export function getWin32ShellEnvForRuntime(baseEnv, shellInfo) {
  return getShellEnvForCandidate(baseEnv, shellInfo);
}

export function splitShellLikeArgs(command) {
  return splitShellLikeArgsBase(normalizeBackslashEscapedDoubleQuotes(command), {
    throwOnUnterminated: true,
    errorPrefix: "[win32-exec]",
  });
}

export function parseGitCommandArgs(command) {
  const args = splitShellLikeArgs(command);
  const commandName = basenameRuntimePath(args[0] || "").toLowerCase();
  if (commandName !== "git" && commandName !== "git.exe") {
    throw new Error(`[win32-exec] Internal error: git runner received non-git command: ${command}`);
  }
  return args.slice(1);
}

export function isPythonCommandName(name) {
  return PYTHON_COMMANDS.has(String(name || "").toLowerCase());
}

export function isNodeCommandName(name) {
  return NODE_COMMANDS.has(String(name || "").toLowerCase());
}

export function isPowerShellCommandName(name) {
  return POWERSHELL_COMMANDS.has(String(name || "").toLowerCase());
}

export function resolveExplicitExecutableToken(token, cwd) {
  const raw = String(token || "");
  if (!raw) return null;
  if (isWin32PathLike(raw)) return raw;
  if (/^\.{1,2}[\\/]/.test(raw) || raw.includes("\\") || raw.includes("/")) {
    return resolveRuntimePath(cwd, raw);
  }
  return null;
}

export function executableInfoFromPath(executable, label) {
  return { executable, label };
}

export function firstPathResult(commandName, env) {
  try {
    const result = spawnSync("where", [commandName], {
      encoding: "utf-8",
      timeout: 5000,
      windowsHide: true,
      env,
    });
    if (result.status === 0 && result.stdout) {
      return result.stdout
        .split(/\r?\n/)
        .map((line) => line.trim())
        .find(Boolean) || null;
    }
  } catch {}
  return null;
}

export function isUsableCurrentNodeRuntime(executable) {
  return !!executable && existsSync(executable);
}

export function findNodeRuntimeOnPath(commandName, args, env) {
  const candidates = [];
  if (env?.HANA_DEV_NODE_BIN) candidates.push(executableInfoFromPath(env.HANA_DEV_NODE_BIN, `HANA_DEV_NODE_BIN (${env.HANA_DEV_NODE_BIN})`));

  try {
    const result = spawnSync("where", [commandName], {
      encoding: "utf-8",
      timeout: 5000,
      windowsHide: true,
      env,
    });
    if (result.status === 0 && result.stdout) {
      for (const line of result.stdout.trim().split(/\r?\n/)) {
        const candidate = line.trim();
        if (!candidate || !existsSync(candidate)) continue;
        if (!isNodeCommandName(basenameRuntimePath(candidate).toLowerCase())) continue;
        candidates.push(executableInfoFromPath(candidate, `PATH Node (${candidate})`));
      }
    }
  } catch {}

  if (isUsableCurrentNodeRuntime(process.execPath)) {
    candidates.push(executableInfoFromPath(process.execPath, `Current Node runtime (${process.execPath})`));
  }

  for (const candidate of candidates) {
    const executable = candidate.executable;
    if (!executable || !existsSync(executable)) continue;
    return { ...candidate, args };
  }
  return null;
}

export function findNodeRuntime({ command, cwd, env = process.env }: { command?: any; cwd?: any; env?: any } = {}) {
  const args = splitShellLikeArgs(command);
  const token = args[0] || "";
  const commandName = basenameRuntimePath(token).toLowerCase();
  if (!isNodeCommandName(commandName)) {
    throw new Error(`[win32-exec] Internal error: node runner received non-node command: ${command}`);
  }

  const explicit = resolveExplicitExecutableToken(token, cwd);
  if (explicit) {
    if (!existsSync(explicit)) {
      throw new Error(`[win32-exec] Node executable not found: ${explicit}`);
    }
    if (!isInsideRuntimeRoot(explicit, cwd)) {
      const pathRuntime = findNodeRuntimeOnPath(commandName, args.slice(1), env);
      if (!pathRuntime || !runtimePathsEqual(pathRuntime.executable, explicit)) {
        throw new Error(
          `[win32-exec] Explicit Node executable is outside the workspace and not available on PATH: ${explicit}`
        );
      }
      return pathRuntime;
    }
    return { executable: explicit, args: args.slice(1), label: `Node (${explicit})` };
  }

  const pathRuntime = findNodeRuntimeOnPath(commandName, args.slice(1), env);
  if (pathRuntime) return pathRuntime;

  throw new Error(
    `[win32-exec] No usable Node runtime found for "${commandName}". ` +
    `Install Node.js, add it to PATH, or use an explicit node.exe path.`
  );
}

export function findPythonRuntimeOnPath(commandName, args, env) {
  try {
    const result = spawnSync("where", [commandName], {
      encoding: "utf-8",
      timeout: 5000,
      windowsHide: true,
      env,
    });
    if (result.status === 0 && result.stdout) {
      for (const line of result.stdout.trim().split(/\r?\n/)) {
        const candidate = line.trim();
        if (!candidate || !existsSync(candidate)) continue;
        if (!isPythonCommandName(basenameRuntimePath(candidate).toLowerCase())) continue;
        return { executable: candidate, args, label: `PATH Python (${candidate})` };
      }
    }
  } catch {}
  return null;
}

export function findPythonRuntime({ command, cwd, env = process.env }: { command?: any; cwd?: any; env?: any } = {}) {
  const args = splitShellLikeArgs(command);
  const token = args[0] || "";
  const commandName = basenameRuntimePath(token).toLowerCase();
  if (!isPythonCommandName(commandName)) {
    throw new Error(`[win32-exec] Internal error: python runner received non-python command: ${command}`);
  }

  const explicit = resolveExplicitExecutableToken(token, cwd);
  if (explicit) {
    if (!existsSync(explicit)) {
      throw new Error(`[win32-exec] Python executable not found: ${explicit}`);
    }
    if (!isInsideRuntimeRoot(explicit, cwd)) {
      const pathRuntime = findPythonRuntimeOnPath(commandName, args.slice(1), env);
      if (!pathRuntime || !runtimePathsEqual(pathRuntime.executable, explicit)) {
        throw new Error(
          `[win32-exec] Explicit Python executable is outside the workspace and not available on PATH: ${explicit}`
        );
      }
      return pathRuntime;
    }
    return { executable: explicit, args: args.slice(1), label: `Python (${explicit})` };
  }

  const pathRuntime = findPythonRuntimeOnPath(commandName, args.slice(1), env);
  if (pathRuntime) return pathRuntime;

  throw new Error(
    `[win32-exec] No usable Python runtime found for "${commandName}". ` +
    `Install Python, add it to PATH, or use an explicit python.exe path.`
  );
}

export function powerShellBaseArgs() {
  return ["-NoLogo", "-NoProfile", "-ExecutionPolicy", "Bypass"];
}

export function resolvePowerShellExecutable(token, env = process.env) {
  return resolveWin32PowerShellExecutable(token, env, {
    resolveOnPath: (commandName) => firstPathResult(commandName, env),
  });
}

export function parsePowerShellCommand(command, env) {
  const args = splitShellLikeArgs(command);
  const token = args[0] || "";
  const commandName = basenameRuntimePath(token).toLowerCase();
  if (!isPowerShellCommandName(commandName)) {
    throw new Error(`[win32-exec] Internal error: PowerShell runner received non-PowerShell command: ${command}`);
  }
  return {
    executable: resolvePowerShellExecutable(token, env),
    args: [...powerShellBaseArgs(), ...args.slice(1)],
  };
}

export function parsePowerShellFileCommand(command, env) {
  const args = splitShellLikeArgs(command);
  const script = args[0] || "";
  if (!/\.ps1$/i.test(basenameRuntimePath(script))) {
    throw new Error(`[win32-exec] Internal error: PowerShell file runner received non-.ps1 command: ${command}`);
  }
  return {
    executable: resolvePowerShellExecutable("powershell.exe", env),
    args: [...powerShellBaseArgs(), "-File", script, ...args.slice(1)],
  };
}

export function parseDefaultPowerShellCommand(command, env) {
  return {
    executable: resolvePowerShellExecutable("powershell.exe", env),
    args: [...powerShellBaseArgs(), "-Command", normalizeBackslashEscapedDoubleQuotes(command)],
  };
}

export function cmdScriptCommand(command) {
  const args = splitShellLikeArgs(command);
  const script = args[0] || "";
  if (!/\.(?:bat|cmd)$/i.test(basenameRuntimePath(script))) {
    throw new Error(`[win32-exec] Internal error: CMD script runner received non-.bat/.cmd command: ${command}`);
  }
  return [
    quoteCmdArg(script),
    ...args.slice(1).map((arg) => quoteCmdArg(arg)),
  ].join(" ");
}

export function cmdArgsForCommand(command) {
  return ["/d", "/s", "/c", `chcp 65001 >NUL & ${command}`];
}
