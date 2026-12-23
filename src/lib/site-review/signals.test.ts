import { describe, expect, it } from 'vitest';
import { assemble, flags, nextUnit, notMeasured, units, type RawSignals, type SurfaceLike } from './signals';

const s = (id: string, repo = 'SR-Main', kind = 'page'): SurfaceLike => ({ id, title: id, kind, repo, paths: id.startsWith('/') ? [id] : [] });
const list = [s('/'), s('/drive', 'SR-Drive'), s('/projects/spend', 'SR-Spend', 'project'), s('phone:home', 'SR-AppleApp', 'phone'), s('integration:github', 'SR-Main', 'integration')];
const at = (d: number) => new Date(Date.UTC(2026, 11, d)).toISOString();
const raw = (over: Partial<RawSignals> = {}): RawSignals => ({
  views: { mine: [{ path: '/drive', views: 4 }], all: [{ path: '/drive', views: 10 }, { path: '/drive/a', views: 1 }], mineBefore: [], allBefore: [] },
  releases: [{ repo: 'SR-Drive', at: at(2), title: 'Faster', surfaceId: null }, { repo: 'SR-Main', at: at(3), title: 'Poster', surfaceId: '/' }],
  reporting: ['SR-Drive', 'SR-Main'],
  asks: [],
  trouble: [],
  ...over,
});
const ownerOf = (p: string) => list.find((x) => x.paths.some((q) => q === p || p.startsWith(`${q}/`)))?.id ?? null;
const state = (over: Partial<RawSignals> = {}) => assemble(list, raw(over), ownerOf);

describe('assemble', () => {
  it('splits his visits from everyone else’s, and places a release from a one-surface repository', () => {
    const drive = state().get('/drive')!;
    expect(drive.use).toEqual({ mine: 4, others: 7, mineBefore: 0, othersBefore: 0 });
    expect(drive.changes).toMatchObject({ count: 1, titles: ['Faster'] });
  });

  it('says a signal nobody records is unmeasured, never nought', () => {
    const st = state();
    expect(st.get('/projects/spend')!.changes).toBeNull();
    expect(st.get('phone:home')!.use).toBeNull();
    expect(notMeasured(list[2], st.get('/projects/spend')!)).toEqual(['visits', 'releases']);
    const dark = state({ views: null }).get('/drive')!;
    expect(dark.use).toBeNull();
    expect(flags(list[1], dark)).not.toContain('Nobody opened it');
  });

  it('does not call an app dead when it reports no visits from anyone', () => {
    const quiet = state({ views: { mine: [], all: [{ path: '/', views: 3 }], mineBefore: [], allBefore: [] } });
    expect(quiet.get('/drive')!.use).toBeNull();
    expect(quiet.get('/')!.use).toMatchObject({ others: 3 });
  });

  it('flags a page nobody opened, and repeated asks', () => {
    const st = state({ asks: [1, 2, 3].map((d) => ({ at: at(d), text: 'x', surfaceId: '/' })) });
    expect(flags(list[0], st.get('/')!)).toEqual(['You asked for changes 3 times']);
    const main = [...list, s('/capture')];
    const views = { mine: [], all: [{ path: '/', views: 3 }], mineBefore: [], allBefore: [] };
    expect(flags(main[5], assemble(main, raw({ views }), ownerOf).get('/capture')!)).toEqual(['Nobody opened it']);
  });
});

describe('whose turn it is', () => {
  const st = state({ asks: Array.from({ length: 5 }, (_, i) => ({ at: at(i + 1), text: 'x', surfaceId: '/' })) });
  const all = units(list, st);

  it('gives a busy surface its own review and covers every other one in a group', () => {
    expect(all.find((u) => u.id === '/')).toMatchObject({ every: 30 });
    expect(new Set(all.flatMap((u) => u.surfaceIds))).toEqual(new Set(list.map((x) => x.id)));
  });

  it('starts with the busiest, waits its days, then lets the most overdue go first', () => {
    const now = new Date(at(20));
    expect(nextUnit(all, {}, now)?.id).toBe('/');
    const done = Object.fromEntries(all.map((u) => [u.id, at(19)]));
    expect(nextUnit(all, done, now)).toBeNull();
    expect(nextUnit(all, { ...done, '/': new Date(Date.UTC(2026, 10, 10)).toISOString() }, now)?.id).toBe('/');
  });
});
