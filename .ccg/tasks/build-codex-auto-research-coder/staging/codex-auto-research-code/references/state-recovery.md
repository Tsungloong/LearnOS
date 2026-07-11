# State, Continuation, and Recovery

Read this reference for work expected to exceed the current context/session and whenever resuming after a callback or failure.

## State layout

The bootstrap script creates:

```text
<workspace>/.codex/auto/<task-id>/
├── CONTRACT.md
├── RESULT.md
├── prompts/
│   ├── worker.md
│   └── reviewer.md
└── state/
    ├── progress.json
    ├── journal.jsonl
    ├── hypotheses_tried.json
    ├── backlog.jsonl
    └── evidence.jsonl | audits.jsonl
```

Treat `CONTRACT.md` as the frozen run definition, `progress.json` as the current checkpoint, and append-only JSONL files as the event history.

## Enforce single-writer state

- Let only the root orchestrator update shared state.
- Have workers and reviewers return structured results instead of writing JSONL files.
- Serialize parallel results after all workers finish or at explicit collection boundaries.
- Write JSON using UTF-8, one complete object per line, and never store secrets.
- Record decisions and failures as well as successes so a new context does not repeat them.

## Reconstruct on every callback

Perform these actions in order:

1. Update `progress.json.last_seen` and `updated_at`.
2. Read the contract, progress checkpoint, last 20 journal entries, tried hypotheses, and relevant backlog.
3. Verify the workspace, repository status, branch/worktree, and any platform-reported worker or job IDs.
4. Inspect artifacts before assuming the previous command, worker, commit, or source check succeeded.
5. Reconcile incomplete work into one of: retry safely, reject and record, collect a completed result, or request a material decision.
6. Resume from the next safe iteration with fresh worker context.

Do not use conversation resume as the only source of truth.

## Use durability only when supported

- If the user explicitly requests persistent completion and the Codex surface exposes goals, create or use that goal according to the active goal rules.
- Use product-provided wait or recurring-monitoring mechanisms for supported jobs.
- Do not create Task Scheduler entries, cron jobs, resident shells, hidden background agents, or startup services as an ordinary consequence of this skill.
- Do not use long blocking sleeps as a watchdog. Poll bounded jobs at useful intervals while continuing to communicate at the required cadence.
- When no durable mechanism exists, checkpoint state, set `paused`, and return the exact resume path and next action. Never imply the run is still active.

## Status values

Use these statuses consistently:

- `initialized` — scaffold exists; contract or baseline is incomplete.
- `running` — contract is valid and an iteration may proceed.
- `paused` — safely checkpointed without a blocker; continuation is not currently active.
- `needs_input` — a material choice or new authority is required.
- `complete` — all contract criteria and independent review passed.
- `failed` — the run cannot continue safely and no useful in-scope alternative remains.

Never use `complete` merely because the budget or context is nearly exhausted.

## Recover from external failures

- Record command, error class, timestamp, retry count, and whether partial external state may exist.
- Re-check idempotently before retrying submissions, downloads, or remote jobs.
- Stop retrying authentication, permission, billing, license, or policy failures without a new user decision.
- Preserve a compact blocker report and next safe action in `RESULT.md`.

