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
- The old pre-promotion contents of `build/education-smoke-status.json`; the
  path itself remains the current smoke evidence file.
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
- Server distribution wrapper generation now emits `learnos` and
  `learnos-server` as primary entries while retaining `hana` and `hana-server`
  aliases. Desktop packaged launch and Windows install self-check now prefer
  the LearnOS server exe while retaining the Hana fallback; the remaining risk
  is a full installer, signing, and publish validation run.
- Installer, diagnostics, and launch-failure copy still contain Hana/Hanako
  wording in several compatibility paths. User-visible onboarding, splash,
  mobile shell, and locale product labels have LearnOS contract coverage.
- Internal identifiers such as `hanakoHome` and the `hana-runtime-paths` module
  name are intentionally deferred to avoid a risky global rename before tests
  cover the full behavior surface.
- Runtime-home compatibility naming is intentionally still visible in selected
  internal paths, but developer smoke runs now isolate `LEARNOS_HOME`,
  `HANA_HOME`, Electron `userData`, ports, and single-instance state inside a
  temporary LearnOS runtime home.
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
- `npm run smoke:education:gui`: passed as an automated GUI/CDP smoke gate. It
  prepared an isolated LearnOS runtime home, launched Vite and Electron on
  dedicated ports, verified LearnOS onboarding identity and render health,
  wrote `build/education-smoke-status.json` with
  `sourceOfTruth: automated-gui-cdp`, captured
  `build/learnos-gui-smoke-artifacts/onboarding-name-step.png`, and cleaned up
  the smoke home.
- Focused P4 verification after GUI smoke: `npm run typecheck` passed, and the
  LearnOS P4 contract subset passed with 67 tests across 13 files.

## Isolation Follow-Up

See `docs/learnos-program/p4-independence/runtime-home-isolation-spec.md`.

## Remaining P4 Work

- Run deeper manual teaching-workflow smoke through course/resource/reflection
  loops; automated GUI smoke currently covers first-run onboarding identity.
- Decide final LearnOS publish metadata, app id ownership, signing, and
  installer distribution targets.
- Verify the LearnOS-primary packaged server/CLI wrappers through full
  installer, signing, and publish release flows; desktop launch and install
  self-check already enforce LearnOS-first server identity with the Hana alias
  compatibility contract.
- Sweep diagnostics, launch-failure, update, and installer surfaces for
  LearnOS-first copy with compatibility wording only where needed.
