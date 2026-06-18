# LearnOS Workspace Test Plan

This plan keeps the old `education` test entry points usable while the promoted
root is migrated to LearnOS naming.

## Scope

The workspace must protect these behaviors:

- learner profile projection
- learning path planning
- assessment generation and feedback
- resource-pack orchestration
- sidecar state and event projection
- LearnOS control-loop policy gates
- course knowledge indexing
- plugin compatibility for the legacy `education-core` id

## Automated Gates

Run from the repository root:

```powershell
npm run typecheck
npm test
npm run test:education
```

Expected result: all commands pass before a P4-core migration step is accepted.

## Manual Gates

Run:

```powershell
npm run dev:renderer
npm run start:vite
```

Then follow `docs/testing/education-smoke-checklist.md`.

## Compatibility Gates

The following must keep working until a replacement is implemented and tested:

- `plugins/education-core/manifest.json`
- old education route paths
- old Hana plugin manifest fields
- `HANA_HOME` and `.hanako` as legacy data inputs
- `hana` CLI alias once the `learnos` CLI is added

## P4-Core Additions

Before marking P4-core complete, add tests for:

- `.learnos` default data directory
- `.hanako` migration detection
- `LEARNOS_HOME` overriding default data location
- `HANA_HOME` compatibility fallback
- `learnos-core` resolving to the teaching core
- `education-core` resolving as a legacy alias
