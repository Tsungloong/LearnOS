# P4 Root Promotion Report

Date: 2026-06-18

## Migration Result

- The verified `learnos/` cutout was promoted to the repository root.
- The old wrapper directory `learnos/` was removed after its source files were
  moved up.
- Local repository and tooling state was preserved: `.git`, `.agents`,
  `.worktrees`, root `node_modules`, `vendor`, and `.gitignore`.
- Generated cutout artifacts were not promoted: `node_modules`, `.cache`,
  `.tmp`, `dist-server`, and `dist-server-bundle`.
- Root `.gitignore` remains the source of ignore policy for generated bundles,
  dist outputs, caches, logs, and local vendor/runtime artifacts.

## Retired Or Stale Content

These items are treated as old root or cutout-era content rather than current
LearnOS source of truth:

- The nested `learnos/` directory layout.
- Cutout-only status language that described the repository as a
  non-destructive copy.
- The old root `build/education-smoke-status.json` generated status file.
- The old root `plugins/.gitkeep`, now unnecessary because plugin sources are
  present.
- Old root-only reference documents not present in the verified cutout:
  - `docs/learnos-program/checklists/root-cleanup-report.md`
  - `docs/learnos-program/legacy/hana-reference/3-architecture-deep-analysis.md`
  - `docs/learnos-program/legacy/hana-reference/HanaAgent-功能全景.md`
  - `docs/learnos-program/legacy/hana-reference/教育版HanaAgent-前端设计指令分析.md`
  - `docs/superpowers/plans/2026-06-17-learnos-p4-core-independence.md`

If any of those reference documents are needed again, restore them deliberately
as archived history rather than as active P4 source material.

## Compatibility Content Intentionally Retained

- `plugins/education-core` remains the implementation directory for the LearnOS
  teaching core.
- `education-core` remains a legacy plugin id while `learnos-core` is supported
  as an alias.
- `scripts/*education*`, `smoke:education`, and `test:education` remain stable
  compatibility entry points.
- `HANA_HOME`, `.hanako`, and `hana` remain compatibility names alongside
  `LEARNOS_HOME`, `.learnos`, and `learnos`.
- Hana-named runtime modules such as `shared/hana-runtime-paths.*` remain until
  a later internal cleanup pass can rename them behind compatibility tests.
- Legacy HanaAgent/OpenHanako/MyTeacher references remain in migration and
  attribution documents where they explain compatibility or origin.

## Suspended Issues

- Public-facing docs are not fully LearnOS-first yet. `README.md`,
  `README_EN.md`, `PLUGINS.md`, `PLUGINS_EN.md`, and `PLUGIN_SDK.md` need a
  final product-documentation pass.
- Publish metadata still points at the old upstream target until a LearnOS
  release destination is chosen.
- Server distribution still emits a `hana` wrapper in some build paths; the
  final shape should make `learnos` primary and keep `hana` only as an alias.
- Installer, diagnostics, locale strings, and launch-failure copy still contain
  Hana/Hanako wording in several compatibility paths.
- Internal identifiers such as `hanakoHome` and the `hana-runtime-paths` module
  name are intentionally deferred to avoid a risky global rename before tests
  cover the full behavior surface.
- Runtime-home isolation is not strict enough for developer smoke runs. A
  temporary `LEARNOS_HOME` keeps writes out of the user's real `.hanako`, but
  compatibility code can still compute or probe legacy `.hanako` paths, and
  first-run seeding still creates `agents/hanako` inside the temporary home.
  Treat this as an isolation-spec issue before more GUI smoke runs.
- Git status is expected to be large until the root promotion is staged with
  rename detection.

## Post-Promotion Verification

Run from the promoted repository root on 2026-06-18:

- `npm run typecheck`: passed.
- `npm test`: passed after updating the LearnOS compatibility RC contract and
  fixing provider-registry reload cache invalidation for legacy API-key
  migration.
- `npm run test:education`: passed, 68 files and 749 tests.
- `npm run build:client`: passed with existing Vite bundle-size/static-script
  warnings.
- `npm run build:server`: passed with existing upstream dependency deprecation
  warnings.
- Electron smoke with temporary `LEARNOS_HOME`: reached `main-loaded`, but the
  smoke process left a temporary SQLite file locked during cleanup. Because this
  raised local Hana isolation concerns, do not treat GUI smoke as a routine gate
  again until `runtime-home-isolation-spec.md` is satisfied.

## Isolation Follow-Up

See `docs/learnos-program/p4-independence/runtime-home-isolation-spec.md`.
