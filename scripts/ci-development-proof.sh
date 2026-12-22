#!/usr/bin/env bash
# The expensive sandbox proof: a complete isolated site build through the live
# broker, three to five minutes long. ci-development.sh starts it as a systemd
# unit when the preview runtime changes, so it outlives the release job.
#
# It used to run inside that job, which is production's only deploy lane, on
# production's only runner. A second GitHub job would have held up the same two.
#
# Nothing is waiting on it, so it leaves its result in proof.json, and the site's
# `sandbox-proof` heartbeat activity tells the owner about a failure. The runtime
# hash is recorded only on a pass, so the next release tries again after any
# other ending.
#
# Usage (as root): ci-development-proof.sh <sha> <runtime-hash>
set -uo pipefail

ROOT="${DEVELOPMENT_ROOT:-/opt/sr-development}"
SHA="${1:?release sha}"
RUNTIME_HASH="${2:?runtime hash}"
HOLD="$ROOT/deploy-hold"

state() {
  printf '{"sha":"%s","status":"%s","at":"%s"}\n' "$SHA" "$1" "$(date -u +%Y-%m-%dT%H:%M:%SZ)" > "$ROOT/proof.json.partial"
  chmod 644 "$ROOT/proof.json.partial"
  mv -f "$ROOT/proof.json.partial" "$ROOT/proof.json"
}

# Autopilot starts no build while this runs, as when the release waited for it:
# this is already a full site build on the production box.
trap 'rm -f "$HOLD"' EXIT
touch "$HOLD"
state running

if docker compose --env-file "$ROOT/compose.env" -f "$ROOT/compose.yaml" \
  exec -T broker node /source/scripts/qa/production-development-preview.mjs "$SHA"; then
  printf '%s\n' "$RUNTIME_HASH" > "$ROOT/verified-runtime.sha256"
  state passed
else
  state failed
  exit 1
fi
