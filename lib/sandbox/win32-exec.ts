/** Stable Windows execution facade; implementation lives under ./win32-exec/. */
export { createWin32Exec, __testing } from "./win32-exec/executor.ts";
export { resolveWin32ShellRuntime, getWin32ShellEnvForRuntime } from "./win32-exec/runtime-env.ts";
