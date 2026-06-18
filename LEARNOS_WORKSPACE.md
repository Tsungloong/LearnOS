# LearnOS Workspace Root

This repository root is now the promoted LearnOS workspace.

It was prepared through a non-destructive `learnos/` cutout first, then the
verified cutout was promoted to replace the old root on 2026-06-18.

## Current Status

- Root mode: LearnOS mainline.
- Pre-promotion verification: the `learnos/` cutout could install
  dependencies, typecheck, run the full test suite, run the education matrix,
  build client/server artifacts, and reach `main-loaded` in an Electron smoke
  run with a temporary `LEARNOS_HOME`.
- Post-promotion verification is tracked in
  `docs/learnos-program/p4-independence/p4-root-promotion-report.md`.
- `plugins/education-core` is currently copied as-is. It is the main LearnOS
  teaching implementation today, but it still carries the old "education plugin"
  identity.
- HanaAgent, OpenHanako, MyTeacher, `HANA_HOME`, `.hanako`, and `hana` CLI names
  are treated as legacy/upstream compatibility concerns inside this root.

## What Is In The Root

- Desktop shell: `desktop/`
- Server runtime: `server/`
- Shared runtime code: `shared/`
- Agent, workflow, provider, tool, memory, and media foundations: `core/`, `lib/`
- Plugin protocol/runtime/sdk/component packages: `packages/`
- LearnOS teaching implementation, currently under the legacy plugin id:
  `plugins/education-core/`
- Build, test, release, and migration scripts: `scripts/`, selected `build/`
  files
- Tests: `tests/`
- Product, plugin, migration, testing, and P0/P1 planning docs: `docs/`
- SDK examples and plugin-creator skill support used by the education matrix:
  `examples/`, `skills2set/`

## What Was Deliberately Not Promoted

- `node_modules/`
- `.git/`
- `.cache/`
- generated `dist*` outputs
- Electron renderer bundles such as `desktop/dist-renderer/`
- smoke log directories and other generated build logs

## How To Read This Directory

Start here:

1. `docs/learnos-program/README.md`
2. `docs/learnos-program/architecture/source-map.md`
3. `docs/learnos-program/architecture/dependency-map.md`
4. `docs/learnos-program/roadmap/p0-p4.md`
5. `docs/learnos-program/p4-independence/p4-core-plan.md`
6. `docs/learnos-program/p4-independence/p4-root-promotion-report.md`
7. `docs/learnos-program/legacy/hana-myteacher-cutover.md`

## Migration Principle

Do not perform a blind global rename.

LearnOS independence should happen by adding a product identity layer,
migrating data paths safely, preserving old plugin and protocol compatibility,
then gradually renaming internal modules once behavior is protected by tests.
