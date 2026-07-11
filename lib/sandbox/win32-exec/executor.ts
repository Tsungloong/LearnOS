/** executor responsibilities extracted from ../win32-exec.ts. */
import { spawnAndStream } from ".././exec-helper.ts";
import { classifyWin32Command } from ".././win32-command-router.ts";
import { assertSafeWin32BashCommand } from ".././win32-bash-guard.ts";
import { resolveWin32SandboxHelper } from ".././win32-sandbox-helper.ts";
import { resolveWin32CmdExecutable } from "../../shell/shell-utils.ts";
import { cmdArgsForCommand, cmdScriptCommand, enrichError, findNodeRuntime, findPythonRuntime, getRuntimeEnvForCandidate, getShellEnv, getShellEnvForCandidate, isShellSpawnError, parseDefaultPowerShellCommand, parseGitCommandArgs, parsePowerShellCommand, parsePowerShellFileCommand, withWin32SandboxRuntimeEnv } from "./runtime-env.ts";
import { runWithWin32Diagnostics, sandboxIsEnabled } from "./diagnostics.ts";
import { prepareRuntimeForSandbox, spawnViaSandboxHelper } from "./sandbox-helper.ts";
import { clearCachedShell, findAndCacheShell, findGitRuntime, getBundledShellCandidates, log } from "./shell-discovery.ts";
// ── 导出 ──

/**
 * 创建 Windows 平台的 bash exec 函数
 *
 * spawn 失败时自动降级到下一个可用 shell（清缓存 + 重试）。
 * 只对 spawn 级错误（ENOENT/EACCES/EPERM）降级，abort/timeout/命令错误原样抛出。
 *
 * @returns {(command: string, cwd: string, opts: object) => Promise<{exitCode: number|null}>}
 */
export function createWin32Exec({ sandbox = null } = {}) {
  return async (command, cwd, { onData, signal, timeout, env }) => {
    const shellEnv = withWin32SandboxRuntimeEnv(env ?? getShellEnv(), sandbox);
    const route = classifyWin32Command(command);

    if (route.runner === "cmd") {
      if (sandboxIsEnabled(sandbox)) {
        const executable = resolveWin32CmdExecutable(shellEnv);
        const args = cmdArgsForCommand(command);
        const helperPath = sandbox.helperPath || resolveWin32SandboxHelper({ env: shellEnv });
        return runWithWin32Diagnostics({
          route,
          mode: "sandbox-helper",
          executable,
          args,
          cwd,
          env: shellEnv,
          onData,
          helperPath,
          sandbox,
          run: (diagnosticOnData) => spawnViaSandboxHelper({
            sandbox,
            executable,
            args,
            cwd,
            env: shellEnv,
            onData: diagnosticOnData,
            signal,
            timeout,
          }),
        });
      }
      const executable = resolveWin32CmdExecutable(shellEnv);
      const args = cmdArgsForCommand(command);
      return runWithWin32Diagnostics({
        route,
        mode: "direct-cmd",
        executable,
        args,
        cwd,
        env: shellEnv,
        onData,
        sandbox,
        run: (diagnosticOnData) => spawnAndStream(executable, args, {
          cwd,
          env: shellEnv,
          onData: diagnosticOnData,
          signal,
          timeout,
        }),
      });
    }

    if (route.runner === "cmd-script") {
      const nativeCommand = `call ${cmdScriptCommand(command)}`;
      if (sandboxIsEnabled(sandbox)) {
        const executable = resolveWin32CmdExecutable(shellEnv);
        const args = cmdArgsForCommand(nativeCommand);
        const helperPath = sandbox.helperPath || resolveWin32SandboxHelper({ env: shellEnv });
        return runWithWin32Diagnostics({
          route,
          mode: "sandbox-helper",
          executable,
          args,
          cwd,
          env: shellEnv,
          onData,
          helperPath,
          sandbox,
          run: (diagnosticOnData) => spawnViaSandboxHelper({
            sandbox,
            executable,
            args,
            cwd,
            env: shellEnv,
            onData: diagnosticOnData,
            signal,
            timeout,
          }),
        });
      }
      const executable = resolveWin32CmdExecutable(shellEnv);
      const args = cmdArgsForCommand(nativeCommand);
      return runWithWin32Diagnostics({
        route,
        mode: "direct-cmd",
        executable,
        args,
        cwd,
        env: shellEnv,
        onData,
        sandbox,
        run: (diagnosticOnData) => spawnAndStream(executable, args, {
          cwd,
          env: shellEnv,
          onData: diagnosticOnData,
          signal,
          timeout,
        }),
      });
    }

    if (route.runner === "powershell" || route.runner === "powershell-file" || route.runner === "powershell-command") {
      const powerShellInfo = route.runner === "powershell"
        ? parsePowerShellCommand(command, shellEnv)
        : route.runner === "powershell-file"
          ? parsePowerShellFileCommand(command, shellEnv)
          : parseDefaultPowerShellCommand(command, shellEnv);

      if (sandboxIsEnabled(sandbox)) {
        const helperPath = sandbox.helperPath || resolveWin32SandboxHelper({ env: shellEnv });
        return runWithWin32Diagnostics({
          route,
          mode: "sandbox-helper",
          executable: powerShellInfo.executable,
          args: powerShellInfo.args,
          cwd,
          env: shellEnv,
          onData,
          helperPath,
          sandbox,
          run: (diagnosticOnData) => spawnViaSandboxHelper({
            sandbox,
            executable: powerShellInfo.executable,
            args: powerShellInfo.args,
            cwd,
            env: shellEnv,
            onData: diagnosticOnData,
            signal,
            timeout,
          }),
        });
      }

      return runWithWin32Diagnostics({
        route,
        mode: "direct-spawn",
        executable: powerShellInfo.executable,
        args: powerShellInfo.args,
        cwd,
        env: shellEnv,
        onData,
        sandbox,
        run: (diagnosticOnData) => spawnAndStream(powerShellInfo.executable, powerShellInfo.args, {
          cwd,
          env: shellEnv,
          onData: diagnosticOnData,
          signal,
          timeout,
        }),
      });
    }

    if (route.runner === "git") {
      const gitInfo = prepareRuntimeForSandbox(findGitRuntime({
        env: shellEnv,
        bundledOnly: sandboxIsEnabled(sandbox),
      }), sandbox, "git");
      const gitArgs = parseGitCommandArgs(command);
      const gitEnv = getRuntimeEnvForCandidate(shellEnv, gitInfo);

      if (sandboxIsEnabled(sandbox)) {
        const helperPath = sandbox.helperPath || resolveWin32SandboxHelper({ env: gitEnv });
        return runWithWin32Diagnostics({
          route,
          mode: "sandbox-helper",
          executable: gitInfo.git,
          args: gitArgs,
          runtimeInfo: gitInfo,
          cwd,
          env: gitEnv,
          onData,
          helperPath,
          sandbox,
          run: (diagnosticOnData) => spawnViaSandboxHelper({
            sandbox,
            executable: gitInfo.git,
            args: gitArgs,
            cwd,
            env: gitEnv,
            onData: diagnosticOnData,
            signal,
            timeout,
          }),
        });
      }

      return runWithWin32Diagnostics({
        route,
        mode: "direct-spawn",
        executable: gitInfo.git,
        args: gitArgs,
        runtimeInfo: gitInfo,
        cwd,
        env: gitEnv,
        onData,
        sandbox,
        run: (diagnosticOnData) => spawnAndStream(gitInfo.git, gitArgs, {
          cwd,
          env: gitEnv,
          onData: diagnosticOnData,
          signal,
          timeout,
        }),
      });
    }

    if (route.runner === "python") {
      const pythonInfo = findPythonRuntime({ command, cwd, env: shellEnv });
      const pythonEnv = getRuntimeEnvForCandidate(shellEnv, pythonInfo);

      if (sandboxIsEnabled(sandbox)) {
        const helperPath = sandbox.helperPath || resolveWin32SandboxHelper({ env: pythonEnv });
        return runWithWin32Diagnostics({
          route,
          mode: "sandbox-helper",
          executable: pythonInfo.executable,
          args: pythonInfo.args,
          runtimeInfo: pythonInfo,
          cwd,
          env: pythonEnv,
          onData,
          helperPath,
          sandbox,
          run: (diagnosticOnData) => spawnViaSandboxHelper({
            sandbox,
            executable: pythonInfo.executable,
            args: pythonInfo.args,
            cwd,
            env: pythonEnv,
            onData: diagnosticOnData,
            signal,
            timeout,
          }),
        });
      }

      return runWithWin32Diagnostics({
        route,
        mode: "direct-spawn",
        executable: pythonInfo.executable,
        args: pythonInfo.args,
        runtimeInfo: pythonInfo,
        cwd,
        env: pythonEnv,
        onData,
        sandbox,
        run: (diagnosticOnData) => spawnAndStream(pythonInfo.executable, pythonInfo.args, {
          cwd,
          env: pythonEnv,
          onData: diagnosticOnData,
          signal,
          timeout,
        }),
      });
    }

    if (route.runner === "node") {
      const nodeInfo = prepareRuntimeForSandbox(
        findNodeRuntime({ command, cwd, env: shellEnv }),
        sandbox,
        "node"
      );
      const nodeEnv = getRuntimeEnvForCandidate(shellEnv, nodeInfo);

      if (sandboxIsEnabled(sandbox)) {
        const helperPath = sandbox.helperPath || resolveWin32SandboxHelper({ env: nodeEnv });
        return runWithWin32Diagnostics({
          route,
          mode: "sandbox-helper",
          executable: nodeInfo.executable,
          args: nodeInfo.args,
          runtimeInfo: nodeInfo,
          cwd,
          env: nodeEnv,
          onData,
          helperPath,
          sandbox,
          run: (diagnosticOnData) => spawnViaSandboxHelper({
            sandbox,
            executable: nodeInfo.executable,
            args: nodeInfo.args,
            cwd,
            env: nodeEnv,
            onData: diagnosticOnData,
            signal,
            timeout,
          }),
        });
      }

      return runWithWin32Diagnostics({
        route,
        mode: "direct-spawn",
        executable: nodeInfo.executable,
        args: nodeInfo.args,
        runtimeInfo: nodeInfo,
        cwd,
        env: nodeEnv,
        onData,
        sandbox,
        run: (diagnosticOnData) => spawnAndStream(nodeInfo.executable, nodeInfo.args, {
          cwd,
          env: nodeEnv,
          onData: diagnosticOnData,
          signal,
          timeout,
        }),
      });
    }

    assertSafeWin32BashCommand(command);

    const shellInfo = prepareRuntimeForSandbox(findAndCacheShell(null, {
      preferBundled: true,
      bundledOnly: sandboxIsEnabled(sandbox),
      env: shellEnv,
    }), sandbox, "bash");
    const execEnv = getShellEnvForCandidate(shellEnv, shellInfo);

    if (sandboxIsEnabled(sandbox)) {
      const args = [...shellInfo.args, command];
      const helperPath = sandbox.helperPath || resolveWin32SandboxHelper({ env: execEnv });
      return runWithWin32Diagnostics({
        route,
        mode: "sandbox-helper",
        executable: shellInfo.shell,
        args,
        runtimeInfo: shellInfo,
        cwd,
        env: execEnv,
        onData,
        helperPath,
        sandbox,
        run: (diagnosticOnData) => spawnViaSandboxHelper({
          sandbox,
          executable: shellInfo.shell,
          args,
          cwd,
          env: execEnv,
          onData: diagnosticOnData,
          signal,
          timeout,
        }),
      });
    }

    try {
      const args = [...shellInfo.args, command];
      return await runWithWin32Diagnostics({
        route,
        mode: "direct-spawn",
        executable: shellInfo.shell,
        args,
        runtimeInfo: shellInfo,
        cwd,
        env: execEnv,
        onData,
        sandbox,
        run: (diagnosticOnData) => spawnAndStream(shellInfo.shell, args, {
          cwd, env: execEnv, onData: diagnosticOnData, signal, timeout,
        }),
      });
    } catch (err) {
      // 只对 shell 启动失败降级（ENOENT 指向 shell 二进制、EACCES、EPERM）
      // abort / timeout / 命令本身报错 / cwd 不存在 → 原样抛出
      if (!isShellSpawnError(err, shellInfo.shell)) throw err;

      log.warn(`Shell exec failed (${shellInfo.label}): ${err.code} ${err.message}, trying fallback…`);
      clearCachedShell();
      let fallback = null;

      try {
        fallback = findAndCacheShell(shellInfo.shell);
        const fallbackEnv = getShellEnvForCandidate(shellEnv, fallback);
        log.warn(`降级到: ${fallback.label}`);
        const fallbackArgs = [...fallback.args, command];
        return await runWithWin32Diagnostics({
          route,
          mode: "direct-spawn-fallback",
          executable: fallback.shell,
          args: fallbackArgs,
          runtimeInfo: fallback,
          cwd,
          env: fallbackEnv,
          onData,
          sandbox,
          run: (diagnosticOnData) => spawnAndStream(fallback.shell, fallbackArgs, {
            cwd, env: fallbackEnv, onData: diagnosticOnData, signal, timeout,
          }),
        });
      } catch (retryErr) {
        // 降级也失败：抛出富化的错误信息
        if (fallback && isShellSpawnError(retryErr, fallback.shell)) {
          throw enrichError(retryErr, shellInfo, err);
        }
        throw retryErr;
      }
    }
  };
}

export const __testing = {
  getBundledShellCandidates,
  getShellEnvForCandidate,
};
