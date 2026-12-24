import { describe, expect, it } from 'vitest';
import { adminPages } from '$lib/nav/admin-nav';
import { matchPlaces } from '$lib/nav/go';
import { ownerPlaces } from './owner-places';

const places = [...ownerPlaces([]).values()];
/** What the site map's box finds for a typed word, given this list. */
const find = (q: string) =>
  matchPlaces(q, places.map((p) => ({ label: p.label, href: p.href, context: p.context, item: { label: p.label, href: p.href } }))).map((p) => p.href);

describe('the owner’s places', () => {
  it('holds every page in the admin menu, inside admin and out', () => {
    const hrefs = new Set(places.map((p) => p.href));
    for (const p of adminPages()) expect(hrefs.has(p.href), p.href).toBe(true);
    expect(hrefs.size).toBe(places.length);
  });

  it.each([
    ['costs', '/admin/ops/costs'],
    ['spend', '/admin/ops/costs'],
    ['status', '/admin/connections'],
    ['studio', '/admin/estate/design-system/studio'],
    ['design', '/admin/estate/design-system/studio'],
    ['security', '/admin/access/security'],
    ['advisories', '/admin/access/security?tab=advisories'],
    ['approvals', '/admin/ai/tools?tab=approvals'],
    ['routing', '/admin/ai/models?tab=routing'],
    ['run log', '/admin/ops/costs?tab=runs'],
    ['tvs', '/admin/access/app?tab=tvs'],
    ['models', '/admin/ai/models'],
    ['workflows', '/jkai/canvas'],
    ['keys', '/admin/connections/credentials'],
    ['quiz', '/admin/content/quiz-packs'],
  ])('%s finds a page rather than asking jkai', (typed, href) => {
    expect(find(typed)).toContain(href);
  });
});
