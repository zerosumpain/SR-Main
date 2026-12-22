#!/usr/bin/env bash
# Refresh the generated files a change can leave behind, so CI does not fail over
# one: the design report, the Hometowns page hash and its wire fixtures.
#
# Two similar files are left alone on purpose, because re-recording them is a
# decision, not a refresh. The commands are printed at the end.
set -euo pipefail
cd "$(dirname "${BASH_SOURCE[0]}")/.."

node scripts/check-design-system.mjs --report
node scripts/hometowns/page-hash.mjs

# The fixtures name the page hash, so they are stale exactly when they do not.
# Rebuilding them replays whole fixture towns, so skip it when they already do.
PAGE_HASH="$(grep -oE '[0-9a-f]{16}' src/lib/games/hometowns/page-hash.generated.ts | head -1)"
if grep -L "$PAGE_HASH" fixtures/hometowns/*.json | grep -qv 'copy-hash.json'; then
  npx --no-install tsx scripts/hometowns/wire-fixtures.ts
  echo "Hometowns fixtures rebuilt: copy fixtures/hometowns/*.json to the app's tests too."
fi

git status --short
cat <<'NOTE'

Not touched, because each one needs a decision:
  A module shared with another app: make the same change there, then
    node scripts/record-shared-modules.mjs
  A route anyone can reach without signing in: check it should be public, then
    npm run gate:public-routes -- --write
NOTE
