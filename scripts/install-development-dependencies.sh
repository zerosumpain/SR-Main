#!/usr/bin/env bash
# Called with a clean environment, inside the candidate development source.
#
# Reuses the tree of an earlier source when the lockfile, npm configuration and
# Node version are all the same, which is most releases. Hard links, so it costs
# seconds and almost no disk where an install costs ~25s and 1.6GB. Sharing files
# is safe because nothing edits them afterwards: the broker mounts the source
# read-only, and copies node_modules into each workspace.
#
# Otherwise installs. That path recovers only disposable npm cache space; it
# never prunes releases or runtime data.
set -euo pipefail

READY=.sr-dependencies-ready
NODE_VERSION="$(node --version)"

# Written last, so an interrupted install or copy is never mistaken for a whole
# tree. Replaced rather than written through: the copy shares its inode.
mark_ready() {
  rm -f "node_modules/$READY"
  printf '%s\n' "$NODE_VERSION" > "node_modules/$READY"
}

reuse_tree() {
  local other
  for other in ../*/; do
    [ "$other" -ef . ] && continue
    [ "$(cat "$other/node_modules/$READY" 2>/dev/null)" = "$NODE_VERSION" ] || continue
    cmp -s package-lock.json "$other/package-lock.json" || continue
    cmp -s .npmrc "$other/.npmrc" || continue
    rm -rf node_modules
    if cp -al "$other/node_modules" node_modules; then
      echo "==> Reused the dependencies of $(basename "$other")"
      return 0
    fi
    # Never leave half a copy for the install below, or for a later release.
    rm -rf node_modules
    return 1
  done
  return 1
}

if reuse_tree; then
  # npm ci runs this itself, and it writes outside node_modules.
  npm run prepare --if-present
  mark_ready
  exit 0
fi

install_log="$(mktemp)"
trap 'rm -f "$install_log"' EXIT
if npm ci --no-audit --no-fund >"$install_log" 2>&1; then
  cat "$install_log"
  mark_ready
  exit 0
else
  install_status=$?
fi
cat "$install_log" >&2
if ! grep -q 'ENOSPC\|no space left on device' "$install_log"; then
  exit "$install_status"
fi
echo '==> Dependency install exhausted disk space; clearing disposable npm cache and retrying once.'
df -h .
npm cache clean --force
npm ci --no-audit --no-fund
mark_ready
