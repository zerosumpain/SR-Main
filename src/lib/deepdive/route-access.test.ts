import { existsSync, readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import { requiredFor, routeIdsFor } from '$lib/access/catalogue';

/**
 * Every research route a member can reach resolves its rows through the
 * research seam — the P3 precondition, the same shape as intel's
 * route-scope.test.
 *
 * The hook deciding a member may REACH `/api/research/[id]` says nothing
 * about which session comes back: without the guard, any id would. So each
 * route file the catalogue opens under `research` must call the guard (by id)
 * or `areaAccess` (lists and creates, which filter with
 * `readable`/`writable` and stamp `principalId`). `requireArtefact` does the
 * same for a thing made from research.
 */
const GUARDED = /\brequireArtefact\b|\brequireResearchSession\b|\bareaAccess\b/;

function fileFor(routeId: string): string {
  const dir = `src/routes${routeId}`;
  return existsSync(`${dir}/+server.ts`) ? `${dir}/+server.ts` : `${dir}/+page.server.ts`;
}

/** The route's code, and the shared handler it hands on to when it holds nothing else. */
function codeOf(file: string): string {
  const own = readFileSync(file, 'utf8');
  const shared = /^export \{[^}]*\} from '\$lib\/(research\/handlers\/[\w.-]+)';/m.exec(own);
  return shared ? `${own}\n${readFileSync(`src/lib/${shared[1]}.ts`, 'utf8')}` : own;
}

describe('every research route a member can reach is scoped', () => {
  const ids = routeIdsFor('research');

  it('finds the routes at all', () => {
    expect(ids.length).toBeGreaterThan(20);
  });

  it('calls the research guard from each', () => {
    const unguarded = ids.filter((id) => !GUARDED.test(codeOf(fileFor(id))));
    expect(unguarded).toEqual([]);
  });

  it('stamps the caller on every run it creates', () => {
    for (const f of ['src/routes/api/research/+server.ts', 'src/routes/api/deepdive/[id]/explore/+server.ts']) {
      expect(codeOf(f), f).toMatch(/principalId:/);
    }
  });

  it('lets a member read a source but not watch it or keep it in Drive', () => {
    expect(requiredFor('/api/research/[id]/sources/[sourceId]', 'GET')).toBe('research:self');
    expect(requiredFor('/api/research/[id]/sources/[sourceId]', 'POST')).toBeNull();
  });

  it('keeps the routes that write into the owner’s own stores closed', () => {
    for (const id of [
      '/api/research/[id]/to-drive',
      '/api/research/[id]/to-intel',
      '/api/research/[id]/links',
      '/api/research/[id]/ask',
      '/api/deepdive/index-sources',
      '/api/deepdive/reindex-facts',
    ]) {
      expect(ids, id).not.toContain(id);
    }
  });
});
