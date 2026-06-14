# Education Edition release candidate

Generated: 2026-06-14T13:40:08.758Z

## Scope
- Variant: education edition on top of the openhanako monolith.
- Packaging baseline: keep the existing electron-builder flow and call `npm run dist:win` after release checks.
- Manual verification entry: run `npm run dev:renderer` first, then `npm run start:vite` for the education mainline smoke pass.

## Required references
- Migration guide: `docs/migrations/education-edition.md`
- Smoke checklist: `docs/testing/education-smoke-checklist.md`
- Layered test matrix: `npm run test:education`
- Smoke helper: `npm run smoke:education`

## Gate
1. Run `npm run test:education`.
2. Run `npm run smoke:education` to generate the manual verification template.
3. Run `npm run dev:renderer` and keep it alive.
4. Run `npm run start:vite` and execute the smoke checklist.
5. Update the smoke status file with evidence before packaging sign-off.
6. If Windows packaging is needed, run `npm run dist:win:education`.

## manual verification status
- Status: not-run
- Source: manual-checklist
- Evidence file: `build/education-smoke-status.json`
- Current note: local Electron manual verification is not-run until the status file is updated with run results.

## known limitations
- This release candidate assumes the education workflow stays inside `plugins/education-core/` and does not repackage a separate product skeleton.
- The smoke pass is prepared around `dev:renderer` plus `start:vite`; it does not replace full installer-level manual validation on every target OS.
- `dist:win:education` reuses the current `dist:win` chain, so signing, notarization, and store-specific release steps still depend on the existing packaging environment.

