# LearnOS Dependency Map

LearnOS cannot be cut out as only `plugins/education-core`.

The teaching experience depends on the desktop shell, local server, agent
runtime, plugin runtime, memory/conversation layer, model providers, files,
workflow, and test/build infrastructure.

## Runtime Dependency Layers

1. Desktop shell
   - `desktop/`
   - launches the renderer, preload, local server, updater, native helpers, and
     file watching.

2. Local server
   - `server/`
   - exposes routes used by the desktop app and plugin routes.

3. Shared runtime
   - `shared/`
   - holds runtime paths, product profiles, protocol constants, and common
     capability metadata.

4. Agent foundation
   - `lib/agents`, `lib/conversations`, `lib/memory`, `lib/workflow`,
     `lib/tools`, `lib/llm`, `lib/providers`, `core/`
   - provides the base AI-agent system LearnOS currently builds on.

5. Plugin foundation
   - `packages/plugin-*`, `lib/skills`, `lib/skill-bundles`,
     `lib/extensions`
   - loads and runs `education-core` and future LearnOS modules.

6. LearnOS teaching core
   - `plugins/education-core`
   - contains current student profile, learning path, assessment, resource
     pack, sidecar, course knowledge, and LearnOS control-loop behavior.

7. Verification layer
   - `tests/`, `scripts/test-education-matrix.mjs`, `vitest.config.js`
   - protects the migration from turning into a rename-only rewrite.

## Identity Dependencies To Untangle

The following names are still runtime-coupled and must be migrated carefully:

- package name: `hanako`
- CLI binary: `hana`
- app id: `com.hanako.app`
- product name: `HanaAgent`
- data dir/env var: `.hanako`, `HANA_HOME`
- runtime paths: `shared/hana-runtime-paths.*`
- plugin docs: Hana plugin terminology
- updater/release target: `openhanako`
- default agent/yuan names: `hanako`

## Recommended Migration Order

1. Add a LearnOS product identity layer while keeping Hana aliases.
2. Add LearnOS data paths and migrate from `.hanako` without deleting old data.
3. Add `learnos` CLI while keeping `hana` as a compatibility alias.
4. Rename visible product/package/build metadata.
5. Promote `education-core` to LearnOS core naming while keeping old plugin id
   as an alias.
6. Rewrite user-facing docs and About/Credits attribution.
7. Rename internal Hana symbols only after tests cover the compatibility layer.

