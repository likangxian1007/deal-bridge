#!/bin/bash
# Resume / re-run the held-out matrix (5 conditions x 3 runs, <=4 processes at once).
# usage: run-heldout.sh <worktree with v3 patch applied, .env present> <heldout-cases.jsonl> <log dir>
# Fix vs the first attempt: no `eval` (it broke on the quote in --condition=B'), arguments passed as plain words.
W=$1; CASES=$2; LOGS=$3; mkdir -p "$LOGS"
run() { label=$1; shift; L=$LOGS/$label.log; s=$(date +%s)
  ( cd "$W/server" && unset LLM_API_KEY LLM_BASE_URL LLM_MODEL PORT
    echo "start $(date -Iseconds) label=$label args=$* sha256=$(node -e 'console.log(require("crypto").createHash("sha256").update(require("fs").readFileSync(process.argv[1])).digest("hex"))' "$CASES")"
    JUDGE_MODEL=deepseek-v4-pro npx tsx scripts/eval-offline.ts --cases="$CASES" "$@" 2>&1
    echo "exit $? end $(date -Iseconds) wall $(( $(date +%s)-s ))s" ) > "$L"; }
Q=$LOGS/queue.log; echo "queue start $(date -Iseconds)" > "$Q"
for r in 1 2 3; do for spec in "B|--condition=B" "Bp|--condition=B'" "A|--condition=A" "Bnp|--condition=B --no-persona" "Bnc|--condition=B --no-context"; do
  label="${spec%%|*}-r$r"; a="${spec#*|}"
  while [ "$(jobs -rp | wc -l)" -ge 4 ]; do sleep 5; done
  echo "launch $(date -Iseconds) $label $a --judge" >> "$Q"; run "$label" $a --judge & sleep 3
done; done; wait; echo "queue end $(date -Iseconds)" >> "$Q"
