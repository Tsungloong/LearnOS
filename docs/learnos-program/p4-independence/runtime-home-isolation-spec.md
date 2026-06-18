# Runtime Home Isolation Spec

Date: 2026-06-18

## Problem

P4 promotes LearnOS as a separate product while keeping Hana compatibility.
During developer smoke runs, this creates a confusing boundary:

- `LEARNOS_HOME` can correctly redirect runtime writes to a temporary LearnOS
  directory.
- `HANA_HOME`, `.hanako`, `hanakoHome`, and `agents/hanako` still exist as
  compatibility names.
- Some code paths compute or compare the default legacy `.hanako` location even
  when they do not write to it.
- First-run seeding still creates compatibility-named content inside the active
  runtime home.

This means a smoke run can appear to touch Hana even when the user's real Hana
state is not reset.

## Required Isolation Rules

- Developer verification must never use the user's real `.hanako` as the active
  runtime home unless the command explicitly says it is testing legacy import.
- GUI smoke must set both `LEARNOS_HOME` and `HANA_HOME` to the same temporary
  directory.
- GUI smoke must also isolate Electron `userData` through the temporary runtime
  home and must not reuse the production single-instance namespace.
- Legacy import from `.hanako` must require an explicit
  `LEARNOS_IMPORT_HANA_HOME=1` opt-in.
- When legacy import is not enabled, compatibility code may compute the legacy
  path for reporting, but must not read, copy, migrate, or write real `.hanako`
  content.
- Verification scripts must fail fast if the resolved runtime home equals the
  user's real `.hanako`.
- Temporary smoke homes must be cleaned only after all spawned Electron and
  server processes exit.

## Current Assessment

- The observed Electron smoke marker resolved the active runtime home to the
  repository temporary directory, not to the user's real `.hanako`.
- The remaining risk is compatibility-path access or appearance, especially
  default `.hanako` path computation and `agents/hanako` seeding inside the temp
  home.
- This is a documentation/spec blocker for routine GUI smoke automation, not
  evidence that the user's real Hana data was reset.

## Suspended Work

- Add an isolated smoke helper that asserts resolved home paths before launch.
- Rename first-run default seeded agent/content from `hanako` to a LearnOS
  default, with legacy alias coverage.
- Add tests that prove `LEARNOS_HOME` smoke does not stat, read, or write the
  user's real `.hanako` unless legacy import is explicitly enabled.
- Update launch diagnostics to label compatibility names clearly so temporary
  `agents/hanako` does not look like production Hana state.
