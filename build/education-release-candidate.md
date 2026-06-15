# Education Edition release candidate

Generated: 2026-06-14T15:10:33.962Z

## Scope
- Variant: education edition on top of the openhanako monolith.
- Packaging baseline: keep the existing electron-builder flow and call `npm run dist:win` after release checks.
- Manual verification entry: run `npm run dev:renderer` first, then `npm run start:vite` for the education mainline smoke pass.
- Default assistant role cards are education-oriented: Hanako is the Socratic Teacher, Butter is the Companion Teacher, Ming is the Rigorous Teacher, and Kong is shown as Yuan, the raw model role.
- Consensus baseline update: education features now target the single current user as learner (`self`), reuse HanaAgent memory for long-term profile facts, expose `profile.json` as an eight-dimension structured projection, keep assessment error patterns in both `weaknesses` and `error_patterns`, and treat generated learning materials as advisory resource suggestions rather than a standalone resource center.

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
- Status: blocked
- Source: manual-checklist
- Evidence file: `build/education-smoke-status.json`
- Current note: local Electron startup and education-core registration are verified, but the seven education business smoke steps do not yet have per-step manual evidence.

## known limitations
- This release candidate assumes the education workflow stays inside `plugins/education-core/` and does not repackage a separate product skeleton.
- The smoke pass is prepared around `dev:renderer` plus `start:vite`; it does not replace full installer-level manual validation on every target OS.
- `dist:win:education` reuses the current `dist:win` chain, so signing, notarization, and store-specific release steps still depend on the existing packaging environment.
- The internal yuan key `kong` and asset `Kong.png` are intentionally retained for backward compatibility; only the user-facing role name changes to Yuan.
- Video and animation generation remain deferred; explicit requests may still be represented as script/storyboard style artifacts for a later dedicated implementation.
- Windows packaging note for this local run: the first installer artifact failed the install surface self-check because it was built before PortableGit was included. `vendor/git-portable` was then populated from local Git for Windows 2.54.0 and passed `scripts/smoke-git-portable.mjs`; the installed app was repaired locally with `resources/git` and then self-check plus server readiness passed. A replacement `dist/HanaAgent-0.312.20-Windows-x64.exe` was rebuilt with `ELECTRON_BUILDER_COMPRESSION_LEVEL=1`; `latest.yml` records size `539933617`, and `7za l` confirms `resources/git/cmd/git.exe`, `resources/git/bin/bash.exe`, `resources/server/hana-server.exe`, and `resources/app.asar` are inside the final installer.
- Manual smoke blocker: `build/education-smoke-status.json` is intentionally `blocked`, not `passed`, because the seven checklist steps have not each been executed in the UI with recorded evidence.
