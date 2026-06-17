# Education Edition release candidate

This file path is retained for compatibility while LearnOS P4-core migration is pending.

Generated: 2026-06-17T15:15:13.324Z

## Scope
- Product direction: LearnOS independent mainline.
- Compatibility baseline: keep old education helper scripts working during P4-core migration.
- Manual verification entry: run `npm run dev:renderer` first, then `npm run start:vite` for the LearnOS transition smoke pass.

## Required references
- Migration guide: `docs/migrations/education-edition.md`
- Smoke checklist: `docs/testing/education-smoke-checklist.md`
- LearnOS P4 plan: `docs/learnos-program/p4-independence/p4-core-plan.md`
- Layered test matrix: `npm run test:education`
- Smoke helper: `npm run smoke:education`

## Gate
1. Run `npm run test:education`.
2. Run `npm run smoke:education` if the legacy smoke status file is needed.
3. Run `npm run dev:renderer` and keep it alive.
4. Run `npm run start:vite` and execute the LearnOS transition smoke checklist.
5. Record manual evidence before packaging sign-off.
6. If Windows packaging is needed, run `npm run dist:win:education` until the script is renamed for LearnOS.

## manual verification status
- Status: not-run
- Source: learnos-transition-checklist
- Evidence file: `build/education-smoke-status.json`
- Current note: local Electron manual verification is not-run until the status file is updated with run results.

## known limitations
- The file path and helper script names still say `education` for compatibility.
- `plugins/education-core/` remains the implementation location until LearnOS core aliases are added.
- `dist:win:education` reuses the current `dist:win` chain until packaging scripts are renamed for LearnOS.

