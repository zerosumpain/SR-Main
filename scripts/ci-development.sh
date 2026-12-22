#!/usr/bin/env bash
# Provision only the trusted workspace service. Production .env and data stay intact.
#
# TWO PHASES, because only a sliver of this has to happen before production
# changes.
#
#   pre   what the WEB APP reads when it restarts — the broker URL and token,
#         via a systemd drop-in. A second or two.
#   post  everything else: the source checkout and its dependencies, the
#         container lifecycle, the tunnel reconciliation, the executor preflight
#         and the prune. It only STARTS the expensive isolated-site proof, which
#         runs on its own afterwards (scripts/ci-development-proof.sh).
#   all   both, in order. The default, so running it by hand is unchanged.
#
# WHY. All of it used to run before the symlink flip, so every deploy held
# production back by ~54s provisioning a SANDBOX that the live site does not
# depend on — and a failure provisioning that sandbox blocked a perfectly good
# web release. That is the wrong coupling in both directions.
#
# This is only safe because ci-release.sh now distinguishes a post-live failure
# from a pre-live one and says production has already moved. Without that,
# anything moved after the flip fails into a red badge indistinguishable from
# "never deployed".
#
# THE ORDER WITHIN `pre` IS LOAD-BEARING: the drop-ins name the env file the
# python block writes, so that block runs first. Do not reorder them.
set -euo pipefail

PHASE="${1:-all}"
case "$PHASE" in
  pre|post|all) ;;
  *) echo "usage: ci-development.sh [pre|post|all]" >&2; exit 2 ;;
esac

ROOT=/opt/sr-development
SHA="$(git rev-parse HEAD)"
SOURCE="$ROOT/sources/$SHA"
[ "$(id -u johnk)" = 1000 ] || { echo 'Preview workspace ownership requires the configured johnk uid 1000'; exit 1; }
sudo install -d -m 755 "$ROOT" /etc/strange-ramblings
sudo install -d -m 755 -o johnk -g johnk "$ROOT/sources"

# ── pre ──────────────────────────────────────────────────────────────────────
# The two things the restarting web app actually reads. Cheap, and they must be
# on disk before systemd starts the new process.
if [ "$PHASE" != post ]; then
  sudo python3 - "$ROOT" "$SOURCE" "$SHA" <<'PY'
from pathlib import Path
import os, secrets, sys
root, source, sha = sys.argv[1:]
config = Path(root, 'compose.env')
old = dict(line.split('=', 1) for line in config.read_text().splitlines() if '=' in line) if config.exists() else {}
token = old.get('BUILDER_WORKSPACE_BROKER_TOKEN') or secrets.token_hex(32)
access = old.get('BUILDER_PREVIEW_ACCESS_SECRET') or secrets.token_hex(32)
values = {'DEVELOPMENT_SOURCE_ROOT': source, 'DEVELOPMENT_IMAGE_REVISION': sha,
          'BUILDER_WORKSPACE_BROKER_TOKEN': token, 'BUILDER_PREVIEW_ACCESS_SECRET': access}
for path, text in [(config, ''.join(f'{k}={v}\n' for k,v in values.items())),
                   (Path('/etc/strange-ramblings/development.env'), f'BUILDER_WORKSPACE_BROKER_URL=http://127.0.0.1:5280\nBUILDER_WORKSPACE_BROKER_TOKEN={token}\n')]:
    temp = path.with_suffix('.partial')
    fd = os.open(temp, os.O_WRONLY | os.O_CREAT | os.O_TRUNC, 0o600)
    with os.fdopen(fd, 'w') as f: f.write(text)
    os.chmod(temp, 0o600)
    temp.replace(path)
PY

  for service in strange-rambling-svelte jkai-builder; do
    sudo install -d -m 755 "/etc/systemd/system/$service.service.d"
    sudo tee "/etc/systemd/system/$service.service.d/30-development.conf" >/dev/null <<'UNIT'
[Service]
EnvironmentFile=/etc/strange-ramblings/development.env
InaccessiblePaths=-/etc/strange-ramblings/development.env -/opt/sr-development/compose.env
UNIT
  done
  sudo systemctl daemon-reload
  echo "Development env file and systemd drop-ins in place."
fi

if [ "$PHASE" = pre ]; then
  exit 0
fi

# ── post ─────────────────────────────────────────────────────────────────────
# Everything from here runs with the new release already serving the public.
if [ ! -f "$SOURCE/node_modules/.sr-dependencies-ready" ]; then
  mkdir -p "$SOURCE"
  git archive HEAD | tar -x -C "$SOURCE"
  # No production environment or credentials reach package lifecycle commands.
  (cd "$SOURCE" && env -i PATH="$PATH" HOME="$HOME" PUBLIC_VAPID_PUBLIC_KEY='' bash scripts/install-development-dependencies.sh)
fi

sudo install -m 644 deploy/development/compose.yaml "$ROOT/compose.yaml"
compose=(sudo docker compose --env-file "$ROOT/compose.env" -f "$ROOT/compose.yaml")
"${compose[@]}" config --quiet
"${compose[@]}" build broker
# Replacing the broker while a worker is building can strand its in-flight
# checkpoint. Check live database state immediately before changing containers.
#
# The check alone stopped being enough once unattended runs existed: it is a
# point-in-time read, and autopilot's sweep can start a build in the seconds
# between it passing and the containers being replaced. So take a hold first —
# the sweep looks for this file and stays its hand while it is there — and drop
# it however this script exits.
#
# The last release's isolated-site proof may still be running INSIDE the broker,
# and it holds the same file, so let it finish first. Normally there is none. It
# takes under five minutes; one that takes longer is stopped, and this release
# starts it again because its hash was never recorded.
PROOF_UNIT=sr-development-proof
proof_running() {
  case "$(systemctl show "$PROOF_UNIT" -p ActiveState --value 2>/dev/null)" in
    active|activating|deactivating) return 0 ;;
    *) return 1 ;;
  esac
}
if proof_running; then
  echo '==> Waiting for the previous release'"'"'s sandbox proof to finish...'
  for attempt in $(seq 1 60); do proof_running || break; sleep 5; done
  if proof_running; then
    echo '::warning::the previous sandbox proof is still running after five minutes; stopping it'
    sudo systemctl stop "$PROOF_UNIT"
  fi
fi
HOLD=/opt/sr-development/deploy-hold
sudo install -d -m 755 /opt/sr-development
sudo touch "$HOLD"
trap 'sudo rm -f "$HOLD"' EXIT
sudo bash -s -- "$SOURCE" <<'IDLE'
set -euo pipefail
set -a
. /opt/strange-rambling-svelte/.env
set +a
node "$1/scripts/ci-development-idle.mjs"
IDLE
"${compose[@]}" up -d --wait --wait-timeout 180
for attempt in $(seq 1 30); do
  if curl -fsS http://127.0.0.1:5280/health >/dev/null; then break; fi
  sleep 2
done
curl -fsS http://127.0.0.1:5280/health >/dev/null
# Prime images while the trusted daemon has network access; candidates never do.
"${compose[@]}" exec -T broker docker pull pgvector/pgvector:pg16 >/dev/null

# Add only the dedicated preview hostnames to the existing locally-managed tunnel.
if ! python3 -c 'import yaml' 2>/dev/null; then
  sudo apt-get update -qq
  sudo apt-get install -y --no-install-recommends python3-yaml
fi
TUNNEL="$(sudo python3 -c 'import yaml; print(yaml.safe_load(open("/etc/cloudflared/config.yml"))["tunnel"])')"
for port in $(seq 5281 5288); do
  stamp="$ROOT/dns-$TUNNEL-$port"
  if ! sudo test -f "$stamp"; then
    sudo -u johnk env HOME=/home/johnk cloudflared tunnel route dns "$TUNNEL" "preview-$port.strangeramblings.com"
    sudo touch "$stamp"
  fi
done
sudo python3 - "$ROOT" "$SHA" <<'PY'
from pathlib import Path
import sys, yaml, shutil
root, sha = sys.argv[1:]
path = Path('/etc/cloudflared/config.yml')
config = yaml.safe_load(path.read_text())
rules = config['ingress']
changed = False
for port in range(5281, 5289):
    hostname = f'preview-{port}.strangeramblings.com'
    existing = next((rule for rule in rules if rule.get('hostname') == hostname), None)
    if existing:
        if existing.get('service') != 'http://127.0.0.1:5289': raise RuntimeError(f'{hostname} already has a different destination')
    else:
        rules.insert(len(rules)-1, {'hostname': hostname, 'service': 'http://127.0.0.1:5289', 'originRequest': {'httpHostHeader': hostname}})
        changed = True
if changed:
    backup = Path(root, f'cloudflared-before-{sha}.yml')
    shutil.copy2(path, backup)
    path.with_suffix('.development-partial').write_text(yaml.safe_dump(config, sort_keys=False))
    Path(root, 'tunnel-change-pending').write_text(str(backup))
PY
if sudo test -f "$ROOT/tunnel-change-pending"; then
  candidate=/etc/cloudflared/config.development-partial
  sudo cloudflared tunnel --config "$candidate" ingress validate
  sudo mv "$candidate" /etc/cloudflared/config.yml
  if ! sudo systemctl restart cloudflared || ! sudo systemctl is-active --quiet cloudflared; then
    backup="$(sudo cat "$ROOT/tunnel-change-pending")"
    sudo cp "$backup" /etc/cloudflared/config.yml
    sudo systemctl restart cloudflared
    exit 1
  fi
  sudo rm "$ROOT/tunnel-change-pending"
fi
for port in $(seq 5281 5288); do
  status="$(curl -sS -o /dev/null -w '%{http_code}' -H "Host: preview-$port.strangeramblings.com" http://127.0.0.1:5289/)"
  [ "$status" = 401 ] || { echo "Preview $port did not deny an anonymous request"; exit 1; }
done
echo 'Development broker and protected preview ingress ready; builder activates when idle.'

# ---------------------------------------------------------------------------
# Prune old source checkouts. NOT optional, and this is the fourth time.
#
# `sources/<sha>` is a full checkout with node_modules — 1.6GB a commit — and
# nothing has ever removed one. It filled the 150G root disk on 2026-08-15,
# 2026-08-21, 2026-09-09 and again on 2026-09-10, when it reached 23 checkouts
# and 35G, took the SITE down and failed a release with "No space left on
# device". `releases/` next door has had exactly this prune since it shipped;
# this directory never got one.
#
# Same shape as the release prune, plus one gate it needs and that one does not:
# the live checkout is BIND-MOUNTED into the broker and gateway containers, so
# what is running is asked of docker rather than inferred from a symlink.
# ---------------------------------------------------------------------------
KEEP_SOURCES="${KEEP_SOURCES:-3}"
echo "==> Pruning old development sources (keeping $KEEP_SOURCES)..."
MOUNTED="$(for cid in $(sudo docker ps -q); do sudo docker inspect "$cid" --format '{{range .Mounts}}{{.Source}}
{{end}}'; done | grep -o "$ROOT/sources/[0-9a-f]*" | sort -u || true)"
ls -1dt "$ROOT"/sources/*/ 2>/dev/null | tail -n +"$((KEEP_SOURCES + 1))" | while read -r d; do
  candidate="${d%/}"
  name="$(basename "$candidate")"
  if [ "$name" = "$SHA" ]; then echo "    keeping $name (this release)"; continue; fi
  if printf '%s\n' "$MOUNTED" | grep -qx "$candidate"; then echo "    keeping $name (mounted by a running container)"; continue; fi
  if sudo readlink /proc/*/cwd 2>/dev/null | grep -qx "$candidate"; then echo "    keeping $name (a process is working in it)"; continue; fi
  echo "    removing $name"
  sudo rm -rf "$candidate"
done
df -h "$ROOT" | tail -1

# Prove the sandbox works. When the preview runtime changed, with a complete
# isolated site build, which covers all the preflight does and is started in the
# background; otherwise with the preflight. Never both at once: the broker runs
# one operation at a time and the preflight would time out in its queue.
#
# Last, because the proof takes the deploy hold over from this script. From
# $SOURCE, not this checkout, which the runner reuses for the next release.
RUNTIME_HASH="$(sha256sum scripts/development-*.mjs scripts/development-seccomp.json scripts/local-preview-*.mjs deploy/development/* package-lock.json | sha256sum | cut -d' ' -f1)"
if [ "$(sudo cat "$ROOT/verified-runtime.sha256" 2>/dev/null || true)" != "$RUNTIME_HASH" ]; then
  # ExecStopPost as well as the script's own trap: a hold left behind by a hard
  # kill would stop autopilot for good.
  sudo systemd-run --unit="$PROOF_UNIT" --collect --quiet \
    --description='Isolated-site proof of the development sandbox' \
    --property=RuntimeMaxSec=900 \
    --property=ExecStopPost="/bin/rm -f $HOLD" \
    /bin/bash "$SOURCE/scripts/ci-development-proof.sh" "$SHA" "$RUNTIME_HASH"
  trap - EXIT
  echo "==> Sandbox proof started in the background: journalctl -u $PROOF_UNIT, result in $ROOT/proof.json"
  exit 0
fi

"${compose[@]}" exec -T broker node --input-type=module <<'PREFLIGHT'
import assert from 'node:assert/strict';
import { randomUUID } from 'node:crypto';
const response = await fetch('http://127.0.0.1:5280/preflight', {
  method: 'POST', headers: { 'content-type': 'application/json', authorization: `Bearer ${process.env.BUILDER_WORKSPACE_BROKER_TOKEN}` },
  body: JSON.stringify({ buildId: randomUUID() }), signal: AbortSignal.timeout(115000),
});
const result = await response.json();
assert.ok(response.ok && result.ready, result.error ?? 'Executor preflight failed');
console.log('Production development executor preflight passed.');
PREFLIGHT
