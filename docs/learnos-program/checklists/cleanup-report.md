# LearnOS Cleanup Report

## Removed From The Historical Cutout

- `build/education-release-candidate.md`
- `build/education-smoke-status.json`
- `docs/20260610-012937-mini-hanako-design/`
- `docs/education-ui-shadcn-prototypes/`
- old MyTeacher/Hana education program plans from `docs/superpowers/plans/`
- old MyTeacher/Hana education specs from `docs/superpowers/specs/`

## Retained As Legacy Reference

- `docs/learnos-program/legacy/hana-reference/`

The main copies were removed from the active `docs/superpowers` plan/spec tree
so they do not look like current LearnOS implementation plans. Reference copies
are preserved under `legacy/hana-reference` for attribution, comparison, and
compatibility analysis.

## Replaced In Place

- `docs/testing/education-smoke-checklist.md`
- `docs/testing/education-workspace-test-plan.md`
- `docs/migrations/education-edition.md`

These paths are kept because scripts and old references may still point to
them, but their contents now describe the LearnOS transition.

## Kept Intentionally

- `plugins/education-core/`
- `scripts/*education*`
- Hana-named runtime files such as `shared/hana-runtime-paths.*`
- Hana plugin docs

These are not clean product names, but they are still compatibility and runtime
dependencies. They should be migrated through P4-core rather than deleted during
workspace cleanup.

## Superseded By Root Promotion

The promoted-root status and remaining suspended issues now live in
`docs/learnos-program/p4-independence/p4-root-promotion-report.md`.
