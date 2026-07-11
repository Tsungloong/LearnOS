#!/usr/bin/env python3
"""Create non-destructive state scaffolding for a Codex autonomous task."""

from __future__ import annotations

import argparse
import json
import re
import sys
from datetime import datetime, timezone
from pathlib import Path


TASK_ID_RE = re.compile(r"^[a-z0-9]+(?:-[a-z0-9]+)*$")


def utc_now() -> str:
    return datetime.now(timezone.utc).isoformat().replace("+00:00", "Z")


def write_text(path: Path, content: str) -> None:
    normalized = content.rstrip()
    path.write_text(
        normalized + ("\n" if normalized else ""),
        encoding="utf-8",
        newline="\n",
    )


def write_json(path: Path, value: object) -> None:
    write_text(path, json.dumps(value, ensure_ascii=False, indent=2))


def contract_template(mode: str, task_id: str, goal: str, workspace: Path) -> str:
    header = f"""# Autonomous Task Contract: {task_id}

> Complete every `[REQUIRED]` field before setting the run status to `running`.
> Freeze the contract after iteration 1; material goal or authorization changes require user direction.

## Goal

{goal}

## Workspace

`{workspace.as_posix()}`
"""
    if mode == "research":
        return header + """

## Deliverable and audience

[REQUIRED]

## Subquestions

- [REQUIRED]

## Scope, exclusions, and time window

[REQUIRED]

## Evidence standard and preferred source classes

[REQUIRED]

## Completion criteria and acceptable uncertainty

[REQUIRED]

## Budget

- Per iteration: [REQUIRED]
- Total: [REQUIRED]

## Authorization boundaries

[REQUIRED: private data, connectors, downloads, and external actions]

## Initial direction families

- [REQUIRED]
"""
    return header + """

## EDIT ZONE

[REQUIRED: exact paths or globs]

## FROZEN ZONE

[REQUIRED: verifier, tests/eval data, state, contract, critical config, unrelated user files]

## VERIFIER

Command: `[REQUIRED]`

Expected scalar output: `[REQUIRED]`

## METRIC DIRECTION

[REQUIRED: lower-is-better or higher-is-better]

## ACCEPTANCE GATES

- [REQUIRED]

## BUDGET

- Per experiment: [REQUIRED]
- Total run: [REQUIRED]

## FORBIDDEN SHORTCUTS

- Modifying the verifier, frozen zone, metric, direction, or gates
- Deleting, skipping, weakening, or narrowing tests/evaluation
- Hardcoding expected outputs or special-casing benchmark inputs
- Blanket suppression directives or dishonest types
- [REQUIRED: task-specific metric-gaming risks]

## COMPLETION CRITERIA

[REQUIRED: target metric plus gates and independent review]

## Initial hypothesis families

- [REQUIRED]
"""


def worker_prompt(mode: str) -> str:
    if mode == "research":
        body = """
Return claim-level findings with source URLs or local references, source dates when relevant,
contradictory evidence, uncertainty, and what you could not verify. Do not write shared state.
"""
    else:
        body = """
Work only in the assigned isolated worktree and EDIT ZONE. Run the frozen verifier within budget.
Return the hypothesis, files touched, diff/commit reference, gate results, metric, and lesson.
Do not integrate branches or write shared state.
"""
    return f"""# Fresh Worker Brief

Read the supplied contract and curated state. Execute exactly one assigned direction or hypothesis.
Stay within the stated scope, authorization boundary, budget, and completion condition.
Do not ask routine questions; stop and report if a material authority or contract change is required.
{body.strip()}
"""


def reviewer_prompt(mode: str) -> str:
    if mode == "research":
        focus = """
Check whether every material claim is supported by the cited source, whether dates and provenance
are accurate, whether contradictory evidence was preserved, and whether the synthesis exceeds the evidence.
"""
    else:
        focus = """
Check the candidate diff against the goal, frozen contract, gates, and metric. Look for test weakening,
scope narrowing, hardcoding, suppression, evaluation overfitting, shifted costs, and hidden regressions.
"""
    return f"""# Independent Reviewer Brief

Review only the supplied contract, candidate artifacts, and necessary source/code context.
Do not modify code or shared state. Return Critical, Warning, and Info findings with evidence.
{focus.strip()}
"""


def parse_args() -> argparse.Namespace:
    parser = argparse.ArgumentParser(
        description="Initialize resumable state for codex-auto-research-code."
    )
    parser.add_argument("--mode", required=True, choices=("research", "code"))
    parser.add_argument("--task-id", required=True, help="Lowercase kebab-case task identifier")
    parser.add_argument("--workspace", default=".", help="Existing workspace directory")
    parser.add_argument(
        "--state-root",
        help="Parent directory for tasks; defaults to <workspace>/.codex/auto",
    )
    parser.add_argument("--goal", required=True, help="User-authorized task goal")
    return parser.parse_args()


def main() -> int:
    args = parse_args()
    if not TASK_ID_RE.fullmatch(args.task_id):
        print("error: --task-id must be lowercase kebab-case", file=sys.stderr)
        return 2

    workspace = Path(args.workspace).expanduser().resolve()
    if not workspace.is_dir():
        print(f"error: workspace is not a directory: {workspace}", file=sys.stderr)
        return 2

    if args.state_root:
        state_root = Path(args.state_root).expanduser()
        if not state_root.is_absolute():
            state_root = workspace / state_root
        state_root = state_root.resolve()
    else:
        state_root = workspace / ".codex" / "auto"

    target = state_root / args.task_id
    if target.exists():
        print(f"error: refusing to overwrite existing task: {target}", file=sys.stderr)
        return 2

    state_dir = target / "state"
    prompts_dir = target / "prompts"
    state_dir.mkdir(parents=True, exist_ok=False)
    prompts_dir.mkdir(parents=False, exist_ok=False)

    now = utc_now()
    progress: dict[str, object] = {
        "schema_version": 1,
        "task_id": args.task_id,
        "mode": args.mode,
        "status": "initialized",
        "iteration": 0,
        "stale_count": 0,
        "last_seen": now,
        "updated_at": now,
        "workspace": str(workspace),
        "active_workers": [],
    }
    if args.mode == "research":
        progress["progress_vector"] = {
            "subquestions_total": 0,
            "subquestions_covered": 0,
            "verified_claims": 0,
            "contradictions_open": 0,
        }
    else:
        progress.update(
            {
                "baseline_metric": None,
                "best_metric": None,
                "metric_direction": None,
                "run_branch": None,
                "baseline_commit": None,
            }
        )

    write_text(target / "CONTRACT.md", contract_template(args.mode, args.task_id, args.goal, workspace))
    write_text(
        target / "RESULT.md",
        "# Result\n\nStatus: initialized\n\n## Outcome\n\nPending.\n\n## Evidence and checks\n\nPending.\n\n## Residual risks and next action\n\nPending.",
    )
    write_text(prompts_dir / "worker.md", worker_prompt(args.mode))
    write_text(prompts_dir / "reviewer.md", reviewer_prompt(args.mode))
    write_json(state_dir / "progress.json", progress)
    write_json(state_dir / "hypotheses_tried.json", [])
    write_text(state_dir / "journal.jsonl", "")
    write_text(state_dir / "backlog.jsonl", "")
    write_text(state_dir / ("evidence.jsonl" if args.mode == "research" else "audits.jsonl"), "")

    print(json.dumps({"created": str(target), "mode": args.mode}, ensure_ascii=False))
    return 0


if __name__ == "__main__":
    raise SystemExit(main())
