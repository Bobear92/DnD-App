#!/usr/bin/env bash
# Run every backend test in parts at the same time, each on its own database (TEST_DB_SHARD in tests/conftest.py).
#   bash scripts/test-backend.sh            SHARDS=4 bash scripts/test-backend.sh
# Not twice at once: the parts would share databases.
set -euo pipefail
cd "$(dirname "$0")/../backend"
source venv/Scripts/activate 2>/dev/null || source venv/bin/activate
SHARDS="${SHARDS:-10}"
OUT="$(mktemp -d)"

pids=()
for i in $(seq 1 "$SHARDS"); do
  TEST_DB_SHARD="$i/$SHARDS" python -m pytest -q -p no:cacheprovider > "$OUT/part_$i.log" 2>&1 &
  pids+=("$!")
done
failed=0
for i in $(seq 1 "$SHARDS"); do
  if wait "${pids[$((i - 1))]}"; then tail -1 "$OUT/part_$i.log"
  else failed=1; echo "PART $i FAILED ($OUT/part_$i.log)"; tail -40 "$OUT/part_$i.log"; fi
done
exit "$failed"
