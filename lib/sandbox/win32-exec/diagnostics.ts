/** diagnostics responsibilities extracted from ../win32-exec.ts. */
import { STATUS_DLL_INIT_FAILED_SIGNED, STATUS_DLL_INIT_FAILED_UNSIGNED, WIN32_DIAGNOSTIC_OUTPUT_PREVIEW_LIMIT, WIN32_SANDBOX_HELPER_LAUNCH_FAILURE_RE } from "./shell-discovery.ts";
export function sandboxIsEnabled(sandbox) {
  return !!sandbox;
}

export function isStatusDllInitFailedExitCode(exitCode) {
  return exitCode === STATUS_DLL_INIT_FAILED_UNSIGNED
    || exitCode === STATUS_DLL_INIT_FAILED_SIGNED;
}

export function formatWin32ExitCodeHex(exitCode) {
  if (typeof exitCode !== "number") return "unknown";
  return `0x${(exitCode >>> 0).toString(16).toUpperCase().padStart(8, "0")}`;
}

export function escapeRegExp(value) {
  return String(value).replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
}

export function envValue(env, key) {
  if (!env) return "";
  const found = Object.keys(env).find((candidate) => candidate.toLowerCase() === key.toLowerCase());
  return found ? String(env[found] || "") : "";
}

export function redactWin32DiagnosticText(value: any, { sandbox, env }: { sandbox?: any; env?: any } = {}) {
  let text = String(value || "");
  const replacements = [
    [sandbox?.hanakoHome, "<HANA_HOME>"],
    [envValue(env, "HANA_HOME"), "<HANA_HOME>"],
    [envValue(env, "USERPROFILE"), "<USERPROFILE>"],
    [envValue(env, "HOME"), "<HOME>"],
    [process.env.USERPROFILE, "<USERPROFILE>"],
    [process.env.HOME, "<HOME>"],
  ];
  for (const [raw, marker] of replacements) {
    const pathText = typeof raw === "string" ? raw.trim() : "";
    if (!pathText) continue;
    text = text.replace(new RegExp(escapeRegExp(pathText), "gi"), marker);
  }
  text = text.replace(/\b(Bearer)\s+[A-Za-z0-9._~+/=-]+/gi, "$1 <redacted>");
  text = text.replace(/\b(api[_-]?key|authorization|password|secret|token)(\s*[:=]\s*)(["']?)[^\s"'&]+/gi, "$1$2$3<redacted>");
  return text;
}

export function redactWin32DiagnosticPath(value, sandbox, env) {
  return redactWin32DiagnosticText(value, { sandbox, env });
}

export function truncateDiagnosticValue(value, max = 120) {
  const text = String(value || "");
  return text.length > max ? `${text.slice(0, max - 3)}...` : text;
}

export function safeArgPreview(args, context) {
  return (args || []).slice(0, 8).map((arg) => truncateDiagnosticValue(
    redactWin32DiagnosticText(arg, context),
    100
  ));
}

export function splitWin32PathEnv(env) {
  const raw = envValue(env, "PATH") || envValue(env, "Path");
  return String(raw || "").split(";").filter(Boolean);
}

export function pathIndex(entries, pattern) {
  return entries.findIndex((entry) => pattern.test(entry));
}

export function collectWin32EnvironmentDiagnostics(env, context) {
  const pathEntries = splitWin32PathEnv(env);
  const firstEntries = pathEntries.slice(0, 6)
    .map((entry) => redactWin32DiagnosticPath(entry, context.sandbox, env));
  const system32Index = pathIndex(pathEntries, /\\windows\\system32(?:\\|$)/i);
  const portableGitIndex = pathIndex(pathEntries, /\\(?:resources\\git|git)\\(?:bin|usr\\bin|mingw64\\bin|cmd)(?:\\|$)/i);
  return [
    `ComSpec: ${redactWin32DiagnosticPath(envValue(env, "ComSpec") || envValue(env, "COMSPEC") || "(unset)", context.sandbox, env)}`,
    `SystemRoot: ${redactWin32DiagnosticPath(envValue(env, "SystemRoot") || "(unset)", context.sandbox, env)}`,
    `PATHEXT: ${envValue(env, "PATHEXT") || "(unset)"}`,
    `PATH entries: ${pathEntries.length}; first 6: ${JSON.stringify(firstEntries)}`,
    `PATH System32 index: ${system32Index}`,
    `PATH PortableGit index: ${portableGitIndex}`,
    `TEMP: ${redactWin32DiagnosticPath(envValue(env, "TEMP") || "(unset)", context.sandbox, env)}`,
    `TMP: ${redactWin32DiagnosticPath(envValue(env, "TMP") || "(unset)", context.sandbox, env)}`,
    `LOCALAPPDATA: ${redactWin32DiagnosticPath(envValue(env, "LOCALAPPDATA") || "(unset)", context.sandbox, env)}`,
    `APPDATA: ${redactWin32DiagnosticPath(envValue(env, "APPDATA") || "(unset)", context.sandbox, env)}`,
    `HANA_ROOT: ${redactWin32DiagnosticPath(envValue(env, "HANA_ROOT") || "(unset)", context.sandbox, env)}`,
    `HANA_SERVER_ENTRY: ${redactWin32DiagnosticPath(envValue(env, "HANA_SERVER_ENTRY") || "(unset)", context.sandbox, env)}`,
    `process.execPath: ${redactWin32DiagnosticPath(process.execPath || "(unknown)", context.sandbox, env)}`,
    `Node: ${process.versions.node || "unknown"} ABI ${process.versions.modules || "unknown"}`,
  ];
}

export function emitWin32RuntimeFailureDiagnostic(onData, {
  route,
  mode,
  executable,
  args,
  runtimeInfo,
  helperPath,
  sandbox,
  cwd,
  env,
  exitCode,
  outputBytes,
  durationMs,
}) {
  if (typeof onData !== "function") return;
  const runner = route?.runner || "unknown";
  const runnerReason = route?.reason || "unknown";
  const resolvedExecutable = executable || runtimeInfo?.shell || runtimeInfo?.git || runtimeInfo?.executable || "(unknown)";
  const context = { sandbox, env };
  const lines = [
    "",
    `[win32-exec] ${runner} runner failed before command output (STATUS_DLL_INIT_FAILED / 0xC0000142).`,
    `Exit code: ${exitCode} (${formatWin32ExitCodeHex(exitCode)})`,
    `Route: runner=${runner} reason=${runnerReason} mode=${mode || "unknown"} sandbox=${sandboxIsEnabled(sandbox)}`,
    `Executable: ${redactWin32DiagnosticPath(resolvedExecutable, sandbox, env)}`,
    `Args count: ${(args || []).length}; preview: ${JSON.stringify(safeArgPreview(args, context))}`,
    `CWD: ${redactWin32DiagnosticPath(cwd || "(unset)", sandbox, env)}`,
    helperPath ? `Helper: ${redactWin32DiagnosticPath(helperPath, sandbox, env)}` : "Helper: (none)",
    runtimeInfo?.label ? `Runtime label: ${redactWin32DiagnosticText(runtimeInfo.label, context)}` : null,
    runtimeInfo?.bundledRoot ? `Runtime root: ${redactWin32DiagnosticPath(runtimeInfo.bundledRoot, sandbox, env)}` : null,
    sandbox?.hanakoHome ? "HANA_HOME: <HANA_HOME>" : null,
    `Output bytes before failure: ${outputBytes ?? 0}`,
    `Duration ms: ${durationMs ?? "unknown"}`,
    ...collectWin32EnvironmentDiagnostics(env, context),
    "Default PowerShell/cmd/terminal execution is not changed by this diagnostic path.",
    "No fallback was attempted for this STATUS_DLL_INIT_FAILED result.",
    "Likely causes: Windows child process DLL initialization failed, the restricted-token helper environment is incomplete, or a runtime cache/AV block is preventing startup.",
    "Next step: attach this diagnostic with the command log; for cached POSIX runtimes also clear HANA_HOME/.ephemeral/win32-sandbox-runtime and retry.",
    "",
  ].filter(Boolean);
  onData(Buffer.from(`${lines.join("\n")}\n`, "utf-8"));
}

export function emitWin32SandboxHelperLaunchFailureDiagnostic(onData, {
  route,
  mode,
  executable,
  args,
  runtimeInfo,
  helperPath,
  sandbox,
  cwd,
  env,
  exitCode,
  outputBytes,
  durationMs,
}) {
  if (typeof onData !== "function") return;
  const runner = route?.runner || "unknown";
  const runnerReason = route?.reason || "unknown";
  const resolvedExecutable = executable || runtimeInfo?.shell || runtimeInfo?.git || runtimeInfo?.executable || "(unknown)";
  const context = { sandbox, env };
  const lines = [
    "",
    "[win32-exec] sandbox helper launch failed before command execution.",
    "Native helper reported CreateProcessAsUserW failure.",
    `Exit code: ${exitCode ?? "unknown"}`,
    `Route: runner=${runner} reason=${runnerReason} mode=${mode || "unknown"} sandbox=${sandboxIsEnabled(sandbox)}`,
    `Executable: ${redactWin32DiagnosticPath(resolvedExecutable, sandbox, env)}`,
    `Args count: ${(args || []).length}; preview: ${JSON.stringify(safeArgPreview(args, context))}`,
    `CWD: ${redactWin32DiagnosticPath(cwd || "(unset)", sandbox, env)}`,
    helperPath ? `Helper: ${redactWin32DiagnosticPath(helperPath, sandbox, env)}` : "Helper: (none)",
    runtimeInfo?.label ? `Runtime label: ${redactWin32DiagnosticText(runtimeInfo.label, context)}` : null,
    runtimeInfo?.bundledRoot ? `Runtime root: ${redactWin32DiagnosticPath(runtimeInfo.bundledRoot, sandbox, env)}` : null,
    sandbox?.hanakoHome ? "HANA_HOME: <HANA_HOME>" : null,
    `Output bytes before failure: ${outputBytes ?? 0}`,
    `Duration ms: ${durationMs ?? "unknown"}`,
    ...collectWin32EnvironmentDiagnostics(env, context),
    "No fallback was attempted for this CreateProcessAsUserW result.",
    "Use the native launch-failure lines above to compare executable, cwd, commandLine, desktop, token probes, and named-object namespace probes.",
    "",
  ].filter(Boolean);
  onData(Buffer.from(`${lines.join("\n")}\n`, "utf-8"));
}

export async function runWithWin32Diagnostics({
  route,
  mode,
  executable,
  args,
  runtimeInfo = undefined,
  helperPath = undefined,
  sandbox,
  cwd,
  env,
  onData,
  run,
}: Record<string, any>) {
  const startedAt = Date.now();
  let outputBytes = 0;
  let outputPreview = "";
  const diagnosticOnData = (data) => {
    if (data != null) {
      outputBytes += Buffer.isBuffer(data) ? data.length : Buffer.byteLength(String(data));
      const text = Buffer.isBuffer(data) ? data.toString("utf-8") : String(data);
      outputPreview = `${outputPreview}${text}`;
      if (outputPreview.length > WIN32_DIAGNOSTIC_OUTPUT_PREVIEW_LIMIT) {
        outputPreview = outputPreview.slice(-WIN32_DIAGNOSTIC_OUTPUT_PREVIEW_LIMIT);
      }
    }
    onData?.(data);
  };
  const result = await run(diagnosticOnData);
  if (isStatusDllInitFailedExitCode(result?.exitCode)) {
    emitWin32RuntimeFailureDiagnostic(onData, {
      route,
      mode,
      executable,
      args,
      runtimeInfo,
      helperPath,
      sandbox,
      cwd,
      env,
      exitCode: result.exitCode,
      outputBytes,
      durationMs: Date.now() - startedAt,
    });
  } else if (
    mode === "sandbox-helper" &&
    result?.exitCode !== 0 &&
    WIN32_SANDBOX_HELPER_LAUNCH_FAILURE_RE.test(outputPreview)
  ) {
    emitWin32SandboxHelperLaunchFailureDiagnostic(onData, {
      route,
      mode,
      executable,
      args,
      runtimeInfo,
      helperPath,
      sandbox,
      cwd,
      env,
      exitCode: result?.exitCode,
      outputBytes,
      durationMs: Date.now() - startedAt,
    });
  }
  return result;
}
