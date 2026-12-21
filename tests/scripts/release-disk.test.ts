import { describe, it, expect } from 'vitest';
import { spawnSync } from 'node:child_process';
import { readFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';

const ROOT = process.cwd();
const check = (min: string, path = tmpdir()) =>
  spawnSync('bash', [join(ROOT, 'scripts/check-release-disk.sh'), path], {
    encoding: 'utf8',
    env: { ...process.env, MIN_FREE_GB: min },
  });

describe('a release refuses to start on a nearly full disk', () => {
  it('passes with room and fails without it', () => {
    expect(check('0').status).toBe(0);
    const full = check('99999999');
    expect(full.status).toBe(1);
    expect(full.stderr).toContain('production is unchanged');
  });

  it('fails closed when the free space cannot be read', () => {
    expect(check('0', '/does/not/exist').status).not.toBe(0);
  });

  it('runs before any step that writes to the VPS', () => {
    const ci = readFileSync(join(ROOT, '.github/workflows/ci.yml'), 'utf8');
    const release = ci.slice(ci.indexOf('\n  release:\n'));
    const at = release.indexOf('./scripts/check-release-disk.sh');
    expect(at).toBeGreaterThan(-1);
    for (const step of ['actions/download-artifact', './scripts/ci-stage-release.sh', './scripts/ci-webframe.sh prepare', './scripts/ci-release.sh']) {
      expect(release.indexOf(`${step}`, 0)).toBeGreaterThan(at);
    }
  });
});

describe('removing a development preview', () => {
  it('takes its database volume too, which leaked ~75MB per preview', () => {
    const broker = readFileSync(join(ROOT, 'scripts/development-workspace-broker.mjs'), 'utf8');
    const start = broker.indexOf('async function removeRuntime');
    expect(broker.slice(start, start + 400)).toContain("['rm', '-f', '-v', container]");
  });
});
