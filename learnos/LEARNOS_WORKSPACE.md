# LearnOS Workspace Cutout

This directory is a non-destructive LearnOS cutout from the current workspace.

It intentionally keeps the original project untouched while collecting the
source, configuration, tests, release scripts, and planning documents needed to
turn LearnOS into an independent product line.

## Current Status

- Cutout mode: non-destructive copy.
- Original workspace remains the source of truth until this directory can build,
  test, and run on its own.
- `plugins/education-core` is currently copied as-is. It is the main LearnOS
  teaching implementation today, but it still carries the old "education plugin"
  identity.
- HanaAgent, OpenHanako, MyTeacher, `HANA_HOME`, `.hanako`, and `hana` CLI names
  are treated as legacy/upstream compatibility concerns inside this cutout.

## What Was Brought Out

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

## What Was Deliberately Not Brought Out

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
6. `docs/learnos-program/legacy/hana-myteacher-cutover.md`

## Migration Principle

Do not perform a blind global rename.

LearnOS independence should happen by adding a product identity layer,
migrating data paths safely, preserving old plugin and protocol compatibility,
then gradually renaming internal modules once behavior is protected by tests.

