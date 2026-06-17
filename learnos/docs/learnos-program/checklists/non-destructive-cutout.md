# Non-Destructive Cutout Checklist

## Completed In The Cutout

- [x] Created `learnos/` without deleting or moving original workspace files.
- [x] Copied root package, TypeScript, Vite, Vitest, and ESLint configuration.
- [x] Copied desktop, server, shared, core, lib, packages, scripts, tests.
- [x] Copied `plugins/education-core`.
- [x] Copied LearnOS, education, migration, testing, P0, and P1 planning docs.
- [x] Excluded `node_modules`, `.git`, `.cache`, generated dist outputs, and
  smoke log directories.
- [x] Added LearnOS program control documents.

## Not Yet Done

- [ ] Run dependency installation inside `learnos/`.
- [ ] Run typecheck inside `learnos/`.
- [ ] Run the test suite inside `learnos/`.
- [ ] Run education matrix inside `learnos/`.
- [ ] Prove Electron app can start from `learnos/`.
- [ ] Add product identity layer.
- [ ] Add `.learnos` data root and `.hanako` migration path.
- [ ] Add `learnos` CLI while keeping `hana` alias.
- [ ] Promote `education-core` naming to LearnOS core with compatibility aliases.
- [ ] Rewrite README and plugin docs around LearnOS.

## Do Not Do Yet

- [ ] Do not delete the original root files.
- [ ] Do not remove Hana compatibility names.
- [ ] Do not publish LearnOS packages before tests pass from this cutout.
- [ ] Do not assume copied build artifacts are valid for release.

