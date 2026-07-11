/** sandbox-helper responsibilities extracted from ../win32-exec.ts. */
import { spawnAndStream } from ".././exec-helper.ts";
import { buildWin32SandboxGrants } from ".././win32-policy.ts";
import { buildWin32SandboxHelperArgs, resolveWin32SandboxHelper } from ".././win32-sandbox-helper.ts";
import { prepareSandboxRuntime } from ".././win32-runtime-cache.ts";
import { sandboxIsEnabled } from "./diagnostics.ts";
export function prepareRuntimeForSandbox(runtimeInfo, sandbox, kind) {
  if (!sandboxIsEnabled(sandbox) || !sandbox?.hanakoHome) return runtimeInfo;
  return prepareSandboxRuntime(runtimeInfo, {
    hanakoHome: sandbox.hanakoHome,
    kind,
  });
}

export function grantsForSandbox(sandbox, cwd) {
  if (!sandbox) return { readPaths: [], optionalReadPaths: [], writePaths: [], optionalWritePaths: [], denyReadPaths: [], denyWritePaths: [] };
  if (sandbox.grants) {
    return {
      readPaths: sandbox.grants.readPaths || [],
      optionalReadPaths: sandbox.grants.optionalReadPaths || [],
      writePaths: sandbox.grants.writePaths || [],
      optionalWritePaths: sandbox.grants.optionalWritePaths || [],
      denyReadPaths: sandbox.grants.denyReadPaths || [],
      denyWritePaths: sandbox.grants.denyWritePaths || [],
    };
  }
  return buildWin32SandboxGrants({
    policy: sandbox.policy,
    cwd,
  });
}

export function assertSandboxNetworkSupported(sandbox) {
  const mode = typeof sandbox.getSandboxNetworkMode === "function"
    ? sandbox.getSandboxNetworkMode()
    : null;
  const enabled = typeof sandbox.getSandboxNetworkEnabled === "function"
    ? sandbox.getSandboxNetworkEnabled()
    : true;

  if (mode === "none" || mode === false || !enabled) {
    throw new Error(
      "[win32-sandbox] Windows restricted-token sandbox does not support network-off mode. " +
      "Re-enable sandbox networking or disable the command sandbox explicitly."
    );
  }
}

export function cleanupRootsForSandboxGrants(grants) {
  return [
    ...(grants?.writePaths || []),
    ...(grants?.optionalWritePaths || []),
  ];
}

export async function spawnViaSandboxHelper({ sandbox, executable, args, cwd, env, onData, signal, timeout }) {
  const helper = sandbox.helperPath || resolveWin32SandboxHelper({ env });
  if (!helper) {
    throw new Error(
      "[win32-sandbox] Windows restricted-token helper is unavailable. " +
      "Run scripts/build-windows-sandbox-helper.mjs during packaging, or disable sandbox explicitly."
    );
  }
  assertSandboxNetworkSupported(sandbox);
  const grants = grantsForSandbox(sandbox, cwd);
  const helperArgs = buildWin32SandboxHelperArgs({
    cwd,
    grants,
    executable,
    args,
  } as any);
  const cleanupQueue = sandbox.legacyCleanupQueue;
  const cleanupRoots = cleanupRootsForSandboxGrants(grants);
  const lease = cleanupQueue?.beginRootUse?.(cleanupRoots);
  try {
    return await spawnAndStream(helper, helperArgs, { cwd, env, onData, signal, timeout });
  } finally {
    cleanupQueue?.endRootUse?.(lease);
    cleanupQueue?.enqueueRoots?.(cleanupRoots);
  }
}
