#!/usr/bin/env bash
set -u

source '/c/Users/Tsung-long lee/.claude/shell-snapshots/snapshot-bash-1783688841217-vr40u1.sh' 2>/dev/null || true
cd /f/Antigravity-Workspace/LearnOS
wrapper='/c/Users/Tsung-long lee/.claude/bin/codeagent-wrapper.exe'
task='.ccg/tasks/eliminate-hana-runtime-errors-refactor'

"$wrapper" --progress --backend antigravity - "$(pwd)" \
  < "$task/analysis-antigravity.prompt" \
  > "$task/analysis-antigravity.md" \
  2> "$task/analysis-antigravity.progress.log" &
ag_pid=$!

"$wrapper" --progress --backend claude - "$(pwd)" \
  < "$task/analysis-claude.prompt" \
  > "$task/analysis-claude.md" \
  2> "$task/analysis-claude.progress.log" &
cl_pid=$!

wait "$ag_pid"
ag_status=$?
wait "$cl_pid"
cl_status=$?

printf 'antigravity=%s\nclaude=%s\n' "$ag_status" "$cl_status"
