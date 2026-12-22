import { afterEach, describe, expect, it } from 'vitest';
import { existsSync, mkdtempSync, mkdirSync, readFileSync, rmSync, statSync, writeFileSync } from 'node:fs';
import { spawnSync } from 'node:child_process';
import { tmpdir } from 'node:os';
import { join, resolve } from 'node:path';

const script = resolve('scripts/install-development-dependencies.sh');
const roots: string[] = [];
afterEach(() => { for (const root of roots.splice(0)) rmSync(root, { recursive: true, force: true }); });

/** sources/new, plus a fake npm whose `ci` fails with `failure` (once, or always). */
function sources(failure = '', alwaysFail = false) {
  const root = mkdtempSync(join(tmpdir(), 'development-install-'));
  roots.push(root);
  mkdirSync(join(root, 'bin'));
  source(root, 'new');
  writeFileSync(join(root, 'bin/npm'), `#!/bin/bash
printf '%s\\n' "$*" >> calls
[ "$1" = ci ] || exit 0
if [ -n '${failure}' ] && { [ ! -f tried ] || ${alwaysFail}; }; then
  touch tried
  echo '${failure}' >&2
  exit 17
fi
mkdir -p node_modules
`, { mode: 0o755 });
  return root;
}
function source(root: string, name: string, lock = 'lock-1') {
  const dir = join(root, 'sources', name);
  mkdirSync(dir, { recursive: true });
  writeFileSync(join(dir, 'package-lock.json'), lock);
  writeFileSync(join(dir, '.npmrc'), 'legacy');
  return dir;
}
function installed(root: string, name: string, { lock = 'lock-1', ready = process.version as string | null } = {}) {
  const dir = source(root, name, lock);
  mkdirSync(join(dir, 'node_modules/pkg'), { recursive: true });
  writeFileSync(join(dir, 'node_modules/pkg/index.js'), 'module');
  if (ready !== null) writeFileSync(join(dir, 'node_modules/.sr-dependencies-ready'), ready);
  return dir;
}
function run(root: string) {
  const cwd = join(root, 'sources/new');
  const result = spawnSync('bash', [script], { cwd, encoding: 'utf8', env: { PATH: `${root}/bin:${process.env.PATH}` } });
  return {
    status: result.status,
    calls: readFileSync(join(cwd, 'calls'), 'utf8').trim().split('\n'),
    ready: existsSync(join(cwd, 'node_modules/.sr-dependencies-ready')),
  };
}

const CI = 'ci --no-audit --no-fund';

describe('installing', () => {
  it('clears only npm cache and retries a disk-exhausted install once', () => {
    expect(run(sources('ENOSPC: no space left on device'))).toEqual({ status: 0, calls: [CI, 'cache clean --force', CI], ready: true });
  });
  it('does not hide an unrelated install failure or clear its cache', () => {
    expect(run(sources('package lifecycle failed'))).toEqual({ status: 17, calls: [CI], ready: false });
  });
  it('fails after one retry when cache cleanup is insufficient', () => {
    expect(run(sources('ENOSPC', true))).toEqual({ status: 17, calls: [CI, 'cache clean --force', CI], ready: false });
  });
});

describe('reusing an earlier source', () => {
  it('links the tree instead of installing, and leaves the earlier one alone', () => {
    const root = sources();
    const old = installed(root, 'old');
    const before = statSync(join(old, 'node_modules/.sr-dependencies-ready')).ino;
    expect(run(root)).toEqual({ status: 0, calls: ['run prepare --if-present'], ready: true });
    const file = 'node_modules/pkg/index.js';
    expect(statSync(join(root, 'sources/new', file)).ino).toBe(statSync(join(old, file)).ino);
    // The marker is the one file rewritten, so it must not be the shared one.
    expect(statSync(join(old, 'node_modules/.sr-dependencies-ready')).ino).toBe(before);
    expect(statSync(join(root, 'sources/new/node_modules/.sr-dependencies-ready')).ino).not.toBe(before);
    // Pruning the earlier source must not take the files with it.
    rmSync(old, { recursive: true });
    expect(readFileSync(join(root, 'sources/new', file), 'utf8')).toBe('module');
  });

  it.each([
    ['the lockfile differs', { lock: 'lock-2' }],
    ['another Node installed it', { ready: 'v18.0.0' }],
    ['its install never finished', { ready: null }],
    ['it predates the version marker', { ready: '' }],
  ])('installs when %s', (_why, earlier) => {
    const root = sources();
    installed(root, 'old', earlier);
    expect(run(root)).toEqual({ status: 0, calls: [CI], ready: true });
  });
});
