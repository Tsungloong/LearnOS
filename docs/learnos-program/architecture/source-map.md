# LearnOS Source Map

This map records why each source area exists in the promoted LearnOS root.

## Product And Build Root

- `package.json`: current package metadata, scripts, Electron Builder config,
  workspaces, CLI binary, and dependency graph. P4 now sets LearnOS product
  identity while keeping legacy Hana CLI compatibility.
- `package-lock.json`: dependency lockfile for reproducible install.
- `tsconfig*.json`, `vite.config*.js`, `vitest.config.js`,
  `eslint.config.js`: TypeScript, Vite, Vitest, and lint configuration.
- `PRODUCT.md`: current LearnOS-facing product narrative.
- `README.md`, `README_EN.md`: partially LearnOS-facing but still need a full
  public-doc pass.
- `PLUGINS.md`, `PLUGINS_EN.md`, `PLUGIN_SDK.md`: plugin documentation with
  compatibility language that still needs a LearnOS-first pass.

## Runtime Shell

- `desktop/`: Electron application shell, preload, native helpers, updater,
  file watching, and desktop assets.
- `server/`: local HTTP/server routes and utilities.
- `shared/`: cross-process runtime paths, product profile, protocol constants,
  and shared model capability metadata.

## Core Runtime

- `core/`: provider compatibility, slash commands, media, computer-use,
  workflow-adjacent foundations.
- `lib/`: larger runtime library surface including agents, conversations,
  memory, LLM providers, tools, skills, workflow, terminal, sandbox, browser,
  bridge, resources, and search.

## Plugin System

- `packages/plugin-protocol`: plugin protocol types.
- `packages/plugin-runtime`: plugin runtime implementation. It still exposes
  Hana-named interfaces and should receive compatibility aliases rather than a
  breaking rename.
- `packages/plugin-sdk`: SDK package.
- `packages/plugin-components`: shared UI/component package for plugins.

## LearnOS Teaching Core

- `plugins/education-core`: current LearnOS teaching implementation.
- `plugins/education-core/lib/learnos-control`: teaching-spec control loop,
  policy gate, review rules, event projection, and dynamic loop.
- `plugins/education-core/lib/course-knowledge`: P1 course manifest, indexing,
  source reference, and knowledge-space code.
- `plugins/education-core/routes`: education/LearnOS HTTP route surface.
- `plugins/education-core/tools`: learning-path, profile, assessment, and
  resource-pack orchestration tools.
- `plugins/education-core/agent-templates`: teacher/role templates.
- `plugins/education-core/assets`: education page UI assets.

## Plans, Specs, Reports, And Test Docs

- `docs/superpowers/specs/2026-06-17-learnos-p0-design.md`: P0 design source.
- `docs/superpowers/plans/2026-06-17-learnos-p0-implementation.md`: P0
  implementation plan.
- `docs/superpowers/reports/2026-06-17-learnos-p0-execution-report.md`: P0
  execution report.
- `docs/superpowers/plans/2026-06-17-learnos-p1-course-knowledge-space.md`:
  P1 course knowledge-space plan.
- `docs/testing/education-smoke-checklist.md`: LearnOS transition smoke
  checklist, kept at the old path so compatibility scripts and references have
  a stable bridge.
- `docs/testing/education-workspace-test-plan.md`: LearnOS workspace test plan,
  also kept at the old path during the naming transition.
- `docs/migrations/education-edition.md`: LearnOS migration note replacing the
  old education-edition direction.
- `docs/learnos-program`: current migration control room.

## Tests

- `tests/education-core-*.test.ts`: core education/LearnOS behavior tests.
- `tests/education-agent-loop.test.ts`: agent-loop behavior for education flow.
- `tests/learnos-control-*.test.ts`: LearnOS control-loop behavior.
- `tests/course-knowledge-*.test.ts`: P1 knowledge-space behavior.
- broader `tests/`: required because LearnOS still depends on the underlying
  agent, bridge, provider, memory, plugin, workflow, and desktop runtime.
