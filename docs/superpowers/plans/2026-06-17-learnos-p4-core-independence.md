# LearnOS P4-Core Independence Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Make LearnOS an independent product mainline while preserving HanaAgent/OpenHanako data, plugin, and command compatibility during migration.

**Architecture:** Add a LearnOS product identity layer, make `.learnos` / `LEARNOS_HOME` the primary runtime home, preserve `.hanako` / `HANA_HOME` as legacy fallback, and promote the teaching implementation from an education plugin identity to LearnOS teaching core through aliases. Avoid P4-deep internal renames until product identity, data migration, package metadata, and plugin compatibility are protected by tests.

**Tech Stack:** TypeScript, Node.js, Electron, electron-builder, Vitest, Hono plugin routes, JSON/JSONL filesystem storage, existing Hana plugin runtime compatibility.

---

## Reality Check

P4 is not a cosmetic rename. It crosses five subsystems:

1. Product identity: package metadata, app id, executable name, docs, UI strings.
2. Runtime home: `.learnos`, `LEARNOS_HOME`, migration from `.hanako` / `HANA_HOME`.
3. Plugin compatibility: `learnos-core` as new public identity, `education-core` as legacy alias.
4. Packaging: Windows/macOS/Linux names, installer expectations, updater metadata.
5. Education product boundary: learning profile, assessment, memory, and resource suggestions must be organized as learning evidence and next-step actions, not as generic assistant chat metadata.

Recommended complexity rating:

- P4-lite visible rename: 3/10, insufficient.
- P4-core independent product with compatibility: 8/10, recommended.
- P4-deep full internal rename: 9.5/10, defer until P4-core passes.
- Blind global replace: 10/10, do not do.

Education product reason: comparable high-quality education products do not win by
becoming more open-ended general chatbots. They win by choosing narrow learning
boundaries:

- Khanmigo positions AI as a tutor and teacher assistant, not a replacement for the learner's thinking: https://www.khanmigo.ai/
- Brilliant organizes learning around interactive concept practice and visible reasoning loops: https://brilliant.org/
- Duolingo Max adds AI inside bounded language-learning activities such as roleplay and answer explanation: https://blog.duolingo.com/duolingo-max/
- ALEKS focuses on knowledge-state diagnosis and what the learner is ready to learn next: https://www.aleks.com/about_aleks
- IXL Analytics emphasizes progress evidence, trouble spots, and instructional next steps: https://www.ixl.com/analytics

LearnOS should therefore be independent because its primary objects are courses,
knowledge points, learning evidence, practice, feedback, and next-step planning.
Those objects define the P4 product boundary. The independence argument should
come from learning architecture, not from external policy language.

Technical reference points:

- Apache License 2.0 attribution obligations: https://www.apache.org/licenses/LICENSE-2.0
- electron-builder configuration surface: https://www.electron.build/configuration/

## File Structure

Create:

- `shared/product-identity.ts`: LearnOS product identity constants and legacy names.
- `tests/learnos-product-identity.test.ts`: product identity contract tests.
- `tests/learnos-runtime-paths.test.ts`: `.learnos` and legacy `.hanako` path tests.
- `shared/runtime-home-migration.cjs`: non-destructive Hana home import helper.
- `shared/runtime-home-migration.ts`: ESM export wrapper.
- `tests/learnos-runtime-home-migration.test.ts`: migration tests.
- `docs/learnos-program/product-boundaries/education-product-boundary.md`: education product boundary based on comparable learning products.
- `tests/learnos-plugin-compatibility.test.ts`: `learnos-core` and `education-core` compatibility contract.

Modify:

- `shared/product-profile.ts`: switch active profile to LearnOS naming.
- `shared/hana-runtime-paths.cjs`: add LearnOS primary runtime path functions and keep Hana aliases.
- `shared/hana-runtime-paths.ts`: export new path functions.
- `scripts/dev-env.js`: prefer `LEARNOS_HOME`, keep `HANA_HOME`.
- `server/index.ts`: resolve runtime home through LearnOS-aware path layer.
- `server/bootstrap.ts`: log `learnosHome` and legacy `hanaHome` clearly.
- `core/engine.ts`: keep internal `hanakoHome` field for compatibility, add readable `runtimeHome`/`learnosHome` alias.
- `package.json`: package/app/bin/build metadata.
- `tests/hana-runtime-paths.test.ts`: narrow to legacy alias behavior or replace with LearnOS path tests.
- `tests/windows-installer-contract.test.ts`: update expected product identity while preserving legacy cleanup checks.
- `plugins/education-core/manifest.json`: clarify legacy id and LearnOS core public name.
- `plugins/education-core/routes/teacher-templates.ts`: replace `%HANA_HOME%` user-facing hint with `%LEARNOS_HOME%`, mention legacy fallback.
- `scripts/prepare-education-smoke.mjs`, `scripts/prepare-education-rc.mjs`: keep compatibility entry names but output LearnOS wording.
- `README.md`, `README_EN.md`, `PRODUCT.md`, `PLUGINS.md`, `PLUGINS_EN.md`, `PLUGIN_SDK.md`: LearnOS-first docs with legacy attribution.

---

### Task 1: Product Identity Contract

**Files:**
- Create: `shared/product-identity.ts`
- Create: `tests/learnos-product-identity.test.ts`
- Modify: `shared/product-profile.ts`

- [ ] **Step 1: Write the failing test**

```ts
// tests/learnos-product-identity.test.ts
import { describe, expect, it } from "vitest";
import {
  LEARNOS_PRODUCT_ID,
  LEARNOS_DISPLAY_NAME,
  LEARNOS_APP_ID,
  LEARNOS_HOME_ENV,
  LEARNOS_HOME_DIR,
  LEGACY_HANA_HOME_ENV,
  LEGACY_HANA_HOME_DIR,
  LEGACY_PRODUCT_NAMES,
} from "../shared/product-identity.ts";
import { ACTIVE_PRODUCT_PROFILE } from "../shared/product-profile.ts";

describe("LearnOS product identity", () => {
  it("defines LearnOS as the primary product identity with Hana as legacy", () => {
    expect(LEARNOS_PRODUCT_ID).toBe("learnos");
    expect(LEARNOS_DISPLAY_NAME).toBe("LearnOS");
    expect(LEARNOS_APP_ID).toBe("ai.learnos.app");
    expect(LEARNOS_HOME_ENV).toBe("LEARNOS_HOME");
    expect(LEARNOS_HOME_DIR).toBe(".learnos");
    expect(LEGACY_HANA_HOME_ENV).toBe("HANA_HOME");
    expect(LEGACY_HANA_HOME_DIR).toBe(".hanako");
    expect(LEGACY_PRODUCT_NAMES).toEqual(["HanaAgent", "OpenHanako", "MyTeacher"]);
  });

  it("keeps the active profile education-enabled but LearnOS-branded", () => {
    expect(ACTIVE_PRODUCT_PROFILE.id).toBe("learnos");
    expect(ACTIVE_PRODUCT_PROFILE.educationPluginEnabled).toBe(true);
  });
});
```

- [ ] **Step 2: Run test to verify it fails**

Run:

```powershell
npm.cmd test -- tests/learnos-product-identity.test.ts
```

Expected: FAIL because `shared/product-identity.ts` does not exist and `ACTIVE_PRODUCT_PROFILE.id` is still `"education"`.

- [ ] **Step 3: Add product identity module**

```ts
// shared/product-identity.ts
export const LEARNOS_PRODUCT_ID = "learnos";
export const LEARNOS_DISPLAY_NAME = "LearnOS";
export const LEARNOS_APP_ID = "ai.learnos.app";
export const LEARNOS_HOME_ENV = "LEARNOS_HOME";
export const LEARNOS_HOME_DIR = ".learnos";

export const LEGACY_HANA_HOME_ENV = "HANA_HOME";
export const LEGACY_HANA_HOME_DIR = ".hanako";
export const LEGACY_PRODUCT_NAMES = ["HanaAgent", "OpenHanako", "MyTeacher"] as const;
```

- [ ] **Step 4: Update product profile**

Change `shared/product-profile.ts`:

```ts
export type ProductProfile = {
  id: "default" | "learnos";
  exposesComputerUse: boolean;
  educationPluginEnabled: boolean;
  defaultBridgePlatforms: readonly BridgePlatformId[];
};

export const LEARNOS_PRODUCT_PROFILE: ProductProfile = {
  id: "learnos",
  exposesComputerUse: false,
  educationPluginEnabled: true,
  defaultBridgePlatforms: ["wechat", "qq"],
};

export const ACTIVE_PRODUCT_PROFILE = LEARNOS_PRODUCT_PROFILE;
```

Keep `DEFAULT_PRODUCT_PROFILE` as `"default"` for compatibility.

- [ ] **Step 5: Run test to verify it passes**

Run:

```powershell
npm.cmd test -- tests/learnos-product-identity.test.ts
```

Expected: PASS.

- [ ] **Step 6: Commit**

```powershell
git add shared/product-identity.ts shared/product-profile.ts tests/learnos-product-identity.test.ts
git commit -m "feat: define LearnOS product identity"
```

---

### Task 2: LearnOS Runtime Home With Legacy Fallback

**Files:**
- Create: `tests/learnos-runtime-paths.test.ts`
- Modify: `shared/hana-runtime-paths.cjs`
- Modify: `shared/hana-runtime-paths.ts`
- Modify: `tests/hana-runtime-paths.test.ts`

- [ ] **Step 1: Write the failing test**

```ts
// tests/learnos-runtime-paths.test.ts
import { describe, expect, it } from "vitest";
import path from "node:path";
import {
  resolveLearnOSHome,
  resolveHanakoHome,
  resolveRuntimeHome,
  resolveLearnOSPiAgentDir,
  withLearnOSPiSdkEnv,
} from "../shared/hana-runtime-paths.ts";

describe("LearnOS runtime paths", () => {
  it("defaults new runtime homes to .learnos", () => {
    const homeDir = path.join("C:", "Users", "Test");
    expect(resolveLearnOSHome(undefined, homeDir, {})).toBe(path.join(homeDir, ".learnos"));
  });

  it("prefers LEARNOS_HOME over HANA_HOME", () => {
    const homeDir = path.join("C:", "Users", "Test");
    const env = {
      LEARNOS_HOME: "~/LearnOSData",
      HANA_HOME: "~/OldHanaData",
    };
    expect(resolveRuntimeHome(undefined, homeDir, env)).toBe(path.join(homeDir, "LearnOSData"));
  });

  it("uses HANA_HOME as a legacy fallback when LEARNOS_HOME is absent", () => {
    const homeDir = path.join("C:", "Users", "Test");
    expect(resolveRuntimeHome(undefined, homeDir, { HANA_HOME: "~/.hanako-dev" }))
      .toBe(path.join(homeDir, ".hanako-dev"));
  });

  it("keeps resolveHanakoHome as a legacy explicit .hanako helper", () => {
    const homeDir = path.join("C:", "Users", "Test");
    expect(resolveHanakoHome(undefined, homeDir)).toBe(path.join(homeDir, ".hanako"));
  });

  it("derives Pi SDK directories from the LearnOS runtime home", () => {
    const learnosHome = path.join("C:", "Users", "Test", ".learnos");
    expect(resolveLearnOSPiAgentDir(learnosHome)).toBe(path.join(learnosHome, ".pi", "agent"));
    expect(withLearnOSPiSdkEnv({ PATH: "x" }, learnosHome)).toEqual({
      PATH: "x",
      PI_CODING_AGENT_DIR: path.join(learnosHome, ".pi", "agent"),
    });
  });
});
```

- [ ] **Step 2: Run test to verify it fails**

Run:

```powershell
npm.cmd test -- tests/learnos-runtime-paths.test.ts
```

Expected: FAIL because LearnOS path functions do not exist.

- [ ] **Step 3: Add LearnOS-aware functions while retaining Hana aliases**

Add to `shared/hana-runtime-paths.cjs`:

```js
const LEARNOS_HOME_ENV = "LEARNOS_HOME";
const HANA_HOME_ENV = "HANA_HOME";
const LEARNOS_HOME_DIR = ".learnos";
const HANA_HOME_DIR = ".hanako";

function resolveLearnOSHome(input, homeDir = os.homedir(), env = process.env) {
  const raw = input || env[LEARNOS_HOME_ENV] || path.join(homeDir, LEARNOS_HOME_DIR);
  return path.resolve(expandHome(raw, homeDir));
}

function resolveRuntimeHome(input, homeDir = os.homedir(), env = process.env) {
  const raw = input || env[LEARNOS_HOME_ENV] || env[HANA_HOME_ENV] || path.join(homeDir, LEARNOS_HOME_DIR);
  return path.resolve(expandHome(raw, homeDir));
}

function resolveLearnOSPiRoot(learnosHome) {
  if (!learnosHome || typeof learnosHome !== "string") {
    throw new Error("resolveLearnOSPiRoot: learnosHome is required");
  }
  return path.join(learnosHome, ".pi");
}

function resolveLearnOSPiAgentDir(learnosHome) {
  return path.join(resolveLearnOSPiRoot(learnosHome), "agent");
}

function resolveLearnOSPiProjectDir(learnosHome) {
  return path.join(resolveLearnOSPiRoot(learnosHome), "project");
}

function withLearnOSPiSdkEnv(env, learnosHome) {
  return {
    ...env,
    [PI_SDK_AGENT_DIR_ENV]: resolveLearnOSPiAgentDir(learnosHome),
  };
}
```

Keep existing `resolveHanakoHome`, `resolveHanaPi*`, and `withHanaPiSdkEnv` exports. Add new exports to `module.exports`.

- [ ] **Step 4: Export functions from TypeScript wrapper**

Update `shared/hana-runtime-paths.ts`:

```ts
export const {
  PI_SDK_AGENT_DIR_ENV,
  configureProcessPiSdkEnv,
  ensureHanaPiSdkDirs,
  resolveHanakoHome,
  resolveHanaPiAgentDir,
  resolveHanaPiProjectDir,
  resolveHanaPiRoot,
  withHanaPiSdkEnv,
  resolveLearnOSHome,
  resolveRuntimeHome,
  resolveLearnOSPiAgentDir,
  resolveLearnOSPiProjectDir,
  resolveLearnOSPiRoot,
  withLearnOSPiSdkEnv,
} = runtimePaths;
```

- [ ] **Step 5: Run tests**

Run:

```powershell
npm.cmd test -- tests/learnos-runtime-paths.test.ts tests/hana-runtime-paths.test.ts
```

Expected: PASS. `tests/hana-runtime-paths.test.ts` should still prove legacy alias behavior.

- [ ] **Step 6: Commit**

```powershell
git add shared/hana-runtime-paths.cjs shared/hana-runtime-paths.ts tests/learnos-runtime-paths.test.ts tests/hana-runtime-paths.test.ts
git commit -m "feat: add LearnOS runtime home paths"
```

---

### Task 3: Non-Destructive `.hanako` To `.learnos` Migration

**Files:**
- Create: `shared/runtime-home-migration.cjs`
- Create: `shared/runtime-home-migration.ts`
- Create: `tests/learnos-runtime-home-migration.test.ts`

- [ ] **Step 1: Write the failing migration tests**

```ts
// tests/learnos-runtime-home-migration.test.ts
import { describe, expect, it } from "vitest";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { prepareLearnOSHome } from "../shared/runtime-home-migration.ts";

describe("LearnOS runtime home migration", () => {
  it("creates .learnos for new installs without touching .hanako", () => {
    const root = fs.mkdtempSync(path.join(os.tmpdir(), "learnos-new-home-"));
    const result = prepareLearnOSHome({ homeDir: root, env: {} });
    expect(result.learnosHome).toBe(path.join(root, ".learnos"));
    expect(result.legacyHome).toBe(path.join(root, ".hanako"));
    expect(result.migrated).toBe(false);
    expect(fs.statSync(result.learnosHome).isDirectory()).toBe(true);
    expect(fs.existsSync(result.legacyHome)).toBe(false);
    fs.rmSync(root, { recursive: true, force: true });
  });

  it("copies selected legacy data once and writes a migration marker", () => {
    const root = fs.mkdtempSync(path.join(os.tmpdir(), "learnos-import-home-"));
    const legacy = path.join(root, ".hanako");
    fs.mkdirSync(path.join(legacy, "agents"), { recursive: true });
    fs.mkdirSync(path.join(legacy, "logs"), { recursive: true });
    fs.writeFileSync(path.join(legacy, "agents", "demo.txt"), "agent\n");
    fs.writeFileSync(path.join(legacy, "logs", "debug.log"), "ignore\n");

    const result = prepareLearnOSHome({ homeDir: root, env: {}, importLegacy: true });

    expect(result.migrated).toBe(true);
    expect(fs.readFileSync(path.join(root, ".learnos", "agents", "demo.txt"), "utf-8")).toBe("agent\n");
    expect(fs.existsSync(path.join(root, ".learnos", "logs", "debug.log"))).toBe(false);
    expect(fs.existsSync(path.join(root, ".hanako", "agents", "demo.txt"))).toBe(true);

    const marker = JSON.parse(fs.readFileSync(path.join(root, ".learnos", "migrations", "hana-home-import.json"), "utf-8"));
    expect(marker.source).toBe(legacy);
    expect(marker.mode).toBe("copy-selected");
    expect(marker.copied).toContain("agents");

    const second = prepareLearnOSHome({ homeDir: root, env: {}, importLegacy: true });
    expect(second.migrated).toBe(false);
    fs.rmSync(root, { recursive: true, force: true });
  });
});
```

- [ ] **Step 2: Run test to verify it fails**

Run:

```powershell
npm.cmd test -- tests/learnos-runtime-home-migration.test.ts
```

Expected: FAIL because migration module does not exist.

- [ ] **Step 3: Implement migration helper**

```js
// shared/runtime-home-migration.cjs
const fs = require("fs");
const path = require("path");
const { resolveLearnOSHome, resolveHanakoHome } = require("./hana-runtime-paths.cjs");

const DEFAULT_COPY_DIRS = [
  "agents",
  "user",
  "channels",
  "skills",
  "plugins",
  "plugins-dev",
  "plugin-data",
  "session-files",
  "memory",
];

function copyDirIfPresent(sourceRoot, targetRoot, name) {
  const source = path.join(sourceRoot, name);
  const target = path.join(targetRoot, name);
  if (!fs.existsSync(source) || fs.existsSync(target)) return false;
  fs.cpSync(source, target, { recursive: true });
  return true;
}

function prepareLearnOSHome({
  input,
  homeDir,
  env = process.env,
  importLegacy = env.LEARNOS_IMPORT_HANA_HOME === "1",
  copyDirs = DEFAULT_COPY_DIRS,
} = {}) {
  const learnosHome = resolveLearnOSHome(input, homeDir, env);
  const legacyHome = resolveHanakoHome(env.HANA_HOME, homeDir);
  const markerPath = path.join(learnosHome, "migrations", "hana-home-import.json");

  fs.mkdirSync(learnosHome, { recursive: true });

  const copied = [];
  if (importLegacy && fs.existsSync(legacyHome) && !fs.existsSync(markerPath)) {
    for (const name of copyDirs) {
      if (copyDirIfPresent(legacyHome, learnosHome, name)) copied.push(name);
    }
    fs.mkdirSync(path.dirname(markerPath), { recursive: true });
    fs.writeFileSync(markerPath, `${JSON.stringify({
      source: legacyHome,
      target: learnosHome,
      mode: "copy-selected",
      copied,
      createdAt: new Date().toISOString(),
    }, null, 2)}\n`, "utf-8");
  }

  return {
    learnosHome,
    legacyHome,
    migrated: copied.length > 0,
    markerPath,
    copied,
  };
}

module.exports = {
  DEFAULT_COPY_DIRS,
  prepareLearnOSHome,
};
```

```ts
// shared/runtime-home-migration.ts
import migration from "./runtime-home-migration.cjs";

export const {
  DEFAULT_COPY_DIRS,
  prepareLearnOSHome,
} = migration;
```

- [ ] **Step 4: Run migration tests**

Run:

```powershell
npm.cmd test -- tests/learnos-runtime-home-migration.test.ts
```

Expected: PASS.

- [ ] **Step 5: Commit**

```powershell
git add shared/runtime-home-migration.cjs shared/runtime-home-migration.ts tests/learnos-runtime-home-migration.test.ts
git commit -m "feat: add non-destructive LearnOS data migration"
```

---

### Task 4: Server Boot Uses LearnOS Home

**Files:**
- Modify: `server/index.ts`
- Modify: `server/bootstrap.ts`
- Modify: `scripts/dev-env.js`
- Create: `tests/learnos-dev-env.test.ts`

- [ ] **Step 1: Write dev env test**

```ts
// tests/learnos-dev-env.test.ts
import { describe, expect, it } from "vitest";
import path from "node:path";
import { homedir } from "node:os";
import { applyDevEnvironment, defaultDevLearnOSHome } from "../scripts/dev-env.js";

describe("LearnOS dev environment", () => {
  it("prefers LEARNOS_HOME while keeping HANA_HOME as a compatibility alias", () => {
    const env: Record<string, string> = {};
    applyDevEnvironment(env, { nodeBin: "node-test" });
    expect(defaultDevLearnOSHome()).toBe(path.join(homedir(), ".learnos-dev"));
    expect(env.LEARNOS_HOME).toBe(path.join(homedir(), ".learnos-dev"));
    expect(env.HANA_HOME).toBe(env.LEARNOS_HOME);
    expect(env.HANA_DEV_NODE_BIN).toBe("node-test");
  });
});
```

- [ ] **Step 2: Run test to verify it fails**

Run:

```powershell
npm.cmd test -- tests/learnos-dev-env.test.ts
```

Expected: FAIL because `defaultDevLearnOSHome` does not exist.

- [ ] **Step 3: Update dev env script**

Change `scripts/dev-env.js`:

```js
import { homedir } from "node:os";
import { join } from "node:path";

export function defaultDevLearnOSHome() {
  return join(homedir(), ".learnos-dev");
}

export function defaultDevHanaHome() {
  return join(homedir(), ".hanako-dev");
}

export function applyDevEnvironment(env = process.env, {
  nodeBin = process.execPath,
} = {}) {
  env.LEARNOS_HOME = env.LEARNOS_HOME || defaultDevLearnOSHome();
  env.HANA_HOME = env.HANA_HOME || env.LEARNOS_HOME;
  env.HANA_DEV_NODE_BIN = nodeBin;
  return env;
}
```

- [ ] **Step 4: Update server boot**

In `server/index.ts`, replace:

```ts
import { configureProcessPiSdkEnv, ensureHanaPiSdkDirs, resolveHanakoHome } from "../shared/hana-runtime-paths.ts";
```

with:

```ts
import {
  configureProcessPiSdkEnv,
  ensureHanaPiSdkDirs,
  resolveRuntimeHome,
} from "../shared/hana-runtime-paths.ts";
import { prepareLearnOSHome } from "../shared/runtime-home-migration.ts";
```

Replace:

```ts
const hanakoHome = resolveHanakoHome(process.env.HANA_HOME);
process.env.HANA_HOME = hanakoHome;
ensureHanaPiSdkDirs(hanakoHome);
configureProcessPiSdkEnv(hanakoHome);
```

with:

```ts
const runtimeHome = resolveRuntimeHome(undefined, undefined, process.env);
const migration = prepareLearnOSHome({
  input: runtimeHome,
  env: process.env,
  importLegacy: process.env.LEARNOS_IMPORT_HANA_HOME === "1",
});
const hanakoHome = migration.learnosHome;
process.env.LEARNOS_HOME = hanakoHome;
process.env.HANA_HOME = process.env.HANA_HOME || hanakoHome;
ensureHanaPiSdkDirs(hanakoHome);
configureProcessPiSdkEnv(hanakoHome);
```

Keep the variable name `hanakoHome` inside server/engine in this task to avoid a wide P4-deep rename.

- [ ] **Step 5: Update bootstrap logging**

Change `server/bootstrap.ts` log line to include both:

```ts
log(`[server-bootstrap] node=${process.version} learnosHome=${process.env.LEARNOS_HOME || "unset"} legacyHanaHome=${process.env.HANA_HOME || "unset"}`);
```

- [ ] **Step 6: Run tests**

Run:

```powershell
npm.cmd test -- tests/learnos-dev-env.test.ts tests/learnos-runtime-paths.test.ts tests/learnos-runtime-home-migration.test.ts
```

Expected: PASS.

- [ ] **Step 7: Commit**

```powershell
git add server/index.ts server/bootstrap.ts scripts/dev-env.js tests/learnos-dev-env.test.ts
git commit -m "feat: boot server from LearnOS runtime home"
```

---

### Task 5: Package And Installer Product Identity

**Files:**
- Modify: `package.json`
- Modify: `tests/windows-installer-contract.test.ts`
- Modify: `tests/mac-update-metadata-contract.test.ts`
- Modify: `scripts/sign-local.cjs`

- [ ] **Step 1: Write package identity expectations**

Add to `tests/learnos-product-identity.test.ts`:

```ts
import fs from "node:fs";
import path from "node:path";

it("uses LearnOS package, CLI, and electron-builder identity", () => {
  const pkg = JSON.parse(fs.readFileSync(path.join(process.cwd(), "package.json"), "utf-8"));
  expect(pkg.name).toBe("learnos");
  expect(pkg.description).toContain("LearnOS");
  expect(pkg.bin).toMatchObject({
    learnos: "cli/entry.ts",
    hana: "cli/entry.ts",
  });
  expect(pkg.build.appId).toBe("ai.learnos.app");
  expect(pkg.build.productName).toBe("LearnOS");
  expect(pkg.build.win.executableName).toBe("LearnOS");
  expect(pkg.build.nsis.shortcutName).toBe("LearnOS");
  expect(pkg.build.dmg.title).toBe("LearnOS");
});
```

- [ ] **Step 2: Run test to verify it fails**

Run:

```powershell
npm.cmd test -- tests/learnos-product-identity.test.ts
```

Expected: FAIL because package identity still says HanaAgent/hanako.

- [ ] **Step 3: Update `package.json`**

Make these exact changes:

```json
{
  "name": "learnos",
  "description": "LearnOS - an auditable personal learning operating system",
  "bin": {
    "learnos": "cli/entry.ts",
    "hana": "cli/entry.ts"
  },
  "build": {
    "appId": "ai.learnos.app",
    "productName": "LearnOS",
    "dmg": {
      "title": "LearnOS"
    },
    "win": {
      "executableName": "LearnOS"
    },
    "nsis": {
      "shortcutName": "LearnOS"
    }
  }
}
```

Keep the existing dependency, script, `files`, `extraResources`, and target structures.

- [ ] **Step 4: Update installer tests**

In `tests/windows-installer-contract.test.ts`, change the product identity test:

```ts
expect(pkg.build.win.executableName).toBe("LearnOS");
expect(pkg.build.nsis.shortcutName).toBe("LearnOS");
```

Keep legacy cleanup tests for `HanaAgent.exe`, `Hanako.exe`, and `hana-server.exe`; those are uninstall compatibility, not product identity.

- [ ] **Step 5: Update local signing helper**

Change `scripts/sign-local.cjs`:

```js
const APP = "/Applications/LearnOS.app";
```

If the script also writes update metadata pointing to `openhanako`, replace that metadata only after a LearnOS release target exists. Until then, gate publish steps behind manual release validation.

- [ ] **Step 6: Run package tests**

Run:

```powershell
npm.cmd test -- tests/learnos-product-identity.test.ts tests/windows-installer-contract.test.ts
```

Expected: PASS.

- [ ] **Step 7: Commit**

```powershell
git add package.json tests/learnos-product-identity.test.ts tests/windows-installer-contract.test.ts scripts/sign-local.cjs
git commit -m "feat: switch package identity to LearnOS"
```

---

### Task 6: LearnOS Teaching Core Plugin Alias

**Files:**
- Create: `tests/learnos-plugin-compatibility.test.ts`
- Modify: `core/engine.ts`
- Modify: `core/plugin-manager.ts`
- Modify: `plugins/education-core/manifest.json`
- Modify: `plugins/education-core/routes/teacher-templates.ts`

- [ ] **Step 1: Write compatibility test**

```ts
// tests/learnos-plugin-compatibility.test.ts
import { describe, expect, it } from "vitest";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { PluginManager } from "../core/plugin-manager.ts";

async function makeBus() {
  const { EventBus } = await import("../hub/event-bus.ts");
  return new EventBus();
}

describe("LearnOS teaching core plugin compatibility", () => {
  it("loads education-core as the legacy id and exposes learnos-core as the public alias", async () => {
    const dataDir = fs.mkdtempSync(path.join(os.tmpdir(), "learnos-plugin-compat-"));
    const pm = new PluginManager({
      pluginsDirs: [path.resolve("plugins")],
      dataDir,
      bus: await makeBus(),
      runtimeContext: {
        serverId: "server_learnos_plugin_test",
        serverNodeId: "node_learnos_plugin_test",
        userId: "user_learnos_plugin_test",
        studioId: "studio_learnos_plugin_test",
        connectionKind: "local",
        credentialKind: "loopback_token",
      },
    } as any);

    try {
      pm.scan();
      await pm.loadAll();
      const legacy = pm.getPlugin("education-core");
      const learnos = pm.getPlugin("learnos-core");
      expect(legacy.id).toBe("education-core");
      expect(learnos.id).toBe("education-core");
      expect(learnos.publicId).toBe("learnos-core");
      expect(pm.routeRegistry.get("education-core")).toBeTruthy();
      expect(pm.routeRegistry.get("learnos-core")).toBeTruthy();
      expect(pm.getAllTools().map((tool) => tool.name)).toEqual(expect.arrayContaining([
        "education-core_analyze-student-profile",
        "learnos-core_analyze-student-profile",
      ]));
    } finally {
      try {
        await pm.unloadPlugin("education-core", { source: "builtin" });
      } catch {}
      fs.rmSync(dataDir, { recursive: true, force: true });
    }
  });
});
```

- [ ] **Step 2: Run test to verify it fails**

Run:

```powershell
npm.cmd test -- tests/learnos-plugin-compatibility.test.ts
```

Expected: FAIL because `learnos-core` alias does not resolve.

- [ ] **Step 3: Add plugin alias model**

In `core/plugin-manager.ts`, add a constant near plugin id handling:

```ts
const PLUGIN_ID_ALIASES: Record<string, string> = {
  "learnos-core": "education-core",
};

function canonicalPluginId(id: string) {
  return PLUGIN_ID_ALIASES[id] || id;
}
```

Use `canonicalPluginId(id)` in `getPlugin`, route lookup, unload, and direct plugin id matching. When returning alias lookups, add:

```ts
return {
  ...entry,
  publicId: id,
};
```

Only add alias-prefixed tool names if the plugin id is `education-core`, and keep legacy tool names unchanged.

- [ ] **Step 4: Update manifest metadata**

In `plugins/education-core/manifest.json`, keep:

```json
"id": "education-core"
```

Add:

```json
"publicId": "learnos-core",
"legacyIds": ["education-core"],
"name": "LearnOS Teaching Core"
```

- [ ] **Step 5: Update teacher template hint**

In `plugins/education-core/routes/teacher-templates.ts`, change:

```ts
installTargetHint: "%HANA_HOME%/agents/<agentId>",
```

to:

```ts
installTargetHint: "%LEARNOS_HOME%/agents/<agentId> (legacy: %HANA_HOME%/agents/<agentId>)",
```

- [ ] **Step 6: Run compatibility tests**

Run:

```powershell
npm.cmd test -- tests/learnos-plugin-compatibility.test.ts tests/education-core-plugin.test.ts
```

Expected: PASS. If `tests/education-core-plugin.test.ts` expects only legacy tool names, update it to assert legacy names still exist, not that alias names are absent.

- [ ] **Step 7: Commit**

```powershell
git add core/plugin-manager.ts plugins/education-core/manifest.json plugins/education-core/routes/teacher-templates.ts tests/learnos-plugin-compatibility.test.ts tests/education-core-plugin.test.ts
git commit -m "feat: add LearnOS core plugin alias"
```

---

### Task 7: Education Product Boundary

**Files:**
- Create: `docs/learnos-program/product-boundaries/education-product-boundary.md`
- Modify: `docs/learnos-program/p4-independence/p4-core-plan.md`
- Modify: `README.md`
- Modify: `README_EN.md`

- [ ] **Step 1: Add education product boundary document**

```md
# LearnOS Education Product Boundary

LearnOS is not a general AI assistant with education features attached. LearnOS
is a learning workspace organized around courses, knowledge points, practice,
assessment evidence, reflection, and next-step planning.

## Comparable Product Signals

Khanmigo uses AI as a bounded tutor and teacher assistant.
Brilliant emphasizes interactive concept practice and visible reasoning.
Duolingo Max places AI inside designed language-learning activities.
ALEKS centers knowledge-state diagnosis and readiness for the next topic.
IXL Analytics turns learner activity into progress evidence and instructional
next steps.

The shared lesson is that strong education products narrow the AI surface around
learning tasks. They do not expose an unlimited chatbot as the main product.

## LearnOS Product Rules

1. Course, unit, knowledge point, practice item, assessment evidence, resource,
   reflection, and next-step action are first-class product objects.
2. Chat is an interaction surface, not the canonical learning record.
3. The tutor should explain, question, scaffold, diagnose, and generate practice
   before it directly completes student work.
4. A learner profile is a learning-state projection, not a general personality
   memory.
5. Resource suggestions are recommendations that stay attached to learning goals.
6. Teacher or parent views should summarize progress, blockers, and intervention
   options instead of exposing raw assistant transcripts as the main evidence.
7. Legacy Hana plugin compatibility must remain a transition layer; it must not
   define the public LearnOS product model.

## Independence Position

LearnOS needs P4 independence because it needs learning objects and evidence
flows that a generic assistant runtime cannot express cleanly as a plugin skin.
```

- [ ] **Step 2: Link product boundary from P4 plan and README**

Add this line to `docs/learnos-program/p4-independence/p4-core-plan.md`:

```md
Education product boundary source: `docs/learnos-program/product-boundaries/education-product-boundary.md`.
```

Add this short section to both READMEs:

```md
## Education Product Boundary

LearnOS treats courses, knowledge points, practice, assessment evidence,
reflection, and next-step planning as first-class product objects. See
`docs/learnos-program/product-boundaries/education-product-boundary.md` for the
current P4-core boundary.
```

- [ ] **Step 3: Commit**

```powershell
git add docs/learnos-program/product-boundaries/education-product-boundary.md docs/learnos-program/p4-independence/p4-core-plan.md README.md README_EN.md
git commit -m "docs: define LearnOS education product boundary"
```

---

### Task 8: Documentation And Attribution Rewrite

**Files:**
- Modify: `README.md`
- Modify: `README_EN.md`
- Modify: `PRODUCT.md`
- Modify: `PLUGINS.md`
- Modify: `PLUGINS_EN.md`
- Modify: `PLUGIN_SDK.md`
- Verify: `LICENSE`

- [ ] **Step 1: Update product docs**

Rewrite the first screen of `README.md` and `README_EN.md` around:

```md
# LearnOS

LearnOS is a local-first learning operating system for auditable personalized
learning loops, course knowledge spaces, assessment, resource suggestions, and
human-controlled AI tutoring workflows.
```

Keep a credits section:

```md
## Credits And License

LearnOS reuses and adapts parts of the HanaAgent/OpenHanako local agent runtime
under Apache-2.0. See `LICENSE` and `docs/learnos-program/legacy/hana-reference/`.
```

- [ ] **Step 2: Update plugin docs**

At the top of `PLUGINS.md`, `PLUGINS_EN.md`, and `PLUGIN_SDK.md`, add:

```md
> LearnOS supports the original Hana plugin protocol as a legacy compatibility
> layer. New docs should use LearnOS Plugin API naming; old Hana examples remain
> valid unless explicitly marked deprecated.
```

- [ ] **Step 3: Verify no primary docs describe LearnOS as Hana education edition**

Run:

```powershell
rg -n "Hana education edition|HanaAgent education edition|MyTeacher education" README.md README_EN.md PRODUCT.md PLUGINS.md PLUGINS_EN.md PLUGIN_SDK.md docs/learnos-program -S
```

Expected: only legacy reference files match.

- [ ] **Step 4: Commit**

```powershell
git add README.md README_EN.md PRODUCT.md PLUGINS.md PLUGINS_EN.md PLUGIN_SDK.md
git commit -m "docs: rewrite product docs for LearnOS"
```

---

### Task 9: Final P4-Core Verification Gate

**Files:**
- Modify if failures require updates: tests from previous tasks only.

- [ ] **Step 1: Run focused P4 tests**

```powershell
npm.cmd test -- tests/learnos-product-identity.test.ts tests/learnos-runtime-paths.test.ts tests/learnos-runtime-home-migration.test.ts tests/learnos-dev-env.test.ts tests/learnos-plugin-compatibility.test.ts tests/education-release-contract.test.ts
```

Expected: PASS.

- [ ] **Step 2: Run education matrix**

```powershell
npm.cmd run test:education
```

Expected: PASS. If it fails because tests still use legacy strings, update those tests only when the behavior has intentionally changed.

- [ ] **Step 3: Run typecheck**

```powershell
npm.cmd run typecheck
```

Expected: PASS.

- [ ] **Step 4: Run build checks**

```powershell
npm.cmd run build:client
npm.cmd run build:server
```

Expected: both PASS.

- [ ] **Step 5: Run smoke template**

```powershell
npm.cmd run smoke:education
npm.cmd run rc:education
```

Expected:

- `build/education-smoke-status.json` is valid JSON.
- `build/education-release-candidate.md` says LearnOS P4-core migration is pending.
- The path names remain legacy compatibility names until scripts are renamed.

- [ ] **Step 6: Commit verification cleanup**

```powershell
git add build/education-smoke-status.json build/education-release-candidate.md
git commit -m "test: refresh LearnOS transition verification artifacts"
```

---

## P4-Core Done Criteria

P4-core is complete when all are true:

- `package.json` primary package/build identity is LearnOS.
- `LEARNOS_HOME` and `.learnos` are primary.
- `HANA_HOME` and `.hanako` still work as compatibility fallback.
- Legacy Hana data import is non-destructive and writes a migration marker.
- `learnos` CLI exists and `hana` remains as alias.
- `learnos-core` public identity resolves to the teaching core.
- `education-core` legacy id continues to load.
- Primary docs describe LearnOS first.
- HanaAgent/OpenHanako/MyTeacher appear only in compatibility, attribution, or legacy reference contexts.
- Focused P4 tests, education matrix, typecheck, client build, and server build pass.

## P4-Deep Deferral Criteria

Do not start P4-deep until:

- P4-core has passed for at least one clean local run.
- No P1/P2/P3 work is blocked by legacy internal names.
- Compatibility tests exist for every alias that will be renamed.
- The team accepts a separate internal rename branch.

P4-deep may then rename internal terms such as `hanakoHome`, `resolveHanakoHome`, `@hana/*`, and installer macro prefixes. Those renames are intentionally outside this P4-core plan.

## Self-Review

Spec coverage:

- Product independence: Tasks 1, 5, 8.
- Data independence: Tasks 2, 3, 4.
- Plugin compatibility: Task 6.
- Education product boundary: Task 7.
- Verification: Task 9.
- P4-deep deferral: explicit final section.

Placeholder scan:

- Executable task steps contain concrete file paths, snippets, commands, and expected results.
- Each code-changing task includes concrete files, snippets, and commands.

Type consistency:

- `LEARNOS_HOME`, `.learnos`, `HANA_HOME`, `.hanako`, `learnos-core`, and `education-core` are used consistently.
- Existing `hanakoHome` internal variable is intentionally retained in P4-core as a compatibility implementation detail.
