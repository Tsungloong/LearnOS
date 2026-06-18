# LearnOS Transition Smoke Checklist

This checklist replaces the old education-edition smoke checklist in the
promoted LearnOS root.

The old script names still say `education` for compatibility, but the product
direction is LearnOS.

## Before Running

- Run `npm run test:education`.
- Run `npm run smoke:education:gui` for the repeatable P4 GUI gate. It prepares
  an isolated LearnOS runtime home, starts the renderer and Electron, verifies
  the onboarding path through CDP, and writes automated evidence to
  `build/education-smoke-status.json`.
- Run `npm run smoke:education` only when the old manual smoke status template
  is still needed by compatibility scripts.

## Manual Smoke Steps

1. Open the LearnOS teaching workspace.
2. Confirm the current learner is treated as `self`.
3. Create or trigger a realistic learning signal.
4. Confirm profile projection updates without silently rewriting the long-term
   agent persona.
5. Generate a learning path and assessment.
6. Confirm assessment feedback can update weak points or error patterns.
7. Generate or preview a resource pack.
8. Confirm sidecar suggestions are gated by explicit learning intent and enough
   evidence.
9. Adopt one next-turn strategy.
10. Send the next turn and confirm the strategy is consumed once.

## Evidence

Record evidence in whichever verification artifact is active for the current
phase:

- Routine P4 GUI gate: generated `build/education-smoke-status.json` with
  `sourceOfTruth: automated-gui-cdp`
- P4 root promotion phase:
  `docs/learnos-program/p4-independence/p4-root-promotion-report.md`
- P4-core phase: `docs/learnos-program/p4-independence/p4-core-plan.md`
- Legacy compatibility phase: generated `build/education-smoke-status.json`

Do not claim a manual smoke pass from automated tests alone.

## Pass Criteria

- `npm run test:education` passes.
- `npm run smoke:education:gui` passes for the first-run/onboarding GUI path.
- Electron can open the LearnOS teaching workspace.
- The manual smoke steps above have concrete evidence.
- Legacy Hana or education-plugin names are treated as compatibility details,
  not as the product identity.
