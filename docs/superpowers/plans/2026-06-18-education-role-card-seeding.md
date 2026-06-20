# Education Role Card Seeding Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Seed the seven bundled education role templates as normal Settings agent cards while removing the duplicate template display from the education workbench.

**Architecture:** Add a first-run seeding helper that copies `plugins/education-core/agent-templates/*` into the user's `agents/` directory as ordinary agents, without avatars and without overwriting existing or deleted agents. Maintain `preferences.agentOrder` so the existing first three teacher yuan cards stay before the new education roles, then remove the workbench-only role template UI/fetch path.

**Tech Stack:** TypeScript/Node first-run bootstrap, YAML agent configs, Hono plugin page assets, Vitest/JSDOM tests.

---

### Task 1: First-Run Education Agent Seeds

**Files:**
- Modify: `core/first-run.ts`
- Test: `tests/first-run-default-workspace.test.ts`

- [ ] **Step 1: Write failing tests**

Add tests that create a fake `productDir` and sibling `plugins/education-core/agent-templates`, then assert:
- `ensureFirstRun()` creates `agents/education-yan`, `education-heng`, `education-lan`, `education-qi`, `education-zhou`, `education-deng`, `education-yu`.
- each seeded agent contains `config.yaml`, `identity.md`, `ishiki.md`, `public-ishiki.md`, `description.md`, and `pinned.md` when present in the template.
- `avatars/` exists but contains no avatar images.
- `preferences.json.agentOrder` begins with the existing first teacher ids when present, then the seven seeded education ids.
- a deleted/tombstoned education agent is not recreated.

Run: `npx.cmd vitest run tests/first-run-default-workspace.test.ts`
Expected: FAIL until the helper exists.

- [ ] **Step 2: Implement the seed helper**

In `core/first-run.ts`, add constants for:
- first teacher priority: `learnos`, `hanako`, `butter`, `ming`
- education role seeds: `education-yan`, `education-heng`, `education-lan`, `education-qi`, `education-zhou`, `education-deng`, `education-yu`

Resolve the template root as `path.join(productDir, "..", "plugins", "education-core", "agent-templates")`. For each template directory:
- skip if source missing
- skip if target agent dir already has `config.yaml`
- skip if target contains `.deleted-agent.json`
- create standard directories `memory`, `sessions`, `avatars`, `desk`
- copy the six role card files that exist
- ensure `pinned.md` exists

- [ ] **Step 3: Preserve card order**

When writing or updating preferences, merge `agentOrder` as:
1. existing priority teacher ids that exist as valid agents
2. existing user order entries, preserving relative order
3. new education ids that exist as valid agents
4. any remaining valid agent ids

Do not change `primaryAgent` except for the existing first-run default behavior.

- [ ] **Step 4: Verify**

Run: `npx.cmd vitest run tests/first-run-default-workspace.test.ts`
Expected: PASS.

### Task 2: Remove Education Page Template Display

**Files:**
- Modify: `plugins/education-core/routes/page.ts`
- Modify: `plugins/education-core/assets/education-page.js`
- Modify: `plugins/education-core/assets/education-page.css`
- Test: `tests/education-core-page-dom.test.ts`
- Test: `tests/learnos-page-dom.test.ts`
- Test: `tests/learnos-course-page-dom.test.ts`
- Test: `tests/education-core-plugin.test.ts`

- [ ] **Step 1: Write failing expectations**

Update tests so the education page no longer expects:
- `角色模板`
- `education-panel-teachers`
- `education-teachers-section`
- `education-open-teacher-folder`
- frontend fetches to `/teacher-templates`

Keep backend route tests for `/teacher-templates` only if they assert packaged compatibility of template files; the page must not consume it.

- [ ] **Step 2: Remove HTML tab and panel**

Delete the role template tab and `education-panel-teachers` article from `plugins/education-core/routes/page.ts`. Keep the `education-suggested-teacher` select in controls.

- [ ] **Step 3: Remove JS rendering/fetch/binding**

Delete `TEACHER_CARDS`, `teacherTemplateRoot`, `renderTeacherTemplateCards`, `renderTeachers`, `bindTeacherActions`, the `/teacher-templates` entry from `refreshData()`, and `setSection("education-teachers-section", ...)`. Remove the call to `bindTeacherActions()` in `main()`.

- [ ] **Step 4: Remove CSS for template cards**

Remove `.education-teacher-grid`, `.education-teacher-card*`, and the shared `.education-teacher-card p` selector. Keep event and memory grid styles intact.

- [ ] **Step 5: Verify page tests**

Run: `npx.cmd vitest run tests/education-core-page-dom.test.ts tests/learnos-page-dom.test.ts tests/learnos-course-page-dom.test.ts tests/education-core-plugin.test.ts`
Expected: PASS.

### Task 3: Final Verification

**Files:**
- Verify all modified files.

- [ ] **Step 1: Run targeted tests**

Run: `npx.cmd vitest run tests/first-run-default-workspace.test.ts tests/education-core-page-dom.test.ts tests/learnos-page-dom.test.ts tests/learnos-course-page-dom.test.ts tests/education-core-plugin.test.ts`
Expected: PASS.

- [ ] **Step 2: Inspect worktree**

Run: `git status --short`
Expected: only intended files changed by this task plus pre-existing unrelated dirty files.
