// src/lib/home/presence/week-ahead.ts
//
// Where each person is likely to be over the next seven days, from what they
// have done on the same weekdays, and how often that has been right. PURE.
//
// The forecast (`forecast.ts`) says what happens next today, from routes. This
// looks further, from stays: how often someone goes to a place on a Tuesday,
// newer weeks counting for more, leaned towards how often they go on any weekday
// when there are few Tuesdays to go on. A day school was off says nothing about a
// day it is on, and a day spent far from home says nothing about one at home.
//
// It is asked by KIND of place, and not by place: "the shops on Sunday, usually
// Town". On the family's own stays, naming the exact place was right as often and
// called a third as many. School and work are always the place itself, and so is
// anywhere nobody has said the kind of.
//
// Every figure here is a habit and not a plan. The page says how often a
// "likely" has come true (`scoreAhead`: each of the last eight weeks predicted
// a week ahead, from only what came before), and nothing is said of a day the family is away.

import { awayOn, dayTypeOf, holidayOn, localClock, offWorkOn, type SchoolCalendar } from './forecast';
import type { Plan } from './diary';
import type { Category, Visit } from './patterns';
import { circularMedianMinute } from './stats';

const MINUTE = 60_000;
const DAY = 86_400_000;
/** A week a month old counts half of this week. */
const HALF_LIFE_DAYS = 28;
/**
 * Weeks' worth of "any day like it" mixed in with the weekday's own record, and a
 * third of a week of not going on top. Set on 80 days of the family's own stays
 * (2026-12-26): leaning less, and counting only from the first visit, called
 * places "likely" that were gone to 36% of the time. School hid it, being right
 * nine times in ten, which is why `scoreAhead` counts school apart.
 */
const LEAN = 3;
const DOUBT = 0.3;
/** Fewer days there than this is not a habit. */
const MIN_DAYS = 3;
/** Not been for this long, and it is over. */
const STALE_DAYS = 35;
/** A day the trail saw less of than this cannot say they did not go. */
const MIN_SEEN_MINS = 6 * 60;
export const LIKELY = 0.6;
export const POSSIBLE = 0.35;
export const AHEAD_DAYS = 7;
export const LEARN_DAYS = 90;

/** One person at one place, or one kind of place, on one day: first in to last out. */
export interface DayAt { subject: string; /** `kind:shops`, or a place's id. */ what: string; /** Where most of it was. */ placeId: string; category: Category; date: string; arrive: number; leave: number; with: string[] }

/** A day somebody's trail can speak for. `away`: it was spent far from home. */
export interface SeenDay { subject: string; date: string; away: boolean }

export const PARTS = [{ id: 'am', label: 'morning', from: 0, to: 720 }, { id: 'pm', label: 'afternoon', from: 720, to: 1020 }, { id: 'eve', label: 'evening', from: 1020, to: 1440 }] as const;
export type Part = (typeof PARTS)[number]['id'];
/** Out for less of a part of the day than this is not out in it. */
const PART_MINS = 20;
/** The subject a household's own habits are kept under. */
export const HOUSE = 'house';

export interface Learned { at: DayAt[]; seen: SeenDay[]; homeId: string | null; /** Out at all, morning, afternoon and evening. */ parts: DayAt[] }

const ITS_OWN: ReadonlySet<Category> = new Set(['school', 'work', 'other', 'unnamed', 'far', 'home']);
/** What a stay is counted as: its kind, or the place itself where the kind says nothing. */
export const whatOf = (placeId: string, category: Category): string => (ITS_OWN.has(category) ? placeId : `kind:${category}`);

const dateNoon = (date: string) => Date.parse(`${date}T12:00:00Z`);
export const weekdayOf = (date: string): number => (new Date(dateNoon(date)).getUTCDay() + 6) % 7;
export const plusDays = (date: string, n: number): string => new Date(dateNoon(date) + n * DAY).toISOString().slice(0, 10);
const daysApart = (a: string, b: string) => Math.round((dateNoon(b) - dateNoon(a)) / DAY);

/** Who was at the same thing at the same time. */
function company(list: DayAt[]): DayAt[] {
  const by = new Map<string, DayAt[]>();
  for (const x of list) { const k = `${x.date}|${x.placeId}`; by.set(k, [...(by.get(k) ?? []), x]); }
  for (const x of list) x.with = by.get(`${x.date}|${x.placeId}`)!.filter((o) => o.subject !== x.subject && Math.min(o.leave, x.leave) - Math.max(o.arrive, x.arrive) >= 10).map((o) => o.subject);
  return list;
}

/** Stays and seen days out of the visits. Home is where a day starts and ends, and not somewhere they go. */
export function learnFrom(visits: readonly Visit[], days: ReadonlyArray<{ subject: string; date: string; observed: number }>, homeId: string | null, isFar: (placeId: string) => boolean): Learned {
  const at = new Map<string, DayAt & { most: number }>(), parts = new Map<string, DayAt & { mins: number }>(), far = new Map<string, number>(), near = new Map<string, number>();
  for (const v of visits) {
    const placeId = v.venue?.parentId ?? v.placeId, k = `${v.subject}|${v.date}`;
    const tally = isFar(placeId) ? far : near;
    tally.set(k, (tally.get(k) ?? 0) + v.minutes);
    if (placeId === homeId) continue;
    const what = whatOf(placeId, v.category), id = `${k}|${what}`, leave = v.arriveMin + v.minutes, was = at.get(id);
    if (was) {
      was.arrive = Math.min(was.arrive, v.arriveMin); was.leave = Math.max(was.leave, leave);
      if (v.minutes > was.most) { was.most = v.minutes; was.placeId = placeId; }
    } else at.set(id, { subject: v.subject, what, placeId, category: v.category, date: v.date, arrive: v.arriveMin, leave, with: [], most: v.minutes });
    for (const p of PARTS) {
      const mins = Math.min(leave, p.to) - Math.max(v.arriveMin, p.from);
      if (mins <= 0) continue;
      const pid = `${k}|${p.id}`, had = parts.get(pid);
      if (had) had.mins += mins;
      else parts.set(pid, { subject: v.subject, what: p.id, placeId: p.id, category: 'other', date: v.date, arrive: Math.max(v.arriveMin, p.from), leave: Math.min(leave, p.to), with: [], mins });
    }
  }
  return {
    at: company([...at.values()].map(({ most: _, ...x }) => x)), homeId, parts: [...parts.values()].filter((x) => x.mins >= PART_MINS).map(({ mins: _, ...x }) => x),
    seen: days.filter((d) => d.observed >= MIN_SEEN_MINS).map((d) => { const k = `${d.subject}|${d.date}`; return { subject: d.subject, date: d.date, away: (far.get(k) ?? 0) > (near.get(k) ?? 0) }; }),
  };
}

/** The household as one: somebody went, whoever it was. */
export function asHouse(l: Learned): Learned {
  const at = new Map<string, DayAt>(), seen = new Map<string, SeenDay[]>();
  for (const x of l.at) {
    const k = `${x.date}|${x.what}`, was = at.get(k);
    if (was) { was.arrive = Math.min(was.arrive, x.arrive); was.leave = Math.max(was.leave, x.leave); was.with = [...new Set([...was.with, x.subject])]; }
    else at.set(k, { ...x, subject: HOUSE, with: [x.subject] });
  }
  for (const d of l.seen) seen.set(d.date, [...(seen.get(d.date) ?? []), d]);
  return { at: [...at.values()], parts: [], homeId: l.homeId, seen: [...seen].map(([date, ds]) => ({ subject: HOUSE, date, away: ds.filter((d) => d.away).length > ds.length / 2 })) };
}

export interface Expected {
  subject: string;
  what: string;
  /** Where it has been, most often first, with each one's share of the days. */
  places: Array<{ placeId: string; share: number }>;
  category: Category;
  date: string;
  /** 0 to 1. */
  chance: number;
  /** Went on this many of the days like it, out of this many. Counted, not weighted: it is for saying. */
  went: number;
  of: number;
  /** Minutes of the day: usual, and where four in five fall. */
  arrive: number;
  arriveFrom: number;
  arriveTo: number;
  leave: number;
  /** Usually there with them. */
  with: string[];
}

const quant = (v: number[], q: number) => { const s = [...v].sort((a, b) => a - b); return s[Math.min(s.length - 1, Math.max(0, Math.round(q * (s.length - 1))))]; };

/** What someone usually does on a day like `date`, from days before `asOf`. */
export function expectedOn(l: Learned, date: string, asOf: string, cal: SchoolCalendar, min = POSSIBLE): Expected[] {
  const weekday = weekdayOf(date), type = dayTypeOf(weekday), off = holidayOn(cal, date) != null;
  const out: Expected[] = [];
  const seen = new Map<string, SeenDay[]>();
  for (const d of l.seen) if (d.date < asOf && daysApart(d.date, asOf) <= LEARN_DAYS && !d.away) seen.set(d.subject, [...(seen.get(d.subject) ?? []), d]);
  const places = new Map<string, DayAt[]>();
  for (const x of l.at) if (x.date < asOf && daysApart(x.date, asOf) <= LEARN_DAYS) { const k = `${x.subject}|${x.what}`; places.set(k, [...(places.get(k) ?? []), x]); }
  for (const list of places.values()) {
    const { subject, what } = list[0], last = list.reduce((m, x) => (x.date > m ? x.date : m), '');
    const isSchool = cal.schoolIds.has(what);
    const isWork = !!cal.workIds?.has(what);
    if (list.length < MIN_DAYS || (off && isSchool) || awayOn(cal, subject, date) || (isWork && offWorkOn(cal, subject, date))) continue;
    // The holidays do not count against a school, nor against how long since they went.
    const idle = Array.from({ length: Math.max(0, daysApart(last, asOf) - 1) }, (_, i) => plusDays(last, i + 1)).filter((d) => !(isSchool && holidayOn(cal, d))).length;
    if (idle > STALE_DAYS) continue;
    // Every day like it in the window, and not only since they first went: three visits in a fortnight is not a habit yet.
    const could = (seen.get(subject) ?? []).filter((d) => dayTypeOf(weekdayOf(d.date)) === type && !(isSchool && holidayOn(cal, d.date)) && !awayOn(cal, subject, d.date) && !(isWork && offWorkOn(cal, subject, d.date)));
    const went = new Map(list.map((x) => [x.date, x]));
    let hit = 0, all = 0, dayHit = 0, dayAll = 0;
    for (const d of could) {
      const w = 0.5 ** (daysApart(d.date, asOf) / HALF_LIFE_DAYS), yes = went.has(d.date) ? w : 0;
      all += w; hit += yes;
      if (weekdayOf(d.date) === weekday) { dayAll += w; dayHit += yes; }
    }
    if (!all) continue;
    // One spare day of not going: three out of three is not certain.
    const usual = hit / (all + 1), chance = (dayHit + LEAN * usual) / (dayAll + LEAN + DOUBT);
    if (chance < min) continue;
    const same = list.filter((x) => weekdayOf(x.date) === weekday), like = list.filter((x) => dayTypeOf(weekdayOf(x.date)) === type);
    const from = same.length >= 3 ? same : like.length ? like : list;
    const arrive = Math.round(circularMedianMinute(from.map((x) => x.arrive)));
    const days = could.filter((d) => weekdayOf(d.date) === weekday);
    const others = new Map<string, number>(), where = new Map<string, number>();
    for (const x of from) { for (const s of x.with) others.set(s, (others.get(s) ?? 0) + 1); where.set(x.placeId, (where.get(x.placeId) ?? 0) + 1); }
    out.push({
      subject, what, places: [...where].sort((a, b) => b[1] - a[1]).slice(0, 3).map(([placeId, n]) => ({ placeId, share: Math.round((n / from.length) * 100) / 100 })), category: list.at(-1)!.category, date, chance: Math.round(chance * 100) / 100,
      went: days.filter((d) => went.has(d.date)).length, of: days.length,
      arrive, arriveFrom: Math.round(quant(from.map((x) => x.arrive), 0.1)), arriveTo: Math.round(quant(from.map((x) => x.arrive), 0.9)),
      leave: Math.round(arrive + quant(from.map((x) => x.leave - x.arrive), 0.5)),
      with: [...others].filter(([, n]) => n >= from.length * 0.6).map(([s]) => s),
    });
  }
  return out.sort((a, b) => a.arrive - b.arrive || b.chance - a.chance);
}

// ── The house ───────────────────────────────────────────────────────────────

export type HouseHour = { empty: number; full: number; days: number };
export interface HouseWindow { from: number; to: number; share: number; days: number }

/** Share of the days like this one on which, hour by hour, nobody was in, and everybody was. */
export function houseOn(visits: readonly Visit[], l: Learned, date: string, asOf: string, cal: SchoolCalendar): HouseHour[] {
  const weekday = weekdayOf(date), off = holidayOn(cal, date) != null, type = dayTypeOf(weekday);
  const people = [...new Set(l.seen.map((d) => d.subject))];
  const like = (d: string) => dayTypeOf(weekdayOf(d)) === type && (type === 'weekend' || (holidayOn(cal, d) != null) === off);
  const by = new Map<string, Set<string>>();
  for (const d of l.seen) if (d.date < asOf && daysApart(d.date, asOf) <= LEARN_DAYS && !d.away && like(d.date)) by.set(d.date, (by.get(d.date) ?? new Set()).add(d.subject));
  let days = [...by].filter(([, s]) => s.size === people.length).map(([d]) => d);
  // Tuesdays, when there are enough of them; else any day like it.
  const same = days.filter((d) => weekdayOf(d) === weekday);
  if (same.length >= 4) days = same;
  const atHome = visits.filter((v) => v.placeId === l.homeId);
  const want = new Set(days), in_ = new Map<string, Set<string>>();
  for (const v of atHome) for (let t = Math.floor(v.start / (30 * MINUTE)) * 30 * MINUTE; t < v.end; t += 30 * MINUTE) {
    const c = localClock(Math.max(t, v.start));
    if (c.minute % 60 >= 30 || !want.has(c.date)) continue;
    const k = `${c.date}|${Math.floor(c.minute / 60)}`;
    in_.set(k, (in_.get(k) ?? new Set()).add(v.subject));
  }
  return Array.from({ length: 24 }, (_, h) => {
    let all = 0, empty = 0, full = 0;
    for (const d of days) { const w = 0.5 ** (daysApart(d, asOf) / HALF_LIFE_DAYS), n = in_.get(`${d}|${h}`)?.size ?? 0; all += w; if (!n) empty += w; if (n === people.length) full += w; }
    return { empty: all ? empty / all : 0, full: all ? full / all : 0, days: days.length };
  });
}

/** Stretches of the waking day when it is usually so. */
export function windowsOf(hours: readonly HouseHour[], key: 'empty' | 'full', min = LIKELY, from = 7, to = 23): HouseWindow[] {
  const out: HouseWindow[] = [];
  for (let h = from; h < to; h++) {
    if (hours[h].days < 3 || hours[h][key] < min) continue;
    const last = out.at(-1);
    if (last && last.to === h * 60) { last.to = (h + 1) * 60; last.share = Math.min(last.share, hours[h][key]); }
    else out.push({ from: h * 60, to: (h + 1) * 60, share: hours[h][key], days: hours[h].days });
  }
  return out.map((w) => ({ ...w, share: Math.round(w.share * 100) / 100 }));
}

// ── The week ────────────────────────────────────────────────────────────────

export interface AheadDay {
  date: string;
  weekday: number;
  /** School is off, and the calendar's word for why. */
  off: string | null;
  /** Everybody is away: nothing is predicted. */
  away: string | null;
  /** Somebody is, and what takes them. */
  gone?: Array<{ subject: string; title: string }>;
  /** Not at work, by the diary. */
  offWork?: string[];
  /** In the diary, and somebody has to be there. */
  plans?: Plan[];
  expected: Expected[];
  /** Somebody from home, whoever it is. */
  house: Expected[];
  /** Each person's chance of being out, by part of the day. */
  out: Record<string, Record<Part, number>>;
  empty: HouseWindow[];
  full: HouseWindow[];
}

/** What the diary says of a day, about these people. */
export function diaryOn(date: string, people: readonly string[], cal: SchoolCalendar, plans: readonly Plan[]): Required<Pick<AheadDay, 'gone' | 'offWork' | 'plans'>> & { away: string | null } {
  const gone = people.flatMap((subject) => { const a = awayOn(cal, subject, date); return a ? [{ subject, title: a.title }] : []; });
  return {
    gone, away: gone.length && gone.length === people.length ? gone[0].title : null,
    offWork: people.filter((s) => offWorkOn(cal, s, date) && !gone.some((g) => g.subject === s)), plans: plans.filter((p) => p.date === date),
  };
}

export function weekAhead(everyone: Learned, visits: readonly Visit[], today: string, cal: SchoolCalendar, plans: readonly Plan[] = [], days = AHEAD_DAYS): AheadDay[] {
  const all = [...new Set(everyone.seen.map((d) => d.subject))];
  return Array.from({ length: days }, (_, i) => {
    const date = plusDays(today, i), diary = diaryOn(date, all, cal, plans), trip = diary.away, off = holidayOn(cal, date);
    // The house is whoever is left in it.
    const here = new Set(all.filter((s) => !diary.gone.some((g) => g.subject === s))), people = [...here];
    const l = here.size === all.length ? everyone : { ...everyone, at: everyone.at.filter((x) => here.has(x.subject)), seen: everyone.seen.filter((x) => here.has(x.subject)), parts: everyone.parts.filter((x) => here.has(x.subject)) };
    const house = asHouse(l), partly = { ...l, at: l.parts };
    const hours = trip ? null : houseOn(here.size === all.length ? visits : visits.filter((v) => here.has(v.subject)), l, date, today, cal);
    // School fills the morning and the afternoon, and there is none: only like days can say.
    const like = off && dayTypeOf(weekdayOf(date)) === 'weekday' ? { ...partly, seen: partly.seen.filter((d) => holidayOn(cal, d.date) != null) } : { ...partly, seen: partly.seen.filter((d) => dayTypeOf(weekdayOf(d.date)) === 'weekend' || holidayOn(cal, d.date) == null) };
    const odds = trip ? [] : expectedOn(like, date, today, cal, 0);
    return {
      date, weekday: weekdayOf(date), off: off ? off.label ?? 'School is off' : null, ...diary,
      expected: trip ? [] : expectedOn(l, date, today, cal), house: trip ? [] : expectedOn(house, date, today, cal),
      out: trip ? {} : Object.fromEntries(people.map((p) => [p, Object.fromEntries(PARTS.map((x) => [x.id, odds.find((e) => e.subject === p && e.what === x.id)?.chance ?? 0])) as Record<Part, number>])),
      empty: hours ? windowsOf(hours, 'empty') : [], full: hours && !diary.gone.length ? windowsOf(hours, 'full', LIKELY, 9, 21) : [],
    };
  });
}

// ── How good it has been ────────────────────────────────────────────────────

export interface AheadScore {
  from: string;
  to: string;
  /** Said "likely", and they went: school, and everywhere else. */
  school: { right: number; of: number };
  likely: { right: number; of: number };
  /** Said "possible", and they went. */
  possible: { right: number; of: number };
  /** Stays anywhere but school, at places they had been to at least three times, and how many were called likely. */
  went: { called: number; of: number };
  /** Median minutes between the usual arrival and the real one, when they went. */
  arriveOut: number | null;
  /** For comparison: "the same as this day last week", school left out, and how often that is right. */
  lastWeek: { right: number; of: number };
}

/** Each day of the last `days`, predicted a week ahead from only what came before, against what happened. */
export function scoreAhead(l: Learned, today: string, cal: SchoolCalendar, days = 56, lead = 7): AheadScore {
  const s: AheadScore = { from: plusDays(today, -days), to: plusDays(today, -1), school: { right: 0, of: 0 }, likely: { right: 0, of: 0 }, possible: { right: 0, of: 0 }, went: { called: 0, of: 0 }, arriveOut: null, lastWeek: { right: 0, of: 0 } };
  const seen = new Map(l.seen.map((d) => [`${d.subject}|${d.date}`, d])), real = new Map(l.at.map((x) => [`${x.subject}|${x.what}|${x.date}`, x]));
  const out: number[] = [];
  for (let i = days; i >= 1; i--) {
    const date = plusDays(today, -i), asOf = plusDays(date, 1 - lead), called = new Set<string>();
    for (const e of expectedOn(l, date, asOf, cal)) {
      const d = seen.get(`${e.subject}|${date}`);
      if (!d || d.away) continue;
      const x = real.get(`${e.subject}|${e.what}|${date}`), box = e.chance < LIKELY ? s.possible : cal.schoolIds.has(e.what) ? s.school : s.likely;
      box.of++;
      if (x) { box.right++; out.push(Math.abs(x.arrive - e.arrive)); }
      if (e.chance >= LIKELY) called.add(`${e.subject}|${e.what}`);
    }
    for (const x of l.at) {
      const before = l.at.filter((o) => o.subject === x.subject && o.what === x.what && o.date < asOf);
      const other = !cal.schoolIds.has(x.what);
      if (other && x.date === date && !seen.get(`${x.subject}|${date}`)?.away && before.length >= MIN_DAYS) { s.went.of++; if (called.has(`${x.subject}|${x.what}`)) s.went.called++; }
      if (other && x.date === plusDays(date, -7) && seen.has(`${x.subject}|${date}`) && !seen.get(`${x.subject}|${date}`)!.away && before.length >= MIN_DAYS) { s.lastWeek.of++; if (real.has(`${x.subject}|${x.what}|${date}`)) s.lastWeek.right++; }
    }
  }
  if (out.length) s.arriveOut = Math.round(quant(out, 0.5));
  return s;
}

// ── What has stopped ────────────────────────────────────────────────────────

export interface Lapsed { subject: string; placeId: string; category: Category; weekday: number; went: number; of: number; missed: number; last: string }

const MISSED_BY_CHANCE = 0.05;
/** Somebody went most weeks on this day, and has not for the last two or more they could have. */
export function lapsedHabits(l: Learned, today: string, cal: SchoolCalendar): Lapsed[] {
  const out: Lapsed[] = [];
  const groups = new Map<string, DayAt[]>();
  for (const x of l.at) if (x.date < today) { const k = `${x.subject}|${x.placeId}|${weekdayOf(x.date)}`; groups.set(k, [...(groups.get(k) ?? []), x]); }
  for (const list of groups.values()) {
    const { subject, placeId, date } = list[0], weekday = weekdayOf(date), went = new Set(list.map((x) => x.date));
    if (went.size < 4) continue;
    const dates = [...went].sort(), first = dates[0], last = dates.at(-1)!;
    // Any week it could have been: seen, at home's end of the map, and not a school holiday (clubs keep term time too).
    const could = l.seen.filter((d) => d.subject === subject && !d.away && d.date >= first && d.date < today && weekdayOf(d.date) === weekday && !holidayOn(cal, d.date)).map((d) => d.date).sort();
    const before = could.filter((d) => d <= last), missed = could.filter((d) => d > last).length;
    const hits = before.filter((d) => went.has(d)).length;
    // Gone on another day instead is moved, and not stopped.
    const since = l.at.some((x) => x.subject === subject && x.placeId === placeId && x.date > last && x.date < today);
    const rate = hits / (before.length + 1);
    if (missed < 2 || missed > 6 || since || !before.length || hits / before.length < 0.6) continue;
    // Two misses of a thing done two weeks in three is one week in ten, and not news.
    if ((1 - rate) ** missed > MISSED_BY_CHANCE) continue;
    out.push({ subject, placeId, category: list.at(-1)!.category, weekday, went: hits, of: before.length, missed, last });
  }
  return out.sort((a, b) => b.went / b.of - a.went / a.of || b.missed - a.missed);
}
