#!/usr/bin/env node
import { spawnSync } from "node:child_process";

const args = process.argv.slice(2);

const result = spawnSync("electron-builder", args, {
  cwd: process.cwd(),
  env: {
    ...process.env,
    CSC_IDENTITY_AUTO_DISCOVERY: "false",
  },
  shell: process.platform === "win32",
  stdio: "inherit",
});

if (result.error) {
  console.error(`[electron-builder-wrapper] ${result.error.message}`);
  process.exit(1);
}

process.exit(result.status ?? 1);
