import { describe, expect, it } from 'vitest';
import { startHandoff } from '$lib/selfimprove/handoff';
import type { SurfaceState } from './signals';
import { findings, lineOf, plotUnits, reviewDays, sayOf, streetOf, suggestions, surfaceRows, WINDOWS } from './view';

const st = (id: string, over: Partial<SurfaceState> = {}): [string, SurfaceState] => [id, { id, use: { mine: 1, others: 0, mineBefore: 0, othersBefore: 0 }, changes: { count: 0, last: null, titles: [] }, asks: [], trouble: [], ...over }];
const s = (id: string, kind = 'page') => ({ id, title: id, kind, repo: 'SR-Main', paths: id.startsWith('/') ? [id] : [] });
const use = (mine: number, others = 0) => ({ use: { mine, others, mineBefore: 0, othersBefore: 0 } });
const fail = { trouble: [{ what: 'It failed', count: 2, last: '2026-12-01' }] };
const ask = { asks: [{ at: '2026-12-01', text: 'x' }] };

const list = [s('/a'), s('/b'), s('/c'), s('/d'), s('phone:x', 'phone'), s('integration:y', 'integration')];
const states = new Map([st('/a', use(90)), st('/b', { ...use(0), ...ask }), st('/c', { ...use(3, 7), ...fail }), st('/d', { use: null }), st('phone:x', { use: null }), st('integration:y', { use: null, changes: null, ...fail })]);

describe('the site page’s rows', () => {
  it('puts what failed first, then what he asked about, and the quiet ones last', () => {
    const rows = surfaceRows(list, states);
    expect(rows.map((r) => r.id)).toEqual(['/c', 'integration:y', '/b', '/d', '/a', 'phone:x']);
    expect(rows.find((r) => r.id === '/d')).toMatchObject({ mine: null, notes: ['Does not count visits'] });
    // A phone screen has never been counted: that is not news.
    expect(rows.find((r) => r.id === 'phone:x')!.notes).toEqual([]);
  });

  it('says “nothing counts it” and “nobody opened it” differently', () => {
    const say = (id: string, missing: string[] = []) => sayOf(surfaceRows(list, states).find((r) => r.id === id)!, missing);
    expect(say('/d')).toBe('Nothing counts visits here.');
    expect(say('/d', ['visits'])).toBe('Visits could not be read just now.');
    expect(say('/b')).toBe('Nobody opened it. You asked for one change.');
    expect(say('/c')).toBe('It failed. You opened it 3 times, others 7 times.');
    expect(say('integration:y')).toBe('It failed.');
  });
});

describe('the street', () => {
  const street = streetOf(list, states);
  const plot = (id: string) => street.plots.find((p) => p.id === id)!;
  it('has every surface once, and says how many visits a window is', () => {
    expect(street.plots.map((p) => p.id).sort()).toEqual(list.map((x) => x.id).sort());
    expect(street.per).toBe(2);
    expect(plot('/a')).toMatchObject({ lit: WINDOWS, cols: 5, floors: 9, counted: true, smoke: false });
    expect(street.units).toBeCloseTo(street.plots.reduce((n, p) => n + plotUnits(p), 0), 5);
  });
  it('draws no visits dark, no counter as an outline, and a failure with smoke', () => {
    expect(plot('/b')).toMatchObject({ lit: 0, floors: 1, counted: true });
    expect(plot('/d')).toMatchObject({ lit: 0, counted: false });
    expect(plot('/c').smoke && plot('integration:y').smoke).toBe(true);
  });
  it('one visit is a lit window, however busy the busiest is', () => {
    expect(streetOf([s('/a'), s('/b')], new Map([st('/a', use(9000)), st('/b', use(1))])).plots[1].lit).toBe(1);
  });
  it('stands with more services than buildings, and with none of either', () => {
    expect(streetOf([s('/a'), s('integration:1', 'integration'), s('integration:2', 'integration')], new Map([st('/a'), st('integration:1'), st('integration:2')])).plots).toHaveLength(3);
    expect(streetOf([], new Map())).toEqual({ per: 1, plots: [], units: 0 });
  });
});

describe('the line', () => {
  const at = '2026-12-01T09:00:00Z';
  const measure = { what: 'Opens in thirty days', now: '2', target: '6' };
  const h = (over: object) => startHandoff({ repo: 'SR-Main', at, measure, ...over });
  it('puts his test first and works out where each one is', () => {
    const items = lineOf([
      { slug: 'q', title: 'Q', handoff: h({}) },
      { slug: 'l', title: 'L', handoff: h({ state: 'live', liveAt: at }) },
      { slug: 'w', title: 'W', handoff: h({ state: 'live', liveAt: at, worked: { at, result: 'partly', now: '4', why: 'Four of six.' } }) },
      { slug: 'r', title: 'R', handoff: h({ state: 'ready', prUrl: 'https://github.com/zerosumpain/SR-Main/pull/1' }) },
      { slug: 'b', title: 'B', handoff: h({ state: 'building' }) },
    ]);
    expect(items.map((i) => [i.slug, i.stop])).toEqual([['r', 2], ['b', 1], ['q', 0], ['l', 3], ['w', 4]]);
    expect(items[0].link).toContain('/pull/1');
    expect(items[2]).toMatchObject({ where: 'Waiting for Claude Code, in SR-Main, since 1 Dec.', promise: 'Opens in thirty days: from 2 to 6.', link: null });
    expect(items[3].where).toBe('Live since 1 Dec. It is checked on 31 Dec.');
    expect(items[4]).toMatchObject({ worked: 'partly', where: 'It partly worked. Four of six.' });
  });
});

describe('the days', () => {
  const run = (at: string, ideas: boolean[], over = {}) => ({ at, title: 'Drive', ideas: ideas.map((shown, i) => ({ title: `i${i}`, shown, why: 'w', noteId: shown ? 'n1' : null })), nothing: null, error: null, ...over });
  const now = new Date('2026-12-23T08:00:00Z');
  it('is thirty days, today last, and tells a day off from a day with nothing found', () => {
    const days = reviewDays([run('2026-12-23T06:00:00Z', [true, false, false]), run('2026-12-22T06:00:00Z', []), run('2026-12-20T06:00:00Z', [], { error: 'It could not open the code.' }), run('2026-10-01T06:00:00Z', [true])], now);
    expect(days).toHaveLength(30);
    expect(days[0].label).toBe('24 Nov');
    expect(days.at(-1)).toMatchObject({ label: 'Today', looked: 'Drive', through: 1, rejected: 2, say: '1 reached you, 2 rejected.' });
    expect(days.at(-2)).toMatchObject({ looked: 'Drive', through: 0, say: 'It put nothing forward.' });
    expect(days.at(-3)).toMatchObject({ looked: null, say: 'No review ran.' });
    expect(days.at(-4)!.say).toBe('It could not finish. It could not open the code.');
    expect(days.reduce((n, d) => n + d.through, 0)).toBe(1);
  });
  it('keeps a review just after midnight on the London day', () => {
    expect(reviewDays([run('2026-06-30T23:30:00Z', [true])], new Date('2026-07-01T09:00:00Z')).at(-1)!.through).toBe(1);
  });
  it('gives each idea its answer', () => {
    expect(suggestions([run('2026-12-23T06:00:00Z', [true, false])], { n1: 'yes' }, (id) => `/n/${id}`)).toEqual([{ title: 'i0', page: 'Drive', when: '23 Dec', href: '/n/n1', why: 'w', answer: 'yes' }]);
  });
});

describe('the month', () => {
  it('sorts what was counted into what it means', () => {
    const f = findings(surfaceRows(list, states));
    expect(f.failing.map((x) => x.title)).toEqual(['/c', 'integration:y']);
    expect(f.opened).toEqual([{ title: '/a', href: '/a', n: 90 }, { title: '/c', href: '/c', n: 3 }]);
    expect(f.asked).toEqual([{ title: '/b', href: '/b', n: 1 }]);
    expect(f.unopened.map((x) => x.title)).toEqual(['/b']);
    expect(f.blind.map((x) => x.title)).toEqual(['/d']);
  });
});
