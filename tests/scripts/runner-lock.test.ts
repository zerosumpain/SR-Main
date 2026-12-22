import { afterAll, describe, expect, it } from 'vitest';
import { spawnSync } from 'node:child_process';
import { mkdtempSync, readFileSync, readdirSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join, resolve } from 'node:path';

const dir = mkdtempSync(join(tmpdir(), 'runner-lock-'));
afterAll(() => rmSync(dir, { recursive: true, force: true }));
const allow = join(dir, 'allowed');
writeFileSync(allow, '# owner/repo workflow\n\nme/site .github/workflows/ci.yml\nme/app .github/workflows/release.yml');

const release = {
  GITHUB_REPOSITORY: 'me/site',
  GITHUB_REF: 'refs/heads/master',
  GITHUB_EVENT_NAME: 'push',
  GITHUB_WORKFLOW_REF: 'me/site/.github/workflows/ci.yml@refs/heads/master',
};
/**
 * Stands in for the runner's worker, which goes on to an `if: always()` step
 * whatever the lock's exit code was. Allowed means that step ran. The empty PATH
 * is the proof that the lock needs nothing from one.
 */
function lock(job: Record<string, string | undefined>, file = allow) {
  const worker = `/bin/bash -e '${resolve('scripts/runner-lock.sh')}' < /dev/null; echo "exit $?, NEXT STEP RAN"`;
  const result = spawnSync('/bin/bash', ['-c', worker], {
    encoding: 'utf8', timeout: 10_000, env: { PATH: '', RUNNER_LOCK_ALLOW_FILE: file, ...job } as NodeJS.ProcessEnv,
  });
  const allowed = result.stdout.includes('NEXT STEP RAN');
  expect(result.signal).toBe(allowed ? null : 'SIGKILL');
  return { allowed, out: result.stdout + result.stderr };
}

describe('the runner lock', () => {
  it('allows a release from master, by push or by hand', () => {
    expect(lock(release)).toEqual({ allowed: true, out: expect.stringContaining('exit 0') });
    expect(lock({ ...release, GITHUB_EVENT_NAME: 'workflow_dispatch' }).allowed).toBe(true);
    // The last line of the allow file, which has no newline after it.
    expect(lock({ ...release, GITHUB_REPOSITORY: 'me/app', GITHUB_WORKFLOW_REF: 'me/app/.github/workflows/release.yml@refs/heads/master' }).allowed).toBe(true);
  });

  it.each([
    ['a pull request', { GITHUB_EVENT_NAME: 'pull_request', GITHUB_REF: 'refs/pull/9/merge', GITHUB_WORKFLOW_REF: 'me/site/.github/workflows/ci.yml@refs/pull/9/merge' }],
    // Runs with master's ref, so the event is what gives it away.
    ['pull_request_target', { GITHUB_EVENT_NAME: 'pull_request_target' }],
    ['workflow_run', { GITHUB_EVENT_NAME: 'workflow_run' }],
    ['the nightly drill', { GITHUB_EVENT_NAME: 'schedule', GITHUB_WORKFLOW_REF: 'me/site/.github/workflows/nightly.yml@refs/heads/master' }],
    ['a pushed branch', { GITHUB_REF: 'refs/heads/agent/x', GITHUB_WORKFLOW_REF: 'me/site/.github/workflows/ci.yml@refs/heads/agent/x' }],
    ['a branch named to look like master', { GITHUB_REF: 'refs/heads/refs/heads/master' }],
    ['a tag called master', { GITHUB_REF: 'refs/tags/master' }],
    ['another workflow on master', { GITHUB_WORKFLOW_REF: 'me/site/.github/workflows/other.yml@refs/heads/master' }],
    ["a branch's copy of the workflow", { GITHUB_WORKFLOW_REF: 'me/site/.github/workflows/ci.yml@refs/heads/x' }],
    ["another allowed repository's workflow", { GITHUB_WORKFLOW_REF: 'me/app/.github/workflows/release.yml@refs/heads/master' }],
    ['a repository that is not listed', { GITHUB_REPOSITORY: 'them/site', GITHUB_WORKFLOW_REF: 'them/site/.github/workflows/ci.yml@refs/heads/master' }],
    ['a pattern in place of a name', { GITHUB_REPOSITORY: '*', GITHUB_WORKFLOW_REF: '*' }],
  ])('refuses %s', (_name, job) => {
    expect(lock({ ...release, ...job })).toEqual({ allowed: false, out: expect.stringContaining('Refused by this machine') });
  });

  it.each(Object.keys(release))('refuses when %s is missing', (name) => {
    expect(lock({ ...release, [name]: undefined }).allowed).toBe(false);
  });

  it('refuses everything without its allow file', () => {
    expect(lock(release, join(dir, 'absent')).allowed).toBe(false);
  });
});

describe('who uses a self-hosted runner', () => {
  it('is the release, and the nightly job that must be refused', () => {
    const users = readdirSync(resolve('.github/workflows')).flatMap((file) => {
      const text = readFileSync(resolve('.github/workflows', file), 'utf8');
      const jobs = text.slice(text.indexOf('\njobs:')).split(/\n(?= {2}[a-z0-9-]+:\n)/).slice(1);
      return jobs.filter((job) => /^ {4}runs-on:.*self-hosted/m.test(job)).map((job) => `${file} ${job.trim().split(':')[0]}`);
    });
    expect(users).toEqual(['ci.yml release', 'nightly.yml runner-lock']);
  });
});
