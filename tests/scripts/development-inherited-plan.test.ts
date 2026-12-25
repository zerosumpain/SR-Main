import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { execFileSync } from 'node:child_process';
import { mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { planIsInherited } from '../../scripts/development-preview-check.mjs';

let repo: string;
const git = async (path: string, ...args: string[]) =>
  execFileSync('git', ['-C', path, '-c', 'user.name=t', '-c', 'user.email=t@example.test', ...args], { encoding: 'utf8' }).trim();
async function commit(file: string, text: string) {
  writeFileSync(join(repo, file), text);
  await git(repo, 'add', '--all');
  await git(repo, 'commit', '-q', '-m', file);
  return git(repo, 'rev-parse', 'HEAD');
}

beforeAll(async () => {
  repo = mkdtempSync(join(tmpdir(), 'inherited-plan-'));
  await git(repo, 'init', '-q');
});
afterAll(() => rmSync(repo, { recursive: true, force: true }));

describe('a preview plan that came with the batch', () => {
  it('is ignored until the workspace writes its own', async () => {
    const base = await commit('.development-preview.json', '{"complete":true}');
    expect(await planIsInherited(git, repo, base, base)).toBe(true);
    const feature = await commit('page.txt', 'a change');
    expect(await planIsInherited(git, repo, base, feature)).toBe(true);
    const own = await commit('.development-preview.json', '{"complete":false}');
    expect(await planIsInherited(git, repo, base, own)).toBe(false);
  });

  it('is kept for a batch trial, which has no recorded base', async () => {
    expect(await planIsInherited(git, repo, '', await git(repo, 'rev-parse', 'HEAD'))).toBe(false);
  });
});
