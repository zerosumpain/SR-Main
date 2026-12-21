#!/usr/bin/env bash
# Refuse to START a release the disk cannot hold.
#
# A release needs ~7G in flight on the VPS: the source checkout, the broker
# workspace and the preview copy each carry a node_modules. On 2026-12-21 one took
# the 150G disk from 93% to 97% mid-run. At 0 bytes Postgres crash-loops and the
# whole site goes down (2026-09-09, 2026-09-29), so stopping here, with production
# untouched, is the cheap failure.
#
# To ship a fix past it deliberately, free space or run with MIN_FREE_GB lowered.
set -euo pipefail

MIN_FREE_GB="${MIN_FREE_GB:-15}"
CHECK_PATH="${1:-${VPS_DIR:-/opt/strange-rambling-svelte}}"

AVAIL_GB="$(df -BG --output=avail "$CHECK_PATH" | tail -1 | tr -dc '0-9')"
[ -n "$AVAIL_GB" ] || { echo "::error::could not read free space for $CHECK_PATH" >&2; exit 1; }

if [ "$AVAIL_GB" -lt "$MIN_FREE_GB" ]; then
  echo "::error::only ${AVAIL_GB}G free on the VPS and a release needs ${MIN_FREE_GB}G. Nothing was deployed and production is unchanged." >&2
  echo "Free space (start with: sudo systemctl start vps-workspace-cleanup vps-image-retention), then re-run this job." >&2
  exit 1
fi
echo "Disk: ${AVAIL_GB}G free (a release needs ${MIN_FREE_GB}G)."
