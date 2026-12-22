#!/usr/bin/env bash
# The lock on the self-hosted runners that serve a PUBLIC repository.
#
# Those machines include production. A workflow's own "only on master" condition
# cannot protect them, because a pull request or a pushed branch brings its own
# copy of the workflow. So the machine checks for itself: GitHub's runner runs
# this before a job's first step, before any container and before any action's own
# `pre` step.
#
# FAILING IS NOT ENOUGH. GitHub's documentation says a non-zero exit stops the job.
# It only marks the job failed: a step with `if: always()` still ran, on both
# machines, when this was tried on 2026-12-22. So a refusal kills the parent
# process, the Runner.Worker that would have gone on to the next step. The
# runner's listener survives, reports the job as failed and takes the next one.
#
# It allows a job only for a repository and workflow named in the allow file, at
# master's copy of that workflow, started by a push or by hand. Everything else is
# refused, a missing value or allow file included.
#
# The runner takes these variables from GitHub, not from the workflow: a workflow
# cannot set GITHUB_*, and its `env:` does not reach this script (read in
# actions/runner v2.338.2, JobHookProvider.cs). Only shell builtins are used, so
# nothing found on PATH has a say either.
#
# The copy that counts is root's, on each machine. Install or update it with:
#
#   sudo scripts/runner-lock.sh install <runner-unit> <owner/repo> <workflow-file>
#
# nightly.yml sends the production runner a job this must refuse.
set -u

ALLOW_FILE="${RUNNER_LOCK_ALLOW_FILE:-/etc/sr-runner-lock/allowed}"

refuse() {
  echo "::error::Refused by this machine's runner lock: $1"
  # Returning would hand control back to the job, so do not, until there is
  # nothing left to return to. If the kill ever fails this waits here for good.
  while kill -KILL "$PPID" 2>/dev/null || [[ -d "/proc/$PPID" ]]; do :; done
  exit 1
}

check() {
  # A cancelled job must not be able to interrupt this either.
  trap '' INT TERM HUP
  local repo="${GITHUB_REPOSITORY:-}" ref="${GITHUB_REF:-}" event="${GITHUB_EVENT_NAME:-}" workflow="${GITHUB_WORKFLOW_REF:-}"
  [[ -n "$repo" && -n "$ref" && -n "$event" && -n "$workflow" ]] || refuse 'the job did not say what it is'
  [[ "$ref" == refs/heads/master ]] || refuse "only master may run here, not $ref"
  [[ "$event" == push || "$event" == workflow_dispatch ]] || refuse "a $event event may not run here"
  [[ -r "$ALLOW_FILE" ]] || refuse 'its allow file is missing'

  local allowed_repo allowed_workflow
  while read -r allowed_repo allowed_workflow || [[ -n "$allowed_repo" ]]; do
    [[ -n "$allowed_repo" && -n "$allowed_workflow" && "$allowed_repo" != \#* ]] || continue
    if [[ "$repo" == "$allowed_repo" && "$workflow" == "$allowed_repo/$allowed_workflow@refs/heads/master" ]]; then
      echo "Runner lock: $workflow is allowed."
      exit 0
    fi
  done < "$ALLOW_FILE"
  refuse "$workflow is not on its allow list"
}

install_lock() {
  local unit="$1" repo="$2" workflow="$3" script=/usr/local/lib/sr-runner-lock/job-started.sh
  systemctl cat "$unit" >/dev/null || { echo "no such unit: $unit" >&2; exit 1; }
  install -d -o root -g root -m 755 /usr/local/lib/sr-runner-lock /etc/sr-runner-lock "/etc/systemd/system/$unit.d"
  install -o root -g root -m 755 "${BASH_SOURCE[0]}" "$script"
  touch /etc/sr-runner-lock/allowed
  grep -qxF "$repo $workflow" /etc/sr-runner-lock/allowed || echo "$repo $workflow" >> /etc/sr-runner-lock/allowed
  # In a drop-in, not the runner's own .env, which the jobs' user can edit.
  printf '%s\n' '# Written by SR-Main scripts/runner-lock.sh. Delete this file, reload and restart to unlock.' \
    '[Service]' "Environment=ACTIONS_RUNNER_HOOK_JOB_STARTED=$script" > "/etc/systemd/system/$unit.d/50-runner-lock.conf"
  systemctl daemon-reload
  echo "Installed. It takes effect when the runner restarts, which must not happen during a job:"
  echo "  sudo systemctl restart $unit"
}

if [[ "${1:-}" == install && $# -eq 4 ]]; then
  install_lock "$2" "$3" "$4"
elif [[ $# -gt 0 || -t 0 ]]; then
  # By hand: a refusal would kill the shell it was typed into.
  echo "usage: sudo $0 install <runner-unit> <owner/repo> <workflow-file>" >&2
  exit 2
else
  check
fi
