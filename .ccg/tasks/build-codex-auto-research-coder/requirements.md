# Requirements

## Goal

Create and install one Codex-native skill that combines the useful mechanisms from local `Deli_AutoResearch` and Claude's `Deli_AutoCode` without copying Claude-only or unsafe behavior.

## Sources

- `C:/Users/Tsung-long lee/Desktop/autoresearch.md` (identical to `F:/claude-workspace/260705think1/autoresearch.md`)
- `C:/Users/Tsung-long lee/.claude/skills/deli-autocode/SKILL.md` (identical to `F:/claude-workspace/260705think1/autocode.md`)
- `F:/Antigravity-Workspace/.autocode/learnos-lint-zero/` as a concrete run artifact

## Deliverable

- Skill name: `codex-auto-research-code`
- Install target: `C:/Users/Tsung-long lee/.codex/skills/codex-auto-research-code`
- Required files:
  - `SKILL.md`
  - `agents/openai.yaml`
  - concise mode-specific references
  - a dependency-free Python bootstrap script for resumable task state

## Required behavior

1. Select research mode for open-ended evidence work and code mode for tasks with an honest objective verifier.
2. Preserve file-based state, fresh-worker context, direction diversity, stall detection, structural pivots, independent review, and anti-Goodhart checks.
3. In code mode, define edit zone, frozen zone, metric, gates, budget, and forbidden shortcuts before iteration.
4. Protect the user's dirty worktree; use isolated branches/worktrees and never require `git reset --hard` or `git clean`.
5. Treat autonomy as autonomy within the user's authorization. Never bypass approvals, publish externally, create OS schedulers, or claim durable background execution without explicit authority and a supported product mechanism.
6. Support safe reconstruction after callbacks/context loss from persisted state.
7. Keep the main skill concise and route mode details through one-level references.

## Validation

- Run `quick_validate.py` successfully.
- Run the bootstrap script for both modes in temporary directories.
- Verify initialization is non-destructive and refuses an existing task directory.
- Independently forward-test realistic research and coding prompts with fresh Codex subagents.
- Perform an independent review of the final installed files and confirm byte-for-byte equality with the validated staging copy.

## Constraints

- Do not send local skill contents to external model backends; the attempted CCG dual-model analysis was blocked by security review.
- Do not modify the LearnOS product code or unrelated user changes.
- Do not install extra plugins or dependencies.

