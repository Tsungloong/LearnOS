---
name: codex-auto-research-code
description: Run resumable, evidence-driven long-horizon research and objective-metric coding loops with file-backed state, fresh subagents, stall pivots, independent review, and safe experiment isolation. Use when the user explicitly asks for auto research, autonomous or iterative deep research, Auto Coder/AutoCode, unattended code optimization, repeated fixing or migration, or invokes $codex-auto-research-code. Do not use for ordinary one-pass research or coding unless the user asks for this workflow.
---

# Codex Auto Research & Code

Run bounded autonomous work as a sequence of independently judged iterations. Persist enough state to reconstruct the task after context loss, but never claim durability the current Codex surface does not provide.

## Apply authority before autonomy

- Follow all system, developer, user, sandbox, and approval rules. This skill never expands authority.
- Interpret “autonomous” as “make reversible in-scope decisions without needless questions.” Ask when a choice changes the goal, success definition, allowed scope, external impact, or destructive risk.
- Never push, merge, deploy, publish, notify third parties, weaken a verifier, alter protected data, or create an OS scheduler/resident process unless the user explicitly authorizes that action.
- Never claim a loop, watchdog, or worker will survive the current session unless a supported product mechanism actually guarantees it.
- Keep secrets, credentials, private source contents, and raw prompts out of state files. Record references or redacted summaries instead.
- Preserve unrelated user changes. Do not use `git reset --hard`, `git clean`, or destructive rollback in the user’s active worktree.

## Select the mode

Choose one mode before bootstrapping:

- **Research mode** — use for open-ended questions whose progress is judged by evidence coverage, source quality, contradiction resolution, and reduced uncertainty. Read [references/research-mode.md](references/research-mode.md).
- **Code mode** — use only when the goal has an honest, stable verifier and a scalar or strictly ordered result. Read [references/code-mode.md](references/code-mode.md).
- **Hybrid work** — run research mode first, then start a new code-mode run after defining and freezing the coding contract. Do not silently convert research findings into a coding metric.

If choosing a code metric would materially redefine success, perform a short diagnostic pass, propose the contract, and obtain the user’s decision before starting unattended iterations.

## Bootstrap persistent state

Use an available Python 3 interpreter to initialize a task:

```text
python <skill-dir>/scripts/init_task.py --mode research|code --task-id <kebab-case-id> --workspace <path> --goal "<goal>"
```

The script creates `<workspace>/.codex/auto/<task-id>` and refuses to overwrite an existing task. Use `--state-root` only when the project already has a different task-state convention.

Then:

1. Complete every required field in `CONTRACT.md` before iteration 1.
2. Keep the state directory untracked unless the user asks to version it.
3. In code mode, inspect `git status`, identify unrelated changes, and establish an isolated run branch/worktree from an agreed baseline.
4. Set `state/progress.json.status` to `running` only after the contract, baseline, budget, and completion criteria are valid.

For work expected to outlive the current context, or when resuming after a callback, also read [references/state-recovery.md](references/state-recovery.md).

## Run the ratchet loop

Use the root agent as orchestrator and sole state writer. A worker or reviewer must return raw results to the orchestrator and must not append state directly.

For each iteration:

1. Update `last_seen`, then read `CONTRACT.md`, `progress.json`, recent journal entries, tried hypotheses, and relevant backlog items.
2. Choose one direction or hypothesis that is meaningfully different from every tried entry. Record why it is new.
3. Launch a fresh worker with only curated task context. When subagents are available, use a fresh-context worker rather than resuming an accumulated worker conversation.
4. Bound the worker by a concrete deliverable, file/source scope, validation method, time or round budget, and stop condition.
5. Collect artifacts. Do not trust the worker’s self-rating.
6. Judge outside the worker: verify sources in research mode; run the frozen verifier and gates in code mode.
7. Launch an independent reviewer for evidence-chain or anti-Goodhart review when the iteration appears acceptable.
8. Have the orchestrator serialize journal, evidence/audit, hypotheses, backlog, and progress updates.
9. Accept only verified progress. Reject failed, tied, unverifiable, out-of-scope, or metric-gaming work while preserving the lesson in the journal.
10. Continue, pivot, complete, or request a material decision according to the mode-specific rules.

Provide concise progress updates at meaningful boundaries and at any cadence required by the active Codex surface. Do not let monitoring replace actual work.

## Parallelize for diversity

- Give parallel research workers different source families, hypotheses, or adversarial roles.
- Give parallel code workers different hypothesis families and isolated worktrees/branches.
- Keep file ownership disjoint unless isolation makes overlap safe.
- Let only the orchestrator integrate results and write shared state.
- Compare candidates with the same frozen criteria. Integrate only reviewed winners; record useful rejected hypotheses to prevent repetition.

## Recover from stalls and failures

- Treat repeated duplicate evidence, rejected experiments, validation failures, or no reduction in uncertainty as staleness.
- Pivot the structure before endlessly tuning the same tactic: change source family or decomposition, challenge an assumption, narrow the target, or use a bounded multi-step experiment.
- Never autonomously change a frozen code metric, frozen zone, acceptance gate, research goal, or authorization boundary to escape a stall.
- Treat external dependency failures as explicit blocked evidence. Retry only when safe and useful; never weaken validation to make progress appear successful.
- Use supported goal, wait, or monitoring mechanisms only when the user explicitly requested persistent completion. Otherwise leave resumable state and report the exact next action.

## Complete honestly

Mark the run complete only when its contract criteria are met and independently checked. Budget exhaustion is not completion; set `paused` or `needs_input` and preserve the next safe action.

Before delivery:

1. Run final mode-specific validation and independent review.
2. Confirm no scope, frozen-zone, citation, or authorization violations.
3. Write `RESULT.md` with the outcome, evidence or accepted changes, checks, rejected approaches, residual risks, and resume information.
4. Update `progress.json` and return a concise user-facing result with the state path.

