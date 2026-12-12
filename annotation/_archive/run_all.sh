#!/usr/bin/env bash
cd "$(dirname "$0")"
for i in $(seq 1 60); do
  done_count=$(ls annotation/codex_label/output/chunk_*.csv 2>/dev/null | wc -l)
  echo "=== Round $i - chunks done: $done_count/229 ==="
  if [ -f annotation/codex_label/STOP ]; then echo "Codex stopped:"; cat annotation/codex_label/STOP; exit 0; fi
  codex exec --sandbox workspace-write "Continue RUN_PLAN.md from where progress_log.md ends." || { echo "codex exec failed"; exit 1; }
done
