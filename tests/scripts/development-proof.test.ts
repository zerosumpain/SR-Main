import { afterEach, describe, expect, it } from 'vitest';
import { existsSync, mkdtempSync, mkdirSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { spawnSync } from 'node:child_process';
import { tmpdir } from 'node:os';
import { join, resolve } from 'node:path';

const roots: string[] = [];
afterEach(() => { for (const root of roots.splice(0)) rmSync(root, { recursive: true, force: true }); });

function prove(exit: number) {
  const root = mkdtempSync(join(tmpdir(), 'development-proof-'));
  roots.push(root);
  mkdirSync(join(root, 'bin'));
  // Records what an onlooker would see while the proof is running.
  writeFileSync(join(root, 'bin/docker'), `#!/bin/bash
cp "$DEVELOPMENT_ROOT/proof.json" "$DEVELOPMENT_ROOT/during.json"
[ -f "$DEVELOPMENT_ROOT/deploy-hold" ] && touch "$DEVELOPMENT_ROOT/held"
exit ${exit}
`, { mode: 0o755 });
  const result = spawnSync('bash', [resolve('scripts/ci-development-proof.sh'), 'abc123', 'hash-1'], {
    encoding: 'utf8', env: { PATH: `${root}/bin:${process.env.PATH}`, DEVELOPMENT_ROOT: root },
  });
  const status = (file: string) => JSON.parse(readFileSync(join(root, file), 'utf8'));
  return { root, code: result.status, during: status('during.json'), after: status('proof.json') };
}

describe('the background sandbox proof', () => {
  it('records the runtime as verified only on a pass', () => {
    const { root, code, during, after } = prove(0);
    expect(code).toBe(0);
    expect(during).toMatchObject({ sha: 'abc123', status: 'running' });
    expect(after).toMatchObject({ sha: 'abc123', status: 'passed' });
    expect(readFileSync(join(root, 'verified-runtime.sha256'), 'utf8').trim()).toBe('hash-1');
  });

  it('leaves a failure to be read, and to be tried again by the next release', () => {
    const { root, code, after } = prove(1);
    expect(code).toBe(1);
    expect(after.status).toBe('failed');
    expect(existsSync(join(root, 'verified-runtime.sha256'))).toBe(false);
  });

  it.each([0, 1])('holds autopilot off while it runs, and lets go (exit %i)', (exit) => {
    const { root } = prove(exit);
    expect(existsSync(join(root, 'held'))).toBe(true);
    expect(existsSync(join(root, 'deploy-hold'))).toBe(false);
  });
});

describe('where the release starts it', () => {
  const provision = readFileSync(resolve('scripts/ci-development.sh'), 'utf8');

  it('runs outside the release job, and gives up the hold however it ends', () => {
    expect(provision).toContain('systemd-run --unit="$PROOF_UNIT"');
    expect(provision).toContain('ExecStopPost="/bin/rm -f $HOLD"');
    expect(provision).not.toContain('qa/production-development-preview.mjs');
  });

  // The proof runs inside the broker, so replacing the broker would kill it.
  it('waits for an earlier proof before it replaces the broker', () => {
    const wait = provision.indexOf('if proof_running; then');
    expect(wait).toBeGreaterThan(-1);
    expect(wait).toBeLessThan(provision.indexOf('sudo touch "$HOLD"'));
    expect(wait).toBeLessThan(provision.indexOf('"${compose[@]}" up -d'));
  });
});
