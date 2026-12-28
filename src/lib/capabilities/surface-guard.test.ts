import { describe, expect, it } from 'vitest';
import { readdirSync, readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { CAPABILITIES } from './manifest';
import { APP_READS, APPS_NOT_READ, REGISTRY_KEYS } from '$lib/projects/app-reads';
import { COVERED_BY, PAGE_ONLY, pageFamily, surfaceProblems } from './entries/page-only';
import { NOTIFICATION_CATEGORIES } from '$lib/constants/notification-categories';
import { EVENT_CATALOGUE } from '$lib/events/catalogue';

// The surface guard (workflow knit 2026-11-11, slice 6; pages and the separate
// apps since 2026-12-28). Every phone route family, notification category,
// platform event type and family of pages is either covered by a capability row
// or listed page-only with a reason. A new one of any of the four turns this
// red until somebody decides which. An app in the estate registry is held to
// the same: jkai can read it, or $lib/projects/app-reads says why not.

const NATIVE = fileURLToPath(new URL('../../routes/api/native/', import.meta.url));
const ROUTES = fileURLToPath(new URL('../../routes/', import.meta.url));

/** Every family of pages that draws something. One that only redirects has no +page.svelte. */
function pages(): string[] {
  const files = readdirSync(ROUTES, { recursive: true, encoding: 'utf8' }).filter((f) => /(?:^|\/)\+page\.svelte$/.test(f));
  return [...new Set(files.map((f) => `page:${pageFamily(`/${f.replace(/\/?\+page\.svelte$/, '').replace(/\([^)]*\)\//g, '')}`)}`))];
}

function surfaces(): string[] {
  const native = readdirSync(NATIVE, { withFileTypes: true }).filter((d) => d.isDirectory()).map((d) => `native:${d.name}`);
  return [...native, ...pages(), ...NOTIFICATION_CATEGORIES.map((c) => `notify:${c.id}`), ...EVENT_CATALOGUE.map((e) => `event:${e.type}`)].sort();
}

describe('surface guard', () => {
  it('finds the four kinds of surface', () => {
    const all = surfaces();
    expect(all.filter((s) => s.startsWith('native:')).length).toBeGreaterThan(10);
    expect(all).toEqual(expect.arrayContaining(['native:family', 'notify:health', 'event:release.live', 'page:/trips', 'page:/admin/ops', 'page:/jkai/notes']));
  });

  it('every surface has a capability row or a page-only reason', () => {
    expect(surfaceProblems(surfaces(), CAPABILITIES)).toEqual([]);
  });

  it('bites: a new route family, category or event with no row and no reason', () => {
    for (const fresh of ['native:brand-new', 'notify:brand-new', 'event:brand.new', 'page:/brand-new', 'page:/admin/brand-new']) {
      expect(surfaceProblems([...surfaces(), fresh], CAPABILITIES)).toEqual([expect.stringContaining(`${fresh}: has neither a live capability row nor a page-only entry`)]);
    }
  });

  it('bites: a reason or a covering row taken away, and a stale or empty entry', () => {
    const all = surfaces();
    const without = PAGE_ONLY.filter((e) => e.key !== 'native:pair');
    expect(surfaceProblems(all, CAPABILITIES, without)).toEqual([expect.stringContaining('native:pair: has neither')]);
    const { 'event:release.live': _gone, ...rest } = COVERED_BY;
    expect(surfaceProblems(all, CAPABILITIES, PAGE_ONLY, rest)).toEqual([expect.stringContaining('event:release.live: has neither')]);
    // A covering tool that is renamed away, or only planned, no longer covers.
    expect(surfaceProblems(all, CAPABILITIES, PAGE_ONLY, { ...COVERED_BY, 'event:release.live': 'no_such_tool' })).toEqual([expect.stringContaining('neither a live capability row nor a tool of a live row')]);
    expect(surfaceProblems(all, CAPABILITIES, PAGE_ONLY, { ...COVERED_BY, 'event:release.live': 'family_photos' })).toHaveLength(1);
    expect(surfaceProblems(all, CAPABILITIES.filter((c) => c.id !== 'trips'), PAGE_ONLY).some((p) => p.startsWith('native:trips: has neither'))).toBe(true);
    expect(surfaceProblems(all, CAPABILITIES, [...PAGE_ONLY, { key: 'native:long-gone', reason: 'A reason long enough to count as a sentence.' }])).toEqual([expect.stringContaining('no such surface any more')]);
    expect(surfaceProblems(all, CAPABILITIES, [...without, { key: 'native:pair', reason: 'n/a' }])).toEqual([expect.stringContaining('states its reason')]);
    expect(surfaceProblems(all, CAPABILITIES, [...PAGE_ONLY, { key: 'native:family', reason: 'A reason long enough to count as a sentence.' }])).toEqual([]);
    expect(surfaceProblems(all, CAPABILITIES, [...PAGE_ONLY, { key: 'event:release.live', reason: 'A reason long enough to count as a sentence.' }])).toEqual([expect.stringContaining('both covered by')]);
  });

  it('bites: a planned row covers nothing, by its screen, by its id or as a COVERED_BY target', () => {
    const all = surfaces();
    // A live row turned planned stops covering its screen.
    const trips = CAPABILITIES.find((c) => c.id === 'trips')!;
    expect(trips.status).not.toBe('planned');
    const planned = CAPABILITIES.map((c) => (c.id === 'trips' ? { ...c, status: 'planned' as const } : c));
    expect(surfaceProblems(all, planned, PAGE_ONLY).some((p) => p.startsWith('native:trips: has neither a live capability row'))).toBe(true);
    // ...and so does one named in COVERED_BY, by row id or by tool.
    expect(surfaceProblems(all, CAPABILITIES, PAGE_ONLY, { ...COVERED_BY, 'event:release.live': 'family-photos' })).toEqual([expect.stringContaining('neither a live capability row nor a tool of a live row')]);
    const news = CAPABILITIES.map((c) => (c.id === 'news' ? { ...c, status: 'planned' as const } : c));
    expect(surfaceProblems(all, news, PAGE_ONLY).filter((p) => p.includes('covered by news'))).toHaveLength(2);
  });

  it('every app in the estate can be read, or says why not', () => {
    const read = APP_READS.map((a) => a.key);
    for (const key of REGISTRY_KEYS) expect([key, read.includes(key), key in APPS_NOT_READ].filter((x) => x === true), `${key}: add it to $lib/projects/app-reads, to APP_READS or to APPS_NOT_READ`).toHaveLength(1);
    for (const key of [...read, ...Object.keys(APPS_NOT_READ)]) expect(REGISTRY_KEYS, `${key}: no such app any more`).toContain(key);
    for (const [key, why] of Object.entries(APPS_NOT_READ)) expect(why.length, key).toBeGreaterThan(12);
  });

  it('holds the decided page-only actions, and none of them has a tool in the manifest', () => {
    const keys = PAGE_ONLY.map((e) => e.key);
    expect(keys).toEqual(expect.arrayContaining(['action:pull-merge', 'action:app-release', 'action:alarm-raise', 'action:share-link-write', 'action:daydream-send', 'action:bank-reconnect', 'action:trip-decision']));
    const live = CAPABILITIES.filter((c) => c.status !== 'planned').flatMap((c) => c.tools);
    const held = /^(?:pulls?|pr)_(?:merge|close|revert)|^app_release|alarm_(?:raise|hold)|^share_(?:link_)?(?:create|revoke|password)|^daydream_(?:send|autonomy)|^bank_reconnect|^trip_(?:decide|decision)|^people_/;
    expect(live.filter((n) => held.test(n))).toEqual([]);
    // Whereabouts were held until John asked for them (2026-12-22): the owner's alone.
    expect(CAPABILITIES.find((c) => c.tools.includes('household_now'))).toMatchObject({ id: 'household', status: 'live', memberSafe: false });
  });

  it('keeps the page-only list out of the manifest JSON', () => {
    const generated = readFileSync(fileURLToPath(new URL('./capabilities.generated.json', import.meta.url)), 'utf8');
    expect(generated).not.toMatch(/page-?only|action:pull-merge|native:pair/i);
    expect(Object.keys(JSON.parse(generated)).sort()).toEqual(['capabilities', 'version']);
  });
});
