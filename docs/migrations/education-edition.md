# LearnOS Migration Notes

This file replaces the old education-edition migration note in the promoted
LearnOS root.

The project direction is no longer "Hana education edition." The current
direction is LearnOS as an independent product with Hana compatibility.

## Current State

- The main teaching implementation still lives in `plugins/education-core/`.
- The runtime still contains Hana-named paths and APIs.
- The package metadata now uses LearnOS product identity, with old Hana naming
  retained only where compatibility or publish-target work is still pending.
- Existing plugin and data compatibility must be preserved during migration.

## Target State

- Product name: LearnOS
- Data root: `.learnos`
- Environment variable: `LEARNOS_HOME`
- CLI: `learnos`
- Teaching core: LearnOS core / LearnOS teaching core
- Legacy compatibility: `HANA_HOME`, `.hanako`, `hana`, `education-core`

## Migration Rules

1. New installs should prefer LearnOS names.
2. Existing Hana data must not be deleted automatically.
3. Legacy plugin ids should resolve through compatibility aliases.
4. User-facing docs and app surfaces should describe LearnOS first.
5. HanaAgent, OpenHanako, and MyTeacher references belong in attribution or
   compatibility documentation.

## Source Of Truth

Use these documents for the current migration:

- `docs/learnos-program/architecture/source-map.md`
- `docs/learnos-program/architecture/dependency-map.md`
- `docs/learnos-program/p4-independence/p4-core-plan.md`
- `docs/learnos-program/p4-independence/p4-root-promotion-report.md`
- `docs/learnos-program/p4-independence/plugin-compatibility.md`
- `docs/learnos-program/legacy/hana-myteacher-cutover.md`
