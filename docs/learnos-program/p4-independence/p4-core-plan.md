# P4-Core Independence Plan

P4-core is the recommended independence path.

It is deeper than a visible rename, but avoids a risky full internal rewrite.

## Product Boundary

LearnOS should not be defined as a Hana education plugin or as a general AI
assistant with school-flavored prompts. Strong education AI systems narrow the
AI surface around learning tasks. LearnOS therefore needs first-class learning
objects: course, unit, knowledge point, practice item, assessment evidence,
resource, reflection, and next-step action. Chat remains an interaction surface,
not the canonical learning record.

Education product boundary source:
`docs/learnos-program/product-boundaries/education-product-boundary.md`.

## Objective

Make LearnOS independently buildable, runnable, testable, and distributable
while preserving old Hana plugin and data compatibility.

## Non-Goals

- Do not delete old Hana data automatically.
- Do not break existing plugins that use the old protocol.
- Do not perform blind global replacements.
- Do not rename every internal symbol before tests protect behavior.

## Phase 1: Product Identity Layer

Add a single product identity source of truth.

Target concepts:

- product id: `learnos`
- display name: `LearnOS`
- app id: `ai.learnos.app` or another final owned id
- home env var: `LEARNOS_HOME`
- home dir: `.learnos`
- legacy home env var: `HANA_HOME`
- legacy home dir: `.hanako`
- legacy product names: `HanaAgent`, `OpenHanako`, `MyTeacher`

Files likely involved:

- `shared/product-profile.ts`
- `shared/hana-runtime-paths.ts`
- `shared/hana-runtime-paths.cjs`
- `scripts/dev-env.js`
- `package.json`
- tests around runtime paths and product profile

## Phase 2: Data Migration

Support `.learnos` as the new data root and `.hanako` as legacy input.

Required behavior:

- new installs default to `.learnos`
- existing `.hanako` users can be detected
- migration copies or imports data with a marker file
- no automatic deletion of `.hanako`
- rollback remains possible

## Phase 3: Package, CLI, And Installer Identity

Change product-visible build metadata.

Fields to migrate:

- package name from `hanako` to `learnos`
- bin from `hana` to `learnos`, keeping `hana` alias
- Electron Builder `productName`
- Electron Builder `appId`
- Windows executable and shortcut names
- macOS dmg title
- publish target once a LearnOS release target exists

## Phase 4: LearnOS Core Promotion

Current state:

- implementation lives at `plugins/education-core`
- plugin id is `education-core`
- routes and tools already include some LearnOS naming

Target state:

- LearnOS treats this as built-in teaching core.
- new public naming uses `learnos-core`
- old `education-core` plugin id remains an alias
- route compatibility is preserved

Do not break old route callers during the first pass.

## Phase 5: Documentation And Attribution

Rewrite product docs around LearnOS while preserving Apache-2.0 and upstream
credit.

Files:

- `README.md`
- `README_EN.md`
- `PRODUCT.md`
- `PLUGINS.md`
- `PLUGINS_EN.md`
- `PLUGIN_SDK.md`
- `docs/migrations/education-edition.md`

## Phase 6: Internal Cleanup

Only after the previous phases pass:

- rename internal Hana runtime path modules
- rename Hana-specific interfaces with deprecated aliases
- update tests from Hana naming to LearnOS naming
- keep compatibility tests for legacy names

## Verification Gates

Minimum gates before calling P4-core complete:

- `npm install`
- `npm run typecheck`
- `npm test`
- `npm run test:education`
- `npm run build:client`
- `npm run build:server`
- automated GUI/CDP smoke gate through `npm run smoke:education:gui`, with
  `automatedStatus` and `sourceOfTruth: automated-gui-cdp` written to
  `build/education-smoke-status.json`
- compatibility tests for old plugin manifests and old data directory

## Current Root Verification

As of 2026-06-18, the verified `learnos/` cutout has been promoted to the
repository root.

Before promotion, the cutout passed these automated gates:

- `npm install`
- `npm run typecheck`
- `npm test`
- `npm run test:education`
- `npm run build:client`
- `npm run build:server`
- Electron smoke: `desktop-launch/launch-marker.json` reached `main-loaded`

The Electron smoke used a temporary `LEARNOS_HOME` and preserved `HANA_HOME` as
a compatibility alias for the spawned server. It is now historical baseline
evidence; the current repeatable GUI evidence is `npm run smoke:education:gui`
with automated status written to `build/education-smoke-status.json`.

After the runtime-home, first-run, branding, and locale cleanup pass, the P4
core contract now also includes:

- isolated runtime home preparation through `npm run smoke:education`
- automated GUI/CDP onboarding smoke through `npm run smoke:education:gui`
- first-run default workspace seeding under `learnos/LearnOS`, with legacy
  `hanako` repair coverage
- visible LearnOS identity coverage for onboarding, splash, mobile shell, and
  locale product labels
- RC generation that treats `automatedStatus` from the GUI smoke status file as
  release verification evidence while still preserving the manual teaching
  checklist for deeper workflow sign-off

Post-promotion verification, retired content, compatibility carryovers, and
suspended issues are tracked in:
`docs/learnos-program/p4-independence/p4-root-promotion-report.md`.

## Remaining Completion Gates

P4-core should not be called fully complete until these are closed:

- full manual teaching workflow smoke beyond onboarding
- installer/signing/publish metadata decision for the LearnOS release target
- packaged server/CLI wrapper identity now emits `learnos`/`learnos-server`
  primary entries and keeps `hana`/`hana-server` aliases; desktop packaged
  launch and Windows install self-check are LearnOS-first with Hana fallback,
  and the remaining work is a full installer/signing/publish run
- final documentation pass for README, plugin docs, diagnostics, and
  launch/update/installer copy
