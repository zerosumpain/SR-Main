import { describe, expect, it } from 'vitest';
import type { PackPlace } from './decisions';
import type { PlannedDay, PlannedStop, SolvedPlan, Wish } from './model';
import { fullerOps, rankerFor } from './proposals';
import { freeHalves, layOut, shapeSize } from './shapes';
import { mismatches, NO_TASTE, openParts, placeCost, roundOut, samePlace, suggestTrip, sunsetOf, tasteFrom, wetOn, type TripContext } from './suggest';
import { computeGap } from './ideas';

const HOME = { lat: 41.8986, lng: 12.4699 };
const stop = (id: string, kind: PlannedStop['kind'], arriveMin: number, departMin: number, stage: PlannedStop['stage'], location = HOME): PlannedStop => ({ id, kind, wishId: kind === 'wish' ? id : null, title: id, location, arriveMin, departMin, waitSec: 0, locked: false, bookingId: null, warnings: [], stage });
/** A day as the old shapes left it: one sight, then nothing after lunch. */
const day = (date: string, sight: string): PlannedDay => ({
  date, stayId: 's', warnings: [], legs: [],
  stops: [stop(`stay:${date}:start`, 'stay', 540, 540, 'morning'), stop(sight, 'wish', 560, 700, 'morning'), stop(`meal:${date}:lunch`, 'meal', 720, 780, 'lunch'), stop(`stay:${date}:rest`, 'stay', 800, 1140, 'afternoon'), stop(`meal:${date}:dinner`, 'meal', 1140, 1215, 'evening'), stop(`stay:${date}:end`, 'stay', 1230, 1230, 'evening')],
});
const PLAN: SolvedPlan = { days: [day('2027-02-22', 'forum'), day('2027-02-23', 'vatican')], dropped: [], warnings: [], score: 0 };
const wish = (id: string): Wish => ({ id, title: id, place: { name: id, location: HOME, osmId: null, address: null }, priority: 'nice', durationSec: 3600, partOfDay: 'any', fixedDate: null, fixedStartMin: null, locked: false, suggested: false, skipped: false, facts: null, note: null, sortHint: 0 });
const pp = (id: string, extra: Partial<PackPlace> = {}, northM = 100): PackPlace => ({
  id, name: id, kind: 'sight', tags: [], place: { name: id, location: { lat: HOME.lat + northM / 111_000, lng: HOME.lng }, osmId: null, address: null }, why: null, neighbourhood: null, durationMin: 60, indoor: null, kidFriendly: null, costText: null,
  lessVisited: false, bookingRequired: null, bookAheadDays: null, facts: null, image: null, wikidata: null, sources: [], status: 'candidate', rejectReason: null, wishId: null, checkedAt: null, ...extra,
});
const ctx = (places: PackPlace[], extra: Partial<TripContext> = {}): TripContext => ({ plan: PLAN, wishes: [wish('forum'), wish('vatican')], bookings: [], places, calendar: [], taste: NO_TASTE, today: '2027-01-01', anchor: HOME, ...extra });

describe('what they like', () => {
  it('reads likes, needs and children, and does not take a dislike for a like', () => {
    const t = tasteFrom({ travellers: [{ name: 'Ana', relation: null, notes: [] }, { name: 'Sam', relation: null, notes: [], age: 9 }], preferences: [{ text: 'Hates early starts', source: 'memory' }, { text: 'Likes a long lunch on holiday', source: 'memory' }, { text: 'Bored of churches', source: 'memory' }], constraints: [{ text: 'Partner is vegetarian', source: 'memory' }] } as never, 'We love food markets; the Vatican is a must');
    expect(t).toMatchObject({ children: ['Sam'], vegetarian: true, lateStart: true, longLunch: true, shortWalks: false });
    expect([...t.likes]).toEqual(['market']);
  });
});

describe('weighing a place', () => {
  const slot = (stage: 'morning' | 'afternoon' | 'evening', freeMin = 300) => ({ date: '2027-02-22', stage, gap: { date: '2027-02-22', stage, before: { stopId: 'a', title: '', location: HOME, min: 840 }, after: { stopId: 'b', title: '', location: HOME, min: 840 + freeMin }, freeMin, meal: null, replacesStopId: null } });
  const base = { taste: NO_TASTE, dayKinds: [], wet: false, daysAway: 30 };
  const cost = (p: PackPlace, s = slot('afternoon'), c: Parameters<typeof placeCost>[3] = base) => placeCost(p, s, 300, c).cost;

  it('a ten-minute column does not beat a museum for an empty afternoon', () => {
    expect(cost(pp('column', { durationMin: 10 }))).toBeGreaterThan(cost(pp('museum', { kind: 'museum', durationMin: 90 })));
  });
  it('no church after dinner, no third of a kind, nothing outdoors in the rain', () => {
    expect(cost(pp('c', { kind: 'church' }), slot('evening'))).toBeGreaterThan(cost(pp('v', { kind: 'viewpoint' }), slot('evening')));
    expect(cost(pp('s'), slot('afternoon'), { ...base, dayKinds: ['sight', 'sight'] })).toBeGreaterThan(cost(pp('m', { kind: 'museum' }), slot('afternoon'), { ...base, dayKinds: ['sight', 'sight'] }));
    const wet = { ...base, wet: true };
    expect(cost(pp('park', { kind: 'park' }), slot('afternoon'), wet)).toBeGreaterThan(cost(pp('in', { indoor: true }), slot('afternoon'), wet));
  });
  it('says why, the strongest reason first', () => {
    const taste = { ...NO_TASTE, likes: new Set(['market']), children: ['Sam'] };
    expect(placeCost(pp('m', { kind: 'market', kidFriendly: true }), slot('afternoon'), 300, { ...base, taste }).reasons).toEqual(['You like markets', 'Good for Sam']);
  });
  it('out in the country, rain matters more than a few miles', () => {
    const wet = { ...base, wet: true };
    const drive = (p: PackPlace, m: number) => placeCost(p, slot('afternoon'), m, wet).cost;
    expect(drive(pp('ridge', { kind: 'viewpoint' }), 9_000)).toBeGreaterThan(drive(pp('museum', { kind: 'museum', indoor: true }), 17_000));
  });
  it('a place that had to be booked weeks ago is a poor idea', () => {
    expect(cost(pp('b', { bookAheadDays: 30 }), slot('afternoon'), { ...base, daysAway: 5 })).toBeGreaterThan(cost(pp('b', { bookAheadDays: 30 })));
  });
  it('knows a wet day from a dry one', () => {
    const cal = (text: string) => [{ date: '2027-02-22', kind: 'weather' as const, text, placeId: null, sources: [] }];
    expect(wetOn(cal('Rain likely in the afternoon'), '2027-02-22')).toBe(true);
    expect(wetOn(cal('Dry and mild'), '2027-02-22')).toBe(false);
    expect(wetOn(cal('Rain likely'), '2027-02-23')).toBe(false);
  });
});

describe('one place, two names', () => {
  const at = (m: number) => ({ lat: HOME.lat + m / 111_000, lng: HOME.lng });
  it('is one place', () => {
    expect(samePlace({ name: 'Trajan’s Forum', location: at(0), eats: false }, { name: 'Forum of Trajan', location: at(80), eats: false })).toBe(true);
    expect(samePlace({ name: 'Castel Sant’Angelo', location: at(0), eats: false }, { name: 'Castle of the Holy Angel', location: at(10), eats: false })).toBe(true);
    expect(samePlace({ name: 'Roman Forum', location: at(0), eats: false }, { name: 'Trajan’s Forum', location: at(150), eats: false })).toBe(false);
    expect(samePlace({ name: 'Galleria Borghese', location: at(0), eats: false }, { name: 'Villa Borghese', location: at(600), eats: false })).toBe(false);
    expect(samePlace({ name: 'Museo', location: at(0), eats: false }, { name: 'Café del Museo', location: at(5), eats: true })).toBe(false);
  });
});

describe('ideas for the open parts', () => {
  const places = [pp('gallery', { kind: 'museum', durationMin: 90 }), pp('garden', { kind: 'park' }, 300), pp('tower', { kind: 'viewpoint' }, 500), pp('trattoria', { kind: 'food' }), pp('osteria', { kind: 'food' }, 200), pp('bistro', { kind: 'food' }, 300), pp('trattoria2', { kind: 'food' }, 400)];

  it('an unchosen lunch and dinner and an empty afternoon are open; a morning out is not', () => {
    expect(openParts(PLAN, PLAN.days[0], (p, d, s) => computeGap(p, d, s)).map((o) => [o.stage, o.meal])).toEqual([['lunch', true], ['afternoon', false], ['evening', true]]);
  });
  it('offers up to three each, food for meals only, and never the same place twice', () => {
    const t = ctx(places);
    const out = suggestTrip(t, rankerFor(t));
    const ids = out.filter((o) => !o.meal).flatMap((o) => o.ideas.map((i) => i.placeId));
    for (const d of PLAN.days) {
      const eat = out.filter((o) => o.date === d.date && o.meal).flatMap((o) => o.ideas.map((i) => i.placeId));
      expect(new Set(eat).size).toBe(eat.length);
      expect(eat.length).toBeGreaterThan(0);
    }
    expect(new Set(ids).size).toBe(ids.length);
    for (const o of out) for (const i of o.ideas) expect(i.kind === 'food').toBe(o.meal);
    expect(out.find((o) => o.stage === 'afternoon')!.ideas.length).toBe(3);
  });
  it('says nothing about days that have gone', () => {
    const t = ctx(places, { today: '2027-02-23' });
    expect(suggestTrip(t, rankerFor(t)).every((o) => o.date === '2027-02-23')).toBe(true);
  });
  it('fills a day, or every day, with each place once', () => {
    const one = fullerOps(ctx(places), 'normal', '2027-02-22');
    if (!one.ok) throw new Error(one.error);
    const wishes = one.ops.map((o) => (o.op === 'addWish' ? o.wish : null)!);
    expect(wishes.every((w) => w.fixedDate === '2027-02-22')).toBe(true);
    expect(wishes.filter((w) => w.partOfDay === 'afternoon').length).toBe(2);
    expect(wishes.filter((w) => w.replacesMeal).map((w) => w.replacesMeal)).toEqual(['lunch', 'dinner']);
    const all = fullerOps(ctx(places), 'normal', null);
    expect(all.ok && new Set(all.added).size === all.added.length && all.added.length > one.added.length).toBe(true);
    expect(fullerOps(ctx([]), 'normal', null)).toMatchObject({ ok: false, status: 409 });
  });
});

describe('far places', () => {
  it('says how far, not a four-hour walk', () => {
    const ideas = suggestTrip(ctx([pp('abbey', { kind: 'museum' }, 12_000)]), rankerFor(ctx([]))).flatMap((o) => o.ideas);
    expect(ideas[0]).toMatchObject({ walkMin: null, awayKm: 12, ways: [{ mode: 'drive', min: 25 }] });
  });

  it('a walk from near the door is the best idea; a ride only with a bike; neither after dark', () => {
    const slot = (min: number) => ({ date: '2027-02-22', stage: 'afternoon' as const, gap: { date: '2027-02-22', stage: 'afternoon' as const, before: { stopId: 'a', title: '', location: HOME, min }, after: { stopId: 'b', title: '', location: HOME, min: min + 240 }, freeMin: 240, meal: null, replacesStopId: null } });
    const base = { taste: NO_TASTE, dayKinds: [], wet: false, daysAway: 30, modes: ['walk', 'drive'] as const, sunsetMin: 944 };
    const walk = pp('trail', { kind: 'walk', tags: ['route', 'walking'], durationMin: 70, indoor: false });
    const ride = pp('loop', { kind: 'experience', tags: ['route', 'cycling'], durationMin: 75, indoor: false });
    const museum = pp('museum', { kind: 'museum' });
    const cost = (p: PackPlace, min = 800, over = {}) => placeCost(p, slot(min), 1600, { ...base, ...over }).cost;
    expect(placeCost(walk, slot(800), 1600, base).reasons[0]).toBe('A walk from near the door');
    expect(cost(walk)).toBeLessThan(cost(museum));
    expect(cost(ride)).toBeGreaterThan(cost(museum));
    expect(cost(ride, 800, { modes: ['walk', 'cycle'] })).toBeLessThan(cost(museum));
    // Three o'clock, with the light gone at 15:44.
    expect(cost(walk, 900)).toBeGreaterThan(cost(museum, 900));
    expect(sunsetOf([{ date: null, kind: 'sun', text: 'Light from about 08:23 to 15:44', placeId: null, sources: [] }])).toBe(944);
  });
});

describe('whole-trip shapes', () => {
  const dates = ['2027-02-22', '2027-02-23', '2027-02-24', '2027-02-25', '2027-02-26'];
  const many = Array.from({ length: 40 }, (_, i) => pp(`p${i}`, { kind: (['sight', 'museum', 'park', 'church'] as const)[i % 4], durationMin: 45 }, i * 60));

  it('has a morning and an afternoon on every full day', () => {
    const out = roundOut([{ id: 'p0', date: dates[0] }, { id: 'p1', date: dates[1] }], many, dates, { pace: 'normal', taste: NO_TASTE, calendar: [], anchor: HOME });
    for (const d of dates) for (const part of ['morning', 'afternoon']) expect(out.some((p) => p.date === d && p.part === part), `${d} ${part}`).toBe(true);
    expect(new Set(out.map((p) => p.id)).size).toBe(out.length);
  });
  it('keeps everything that was chosen, on the day it was chosen for', () => {
    const chosen = many.slice(0, 9).map((p, i) => ({ id: p.id, date: dates[i % 5] }));
    const out = roundOut(chosen, many, dates, { pace: 'relaxed', taste: NO_TASTE, calendar: [] });
    for (const c of chosen) expect(out.find((p) => p.id === c.id)?.date).toBe(c.date);
  });
  it('a small city: no day is left empty while another holds six, and one place under two names goes in once', () => {
    const few = many.slice(0, 12);
    const chosen = [...few.map((p, i) => ({ id: p.id, date: dates[Math.min(3, Math.floor(i / 3))] })), { id: 'twin', date: dates[4] }];
    const twin = pp('twin', { name: 'p0', durationMin: 45 }, 0);
    const out = roundOut(chosen.slice(0, 12).map((c, i) => (i > 8 ? { ...c, date: dates[0] } : c)).concat(chosen[12]), [...few, twin], dates, { pace: 'normal', taste: NO_TASTE, calendar: [] });
    expect(out.map((p) => p.id)).not.toContain('twin');
    expect(out).toHaveLength(12);
    for (const d of dates.slice(0, 4)) expect(out.some((p) => p.date === d), d).toBe(true);
  });
  it('gives an empty last day first call on the places left over', () => {
    const chosen = many.slice(0, 8).map((p, i) => ({ id: p.id, date: dates[Math.floor(i / 2)] }));
    const out = roundOut(chosen, many.slice(0, 13), dates, { pace: 'normal', taste: NO_TASTE, calendar: [] });
    expect(out.some((p) => p.date === dates[4])).toBe(true);
    expect(out.map((p) => p.date)).toEqual([...out.map((p) => p.date)].sort());
  });
  it('leaves the travelling halves alone', () => {
    const halves = freeHalves(dates, [{ direction: 'outbound', departDate: dates[0], departMin: 500, arriveDate: dates[0], arriveMin: 11 * 60 }, { direction: 'return', departDate: dates[4], departMin: 12 * 60, arriveDate: dates[4], arriveMin: 900 }]);
    const s = layOut({ headline: 'x', why: '', placeIds: ['p3'], days: new Map([['p3', '']]), themes: new Map() }, many, dates, { pace: 'normal', halves });
    const at = (d: string) => s.placeIds.filter((id) => s.days.get(id) === d).map((id) => s.parts!.get(id));
    expect(at(dates[0])).not.toContain('morning');
    expect(at(dates[0])).toContain('afternoon');
    expect(at(dates[4])).toEqual([]);
  });
  it('is as big as the trip is long', () => {
    expect([shapeSize(2, 'normal'), shapeSize(5, 'normal'), shapeSize(14, 'packed')]).toEqual([14, 20, 36]);
  });
});

describe('what the notes say that the plan does not do', () => {
  it('early starts, unless the pace is already relaxed', () => {
    const taste = { ...NO_TASTE, lateStart: true };
    expect(mismatches(PLAN, taste, 'normal')).toMatchObject([{ key: 'late-start', pace: 'relaxed', text: 'You don’t like early starts, and 2 days begin before 09:45.' }]);
    expect(mismatches(PLAN, taste, 'relaxed')).toEqual([]);
    expect(mismatches(PLAN, NO_TASTE, 'normal')).toEqual([]);
  });
});
