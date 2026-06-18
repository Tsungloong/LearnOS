# Non-Destructive Cutout And Root Promotion Checklist

## Completed In The Historical Cutout

- [x] Created `learnos/` without deleting or moving original workspace files.
- [x] Copied root package, TypeScript, Vite, Vitest, and ESLint configuration.
- [x] Copied desktop, server, shared, core, lib, packages, scripts, tests.
- [x] Copied `plugins/education-core`.
- [x] Copied LearnOS, education, migration, testing, P0, and P1 planning docs.
- [x] Excluded `node_modules`, `.git`, `.cache`, generated dist outputs, and
  smoke log directories.
- [x] Added LearnOS program control documents.

## Verified Before Root Promotion

- [x] Run dependency installation in the cutout.
- [x] Run typecheck in the cutout.
- [x] Run the test suite in the cutout.
- [x] Run education matrix in the cutout.
- [x] Run client build in the cutout.
- [x] Run server build in the cutout.
- [x] Prove Electron app can start from the cutout.
- [x] Add product identity layer.
- [x] Add `.learnos` data root and `.hanako` migration path.
- [x] Add `learnos` CLI while keeping `hana` alias.
- [x] Promote `education-core` naming to LearnOS core with compatibility aliases.

## Completed During Root Promotion

- [x] Promoted the verified `learnos/` source tree to the repository root.
- [x] Preserved local repository/tooling directories: `.git`, `.agents`,
  `.worktrees`, root `node_modules`, `vendor`, and `.gitignore`.
- [x] Excluded generated cutout artifacts during promotion:
  `node_modules`, `.cache`, `.tmp`, `dist-server`, and `dist-server-bundle`.
- [x] Removed the now-empty `learnos/` wrapper directory.
- [x] Recorded retired, stale, compatibility, and suspended items in
  `docs/learnos-program/p4-independence/p4-root-promotion-report.md`.

## Not Yet Done

- [ ] Rewrite README and plugin docs around LearnOS.
- [ ] Re-run and record the full post-promotion verification gates from root.

## Guardrails Still Active

- [ ] Do not remove Hana compatibility names.
- [ ] Do not publish LearnOS packages before tests pass from the promoted root.
- [ ] Do not assume copied build artifacts are valid for release.
