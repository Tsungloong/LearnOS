#!/usr/bin/env node
import fs from "node:fs";
import path from "node:path";
import { spawnSync, execFileSync } from "node:child_process";
import { fileURLToPath } from "node:url";
import os from "node:os";
import { collectEducationMatrixTests, EDUCATION_MATRIX_LAYERS } from "./test-education-matrix-config.mjs";

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const ROOT = path.resolve(__dirname, "..");
const MATRIX_TESTS = collectEducationMatrixTests(ROOT);

function ensureMatrixTestsExist(relPaths) {
  for (const relPath of relPaths) {
    if (!fs.existsSync(path.join(ROOT, relPath))) {
      console.error(`[education-matrix] Missing matrix test: ${relPath}`);
      process.exit(1);
    }
  }
}

function ensureLayerCoverage(relPaths) {
  for (const layer of EDUCATION_MATRIX_LAYERS) {
    if (layer.kind === "explicit") {
      if (layer.paths.length === 0) {
        console.error(`[education-matrix] Layer "${layer.name}" has no configured test paths.`);
        process.exit(1);
      }
      continue;
    }

    const layerTests = relPaths.filter((relPath) => relPath.startsWith(`${layer.directory}/${layer.prefix}`));
    if (layerTests.length === 0) {
      console.error(`[education-matrix] Layer "${layer.name}" matched no tests.`);
      process.exit(1);
    }
  }
}

function createPython3ShimIfNeeded() {
  if (process.platform !== "win32") {
    return null;
  }

  const shimDir = fs.mkdtempSync(path.join(os.tmpdir(), "education-matrix-python3-"));
  const pythonExePath = execFileSync("python", ["-c", "import sys; print(sys.executable)"], {
    cwd: ROOT,
    encoding: "utf-8",
    stdio: ["ignore", "pipe", "pipe"],
  })
    .trim();

  if (!pythonExePath) {
    fs.rmSync(shimDir, { recursive: true, force: true });
    console.error("[education-matrix] Could not resolve python.exe for local python3 shim.");
    process.exit(1);
  }

  fs.copyFileSync(pythonExePath, path.join(shimDir, "python3.exe"));
  const shimPath = path.join(shimDir, "python3.cmd");
  fs.writeFileSync(shimPath, "@echo off\r\npython %*\r\n", "utf-8");
  return { shimDir };
}

ensureMatrixTestsExist(MATRIX_TESTS);
ensureLayerCoverage(MATRIX_TESTS);

console.log("[education-matrix] Running layered education matrix:");
for (const layer of EDUCATION_MATRIX_LAYERS) {
  if (layer.kind === "explicit") {
    console.log(`- ${layer.name}: ${layer.paths.join(", ")}`);
    continue;
  }

  const layerTests = MATRIX_TESTS.filter((relPath) => relPath.startsWith(`${layer.directory}/${layer.prefix}`));
  console.log(`- ${layer.name}: ${layerTests.length} tests`);
}

const vitestEntrypoint = path.join(ROOT, "node_modules", "vitest", "vitest.mjs");
const python3Shim = createPython3ShimIfNeeded();
const env = {
  ...process.env,
  ...(python3Shim ? { PATH: `${python3Shim.shimDir}${path.delimiter}${process.env.PATH ?? ""}` } : {}),
};
const result = spawnSync(
  process.execPath,
  [
    vitestEntrypoint,
    "run",
    "--exclude",
    "**/.claude/**",
    "--exclude",
    "**/.cache/**",
    "--exclude",
    "**/.worktrees/**",
    "--exclude",
    "**/dist/**",
    "--exclude",
    "**/dist-server/**",
    "--exclude",
    "**/dist-computer-use/**",
    "--exclude",
    "**/dist-sandbox/**",
    ...MATRIX_TESTS,
  ],
  {
    cwd: ROOT,
    stdio: "inherit",
    env,
  },
);

if (python3Shim) {
  fs.rmSync(python3Shim.shimDir, { recursive: true, force: true });
}

if (result.error) {
  console.error(`[education-matrix] Failed to launch vitest: ${result.error.message}`);
  process.exit(1);
}

if (typeof result.status === "number") {
  process.exit(result.status);
}

process.exit(1);
