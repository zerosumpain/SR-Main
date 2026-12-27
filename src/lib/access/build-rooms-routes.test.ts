import { describe, expect, it } from 'vitest';
import { existsSync, readFileSync } from 'node:fs';
import { requiredFor, routeIdsFor, type AreaId } from './catalogue';

// jkai · develop and daydreams open the owner's build machinery to a
// member. Everything a load or handler returns reaches the browser, so a route
// is only safe to open when it branches on the owner check and redacts for
// everyone else ($lib/member-view) — or when it was reviewed and returns
// nothing personal. The showcase-routes.test ratchet, for these rooms.

const AREAS: AreaId[] = ['jkai.develop', 'jkai.daydreams'];

const routes = AREAS.flatMap((a) => routeIdsFor(a));

function sourceOf(id: string): string {
  const base = `src/routes${id}`;
  for (const f of ['+page.server.ts', '+server.ts']) if (existsSync(`${base}/${f}`)) return readFileSync(`${base}/${f}`, 'utf8');
  throw new Error(`no server file for ${id}`);
}

describe('build-room routes', () => {
  it('each area opens something', () => {
    for (const a of AREAS) expect(routeIdsFor(a).length, a).toBeGreaterThan(0);
  });

  it.each(routes)('%s is GET-only', (id) => {
    for (const verb of ['POST', 'PUT', 'PATCH', 'DELETE']) expect(requiredFor(id, verb)).toBeNull();
    expect(requiredFor(id, 'GET')).not.toBeNull();
  });

  it.each(routes)('%s redacts on the owner check', (id) => {
    expect(sourceOf(id)).toMatch(/isOwnerRequest\(event\)/);
  });

  it('never opens the rooms that are personal', () => {
    for (const id of [
      '/jkai/develop/[id]',
      '/releases/work',
      '/jkai/daydreams',
      '/jkai/daydreams/watches',
      '/jkai/daydreams/briefing',
      '/jkai/daydreams/briefing/[day]',
      '/jkai/activity',
      '/jkai/activity/[id]',
    ]) {
      expect(requiredFor(id, 'GET'), id).toBeNull();
    }
    // Watches holds the wish list's form actions: a member opens none of them.
    expect(requiredFor('/jkai/daydreams/watches', 'POST')).toBeNull();
  });
});
