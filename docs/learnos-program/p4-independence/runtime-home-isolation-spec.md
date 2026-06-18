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
- `npm run smoke:education` now writes a reusable isolated smoke environment:
  `build/learnos-smoke-env.ps1` and `build/learnos-smoke-env.cmd`. Smoke
  terminals must load one of these files before starting renderer or Electron
  processes.
- Direct server startup normalizes `HANA_HOME` to the resolved LearnOS runtime
  home after legacy import resolution, so a pre-existing real legacy `HANA_HOME`
  is not leaked to later server startup code.
- A fresh GUI smoke was run with `build/learnos-smoke-env.ps1`, Vite renderer,
  and Electron remote debugging. The Electron launch marker reported
  `main-loaded` with `hanakoHome` resolved to
  `build/learnos-smoke-home`, and `server-info.json` was written inside the
  same temporary home.
- The GUI smoke verified first-run onboarding page identity, non-blank render,
  no framework overlay, no relevant console warnings/errors, and a click from
  the LearnOS welcome screen into the name step. The welcome and name steps no
  longer showed `HanaAgent` or `Hanako` as visible product text.
- `npm run smoke:education:gui` is now the repeatable GUI gate for this path. It
  prepares an isolated runtime home, starts the Vite renderer and Electron with
  a dedicated CDP port, verifies the LearnOS onboarding welcome and name steps,
  checks the launch marker runtime home, writes automated evidence to
  `build/education-smoke-status.json`, and cleans up spawned processes.
- The remaining risk is compatibility-path access or appearance, especially
  default `.hanako` path computation and launch/update/mobile surfaces that
  still need routine smoke coverage beyond the first-run onboarding path.

## Suspended Work

- Add broader tests that prove full desktop/server smoke does not stat, read, or
  write the user's real `.hanako` unless legacy import is explicitly enabled.
- Update launch diagnostics to label compatibility names clearly so temporary
  compatibility paths do not look like production Hana state.
- Extend rendered smoke beyond onboarding into mobile access and settings/update
  surfaces.
