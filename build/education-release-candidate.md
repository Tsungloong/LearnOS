# LearnOS compatibility release candidate

Generated: 2026-06-18T15:46:15.895Z

Product direction: LearnOS independent mainline

## Scope
- Variant: LearnOS root with education compatibility entry points.
- Packaging baseline: keep the existing electron-builder flow and call `npm run dist:win` after release checks.
- Automated GUI smoke entry: run `npm run smoke:education:gui` for the isolated LearnOS onboarding smoke pass.
- Manual verification entry: run `npm run smoke:education`, load the generated environment, then run `npm run dev:renderer` and `npm run start:vite` for deeper teaching workflow checks.

## Required references
- Migration guide: `docs/migrations/education-edition.md`
- Smoke checklist: `docs/testing/education-smoke-checklist.md`
- Layered test matrix: `npm run test:education`
- Smoke helper: `npm run smoke:education`
- Automated GUI smoke: `npm run smoke:education:gui`

## Gate
1. Run `npm run test:education`.
2. Run `npm run smoke:education:gui` to execute the automated isolated GUI smoke.
3. Run `npm run smoke:education` to generate the manual verification template when deeper teaching workflow evidence is needed.
4. Run `npm run dev:renderer` and keep it alive.
5. Run `npm run start:vite` and execute the smoke checklist.
6. Confirm the status file came from the latest automated GUI smoke; add manual evidence only for deeper teaching-workflow sign-off.
7. If Windows packaging is needed, run `npm run dist:win:education`.

## verification status
- Status: passed
- Mode: automated GUI smoke
- Source: automated-gui-cdp
- Evidence file: `build/education-smoke-status.json`
- Current note: release verification is passed from automated GUI smoke. Manual checklist evidence is still required for full teaching-workflow sign-off.
- Runtime home: `D:\codex-workspace\LearnOS\build\learnos-gui-smoke-home-1781797260994-29888`
- Compatibility home: `D:\codex-workspace\LearnOS\build\learnos-gui-smoke-home-1781797260994-29888`
- Legacy import enabled: false
- Screenshot: `D:\codex-workspace\LearnOS\build\learnos-gui-smoke-artifacts\onboarding-name-step.png`
- Checks: `renderer-ready`, `electron-cdp-target`, `welcome-visible-brand`, `name-step-visible-brand`, `screenshot`, `launch-marker-home`, `real-legacy-home-unchanged`, `console-clean`

## known limitations
- This release candidate assumes the teaching workflow stays inside `plugins/education-core/` while LearnOS product identity is promoted around it.
- The smoke pass is prepared around `dev:renderer` plus `start:vite`; it does not replace full installer-level manual validation on every target OS.
- `dist:win:education` reuses the current `dist:win` chain, so signing, notarization, and store-specific release steps still depend on the existing packaging environment.

