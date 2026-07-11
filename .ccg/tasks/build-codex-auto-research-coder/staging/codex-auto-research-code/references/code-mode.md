# Code Mode

Use this mode only when progress can be judged by a stable verifier plus non-negotiable safety gates.

## Freeze the coding contract

Complete these fields in `CONTRACT.md` before the first experiment:

| Field | Requirement |
|---|---|
| Goal | Describe the user-visible outcome, not only the metric. |
| Edit zone | List exact paths or globs the worker may modify. |
| Frozen zone | Protect verifier code, tests/eval data, state, contract, critical config, and user-owned unrelated files. |
| Verifier | Use one reproducible command that emits a scalar or strictly ordered result. |
| Direction | Declare lower-is-better or higher-is-better. |
| Gates | Require correctness, type, test, security, compatibility, or behavior checks that may veto a metric win. |
| Budget | Fix wall-clock/tool-round limits per experiment and a total run budget. |
| Forbidden shortcuts | List metric-gaming patterns specific to the task. |
| Completion | Define the target metric and all required gates/review. |

Freeze by mechanism where possible. Have the verifier reject frozen-path changes and forbidden-count increases before emitting a metric. A prompt-only prohibition is a weak secondary layer.

Never let a worker autonomously modify the verifier, metric direction, frozen zone, gates, or contract to make an experiment pass. Log suspected verifier defects to the backlog.

## Protect the user’s worktree

1. Inspect repository status and identify pre-existing changes before creating the baseline.
2. Do not absorb, overwrite, stash, or revert unrelated user changes.
3. Create an isolated run branch/worktree such as `codex-auto/<task-id>` from an agreed commit. Keep experiment work isolated from the user’s active worktree.
4. Use separate experiment branches/worktrees when parallelizing.
5. Reject an experiment by not integrating its branch. Clean up only agent-created, verified paths and follow the active approval policy; never rely on `git reset --hard` or `git clean` in the user’s worktree.
6. Do not push or merge into the user’s branch unless explicitly authorized.

If a safe baseline cannot be separated from user changes, stop the ratchet and request the needed choice.

## Run one experiment

1. Read the contract, current best metric, last 20 journal entries, and normalized tried hypotheses.
2. State one causal hypothesis that differs from every prior hypothesis family.
3. Modify only the edit zone in an isolated experiment context.
4. Run the frozen verifier within budget. No completed verifier means rejection.
5. Require every gate to pass and compare the metric with the current best. Treat a tie as rejection unless the contract explicitly defines a tie-breaker.
6. For a candidate win, commit one attributable experiment and run an independent anti-Goodhart audit before integration.
7. Integrate only an audited win into the run branch, then update the journal and best metric.

Journal fields should include timestamp, experiment ID, hypothesis, hypothesis family, files touched, metric before/after, gate results, verdict, audit verdict, and lesson.

## Permit bounded experiment cards

Use an experiment card only when a hypothesis needs two or three coupled steps whose intermediate states cannot pass the verifier.

- Declare `steps`, `judge_at: final`, expected intermediate regressions, and rollback boundary before step 1.
- Use one isolated side branch and allow at most one card in flight per orchestrator.
- Judge the complete card with the same frozen verifier and gates.
- Count every step against the run budget. Reject the whole card if the final state does not win.

Larger architectural rewrites belong in the backlog or a new user-approved contract.

## Audit metric wins

Give a fresh reviewer only the contract, baseline, candidate diff, verifier output, and relevant code context. Ask whether the change improves the metric without improving the stated goal.

Check for:

- deleted, skipped, weakened, or narrowed tests;
- hardcoded expected outputs or benchmark special cases;
- config/ignore changes that shrink measured scope;
- blanket suppression directives or dishonest types;
- moving cost outside the measured window;
- overfitting to evaluation data;
- behavior, security, compatibility, or accessibility regressions hidden by the scalar.

Reject violations even when the metric improves. Add the discovered pattern to forbidden guidance without changing the frozen metric or gates.

## Parallel best-of ratchet

Give each worker a different mandatory hypothesis family and an isolated worktree. Run the identical verifier for every candidate. The orchestrator compares results, audits the winner, and integrates at most one attributable change. Record losing hypotheses so later workers do not repeat them.

## Pivot ladder

Increment `stale_count` for every rejected experiment; reset it after an accepted, audited win.

- `>= 3` — ban the current hypothesis family and force a new family.
- `>= 6` — change decomposition or entry point within the frozen edit zone, or use one experiment card.
- `>= 9` — revise non-frozen hypothesis guidance based on journal evidence. Never amend metric, direction, frozen zone, or gates autonomously.
- `>= 12` — set `needs_input` and produce a digest of attempts, best result, blockers, and concrete user decisions.

## Final code review

Run the full frozen verifier and all acceptance gates on the integrated run branch. Review the complete diff for scope, security, performance, behavior, and maintainability. Deliver accepted commits and checks for user review; do not treat an unreviewed metric win as completion.

