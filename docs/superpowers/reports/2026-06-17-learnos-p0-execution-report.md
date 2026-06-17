# LearnOS P0 Execution Report

Date: 2026-06-17
Plan: `docs/superpowers/plans/2026-06-17-learnos-p0-implementation.md`

## Current Status

LearnOS P0 has been implemented as an isolated `learnos-control` layer inside `plugins/education-core`, with a visible LearnOS shell, controlled teaching loop routes, frontend projection helpers, scoped open-source attribution, and focused automated tests.

This is not a full learning platform yet. It is a reviewable P0 slice: observe a learner signal, keep profile writes bounded, gate resource offers, project teaching decisions into the UI, expose review rules, and avoid presenting the upstream app brand as the first-viewport product.

## Reality And Complexity

Overall implementation complexity: 7/10.

The core difficulty is not the amount of UI or API code. The hard part is product control: a learning app can easily become an unreviewable resource generator. The P0 boundary deliberately keeps generated resources behind evidence, repeated-confusion signals, and review rules. That aligns better with realistic education use than a flashy resource center that recommends content after one weak message.

Education background considered:

- UNESCO's 2023 guidance on generative AI in education and research emphasizes a human-centered approach, privacy, and ethical/pedagogical validation before broad classroom use: https://www.unesco.org/en/articles/guidance-generative-ai-education-and-research
- The U.S. Department of Education's May 2023 AI report frames AI in teaching and learning around human judgment, transparency, and guardrails rather than fully automated replacement: https://www.ed.gov/sites/ed/files/documents/ai-report/ai-report.pdf
- EEF's metacognition and self-regulated learning guidance supports explicit planning, monitoring, and evaluation loops, which maps well to LearnOS's observation, reflection, path, and micro-action structure: https://educationendowmentfoundation.org.uk/education-evidence/guidance-reports/metacognition

## Executed Tasks

### Task 1-3: LearnOS Control Foundation

Files:

- `plugins/education-core/lib/learnos-control/types.ts`
- `plugins/education-core/lib/learnos-control/teaching-specs.ts`
- `plugins/education-core/lib/learnos-control/policy-gate.ts`
- `plugins/education-core/lib/learnos-control/event-projection.ts`
- `plugins/education-core/lib/learnos-control/review-rules.ts`
- `tests/learnos-control-policy.test.ts`
- `tests/learnos-control-loop.test.ts`

Implemented:

- Teaching behavior registry for P0 behaviors.
- Profile write gate: single-turn evidence remains candidate; stable/confirmed writes require stronger evidence or explicit confirmation.
- Resource offer gate: weak first-turn signals do not trigger resources; repeated confusion can show two or three user choices.
- UI event projection for observation bubble, resource offer, and collaboration summary.
- Resource review rules for course source, learner fit, difficulty, hallucination risk, overload risk, and write boundary.

Verification:

```powershell
npx.cmd vitest run tests/learnos-control-policy.test.ts tests/learnos-control-loop.test.ts
```

### Task 4: Dynamic Loop And State Writer

Files:

- `plugins/education-core/lib/learnos-control/state-writer.ts`
- `plugins/education-core/lib/learnos-control/dynamic-loop.ts`
- `tests/learnos-control-loop.test.ts`

Implemented:

- `buildTurnStateEvent()` for observation and resource-gate suggestion events.
- `runLearnOSTurn()` that combines observation, profile write decision, resource offer decision, UI projection, state event, and a null workflow request.
- Explicit guarantee that repeated confusion offers resources without invoking the resource-generation workflow yet.

Verification:

```powershell
npx.cmd vitest run tests/learnos-control-loop.test.ts
```

### Task 5: LearnOS Routes

Files:

- `plugins/education-core/routes/learnos.ts`
- `tests/learnos-routes.test.ts`
- `tests/education-core-plugin.test.ts`

Implemented:

- `GET /learnos/state`
- `POST /learnos/turn`
- `POST /learnos/review`
- Plugin-manager integration assertion proving `routes/learnos.ts` is convention-loaded with the plugin, not only manually registered in a unit test.

Verification:

```powershell
npx.cmd vitest run tests/learnos-routes.test.ts
npx.cmd vitest run tests/education-core-plugin.test.ts
```

### Task 6: LearnOS Visible Shell

Files:

- `plugins/education-core/manifest.json`
- `plugins/education-core/routes/page.ts`
- `tests/learnos-page-dom.test.ts`
- `tests/education-core-plugin.test.ts`

Implemented:

- Visible product title changed to `LearnOS`.
- First viewport headline changed to `个性化学习闭环`.
- Main shell copy avoids `Hana 教育工作台`, `OpenHanako`, GitHub URL, author, and version exposure.
- Internal plugin id remains `education-core` for compatibility.

Verification:

```powershell
npx.cmd vitest run tests/learnos-page-dom.test.ts
```

### Task 7: Frontend Projection Widgets

Files:

- `plugins/education-core/assets/education-page.js`
- `plugins/education-core/assets/education-page.css`
- `tests/learnos-page-dom.test.ts`

Implemented:

- `renderLearnOSProjection()` for:
  - teaching observation
  - resource offer choices
  - collaboration summary
  - review drawer placeholder
- Test event `learnos:test-render` for deterministic DOM verification.
- Minimal CSS for LearnOS projection controls.

Verification:

```powershell
npx.cmd vitest run tests/learnos-page-dom.test.ts
```

### Task 8: Course Workspace Wording

Files:

- `plugins/education-core/assets/education-page.js`
- `plugins/education-core/assets/education-page.css`
- `tests/learnos-page-dom.test.ts`

Implemented:

- `renderLearnOSCourseWorkspace()` for course materials, notes, and source references.
- Frontend uses `笔记` and `来源引用`.
- Backend/internal naming such as `jian.md` is not exposed to the learner-facing UI.

Verification:

```powershell
npx.cmd vitest run tests/learnos-page-dom.test.ts
```

### Task 9: About/Credits Boundary

Files:

- `plugins/education-core/routes/page.ts`
- `tests/learnos-page-dom.test.ts`

Implemented:

- Bottom `关于 LearnOS` section.
- Apache 2.0 and upstream HanaAgent acknowledgement are scoped to About/Credits.
- Browser and DOM checks confirm upstream branding does not appear before About.

Verification:

```powershell
npx.cmd vitest run tests/learnos-page-dom.test.ts
```

### Task 10: Verification And Browser QA

Commands run:

```powershell
npx.cmd vitest run tests/learnos-control-policy.test.ts tests/learnos-control-loop.test.ts tests/learnos-routes.test.ts tests/learnos-page-dom.test.ts
npx.cmd vitest run tests/learnos-page-dom.test.ts tests/education-core-page-dom.test.ts tests/education-core-plugin.test.ts tests/learnos-control-policy.test.ts tests/learnos-control-loop.test.ts tests/learnos-routes.test.ts
npm.cmd run test:education
npm.cmd run typecheck
npm.cmd run build:renderer
```

Observed results:

- Focused LearnOS tests: 4 files, 16 tests passed.
- Final review targeted suite: 6 files, 23 tests passed.
- Education matrix: 68 files, 749 tests passed.
- Typecheck: passed.
- Renderer build: passed. Existing Vite warnings remain about large chunks and non-module scripts.

Browser QA:

- In-app Browser opened `http://127.0.0.1:5173/`, but the app shell showed `Server 未就绪 / 连接已断开`, so full plugin-in-app navigation could not be verified through the running app state.
- A temporary local preview server served the real `routes/page.ts`, `routes/learnos.ts`, and page assets for browser verification.
- Browser evidence:
  - `document.title` was `LearnOS`.
  - Body contained `个性化学习闭环`.
  - Chinese text rendered without mojibake.
  - Before `关于 LearnOS`, no `HanaAgent`, `OpenHanako`, GitHub URL, author, or version text was visible.
  - About contained `HanaAgent`, `Apache 2.0`, and `开源致谢`.

Limitation: the temporary preview did not serve all legacy data endpoints such as `/profile`, `/paths`, `/assessments`, `/resource-packs`, `/reflection`, and `/memory`, so data panels showed HTTP 404 in that preview. This does not invalidate the brand/boundary check, but it means full integrated visual QA should be repeated once the app server connection is healthy.

Final review corrections:

- A final subagent review found runtime-visible Hana wording in JS-rendered workbench panels and sidecar/read-model boundary strings.
- Those visible strings now use neutral LearnOS / "底层助手设定" wording while upstream attribution remains scoped to About/Credits and internal protocol names remain unchanged.
- `tests/learnos-page-dom.test.ts` now executes `education-page.js`, renders runtime workbench panels, and asserts body text does not contain `Hana`, `HanaAgent`, `OpenHanako`, or the upstream GitHub URL.
- Residual `Hana` scan matches are limited to report/test negative assertions, About/Credits attribution, internal header/protocol surfaces, agent-template provenance, and orchestration constraints.

## Files Changed

Created:

- `plugins/education-core/lib/learnos-control/types.ts`
- `plugins/education-core/lib/learnos-control/teaching-specs.ts`
- `plugins/education-core/lib/learnos-control/policy-gate.ts`
- `plugins/education-core/lib/learnos-control/event-projection.ts`
- `plugins/education-core/lib/learnos-control/review-rules.ts`
- `plugins/education-core/lib/learnos-control/state-writer.ts`
- `plugins/education-core/lib/learnos-control/dynamic-loop.ts`
- `plugins/education-core/routes/learnos.ts`
- `tests/learnos-control-policy.test.ts`
- `tests/learnos-control-loop.test.ts`
- `tests/learnos-routes.test.ts`
- `tests/learnos-page-dom.test.ts`
- `docs/superpowers/reports/2026-06-17-learnos-p0-execution-report.md`

Modified:

- `plugins/education-core/manifest.json`
- `plugins/education-core/routes/page.ts`
- `plugins/education-core/assets/education-page.js`
- `plugins/education-core/assets/education-page.css`
- `plugins/education-core/lib/education-read-model.ts`
- `plugins/education-core/lib/semantic-evaluator.ts`
- `plugins/education-core/lib/sidecar-consumption-bridge.ts`
- `plugins/education-core/routes/actions.ts`
- `plugins/education-core/routes/session-sync.ts`
- `plugins/education-core/routes/sidecar.ts`
- `tests/education-core-page-dom.test.ts`
- `tests/education-core-plugin.test.ts`

## Remaining Risks

- The P0 control loop is rule-based. It is intentionally conservative and reviewable, but it does not yet infer robust learner state from real multi-turn dialogue without existing education-core data.
- The LearnOS projection widgets are available and tested, but not yet deeply integrated into the full live workbench data lifecycle.
- Full in-app Browser QA should be repeated after the application server is connected, because the observed Vite app shell showed `Server 未就绪 / 连接已断开`.
- Resource generation remains gated and not automatically invoked. This is a product safety choice, but a demo may need explicit scripted data to show the full loop convincingly.

## Next Executable Steps

1. Add a live workbench bridge from existing profile/path/assessment data into `renderLearnOSProjection()`.
   Files: `plugins/education-core/assets/education-page.js`, `tests/learnos-page-dom.test.ts`.
   Command: `npx.cmd vitest run tests/learnos-page-dom.test.ts`.

2. Add real course source references to resource review output.
   Files: `plugins/education-core/lib/learnos-control/review-rules.ts`, `plugins/education-core/routes/learnos.ts`, `tests/learnos-control-loop.test.ts`, `tests/learnos-routes.test.ts`.
   Command: `npx.cmd vitest run tests/learnos-control-loop.test.ts tests/learnos-routes.test.ts`.

3. Build a demo seed or bootstrap flow for one university-style course scenario.
   Files: likely `plugins/education-core/routes/actions.ts`, `plugins/education-core/assets/education-page.js`, tests under `tests/education-*`.
   Command: `npm.cmd run test:education`.

4. Repeat full Browser QA with the real app server connected.
   Command: `npm.cmd run start:vite -- --remote-debugging-port=9223`.
   Browser target: the real plugin page from the app workbench, not the temporary preview server.
