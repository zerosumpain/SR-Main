#!/usr/bin/env bash
# The *.integration.test.ts files, against a real Postgres.
#
# The merge gate excluded these until 2026-12-22 and only the nightly ran them.
# Five of them then failed every nightly for at least three weeks before anyone
# noticed. Together they take seconds of test time, so pull requests run them.
#
# A file whose real dependency is absent (a live model key, say) skips itself.
#
# --no-file-parallelism: they share one database, and some scan whole tables, so
# another file writing at the same moment changes what they see. This job gates
# merges, and a gate must give the same answer twice.
#
# Same liveness assertion as gate-test-shard.sh: vitest can exit 0 having
# executed nothing.
set -uo pipefail

ROOT="$(cd "$(dirname "${BASH_SOURCE[0]}")/.." && pwd)"
cd "$ROOT"

: "${DATABASE_URL:?gate-integration.sh writes to this database; point it at a disposable one}"

LOG="$(mktemp)"
trap 'rm -f "$LOG"' EXIT

NODE_OPTIONS=--max-old-space-size=4096 npx --no-install vitest run \
  --exclude '**/node_modules/**' \
  --passWithNoTests=false \
  --no-file-parallelism \
  .integration.test.ts 2>&1 | tee "$LOG"
EC=${PIPESTATUS[0]}

if ! grep -q 'Test Files' "$LOG"; then
  echo "ERROR: vitest printed no 'Test Files' summary — it did not run to completion." >&2
  EC=1
fi

if [ "$EC" -ne 0 ]; then
  echo "==> INTEGRATION TESTS FAILED (exit ${EC})" >&2
  exit 1
fi

echo "==> integration tests passed"
