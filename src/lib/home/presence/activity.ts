// src/lib/home/presence/activity.ts
//
// What a person's movement implies about their health: how long they are on
// their feet away from home, how much of it in daylight, how long they sit in a
// car, how late they get in, and what goes with a better or a worse night. PURE.
//
// IMPLIED, and the page says so. The trail is a floor: it cannot see PE, a
// football match inside one circle, a treadmill, or a walk without the phone. So
// a figure is only ever compared with the same person's own weeks, and against
// the national guide as "at least". No calories, no weight, and nothing that
// ranks one child against another.

import type { LoggedDay } from './trip-log';

/** NHS / UK Chief Medical Officers: adults 150 minutes a week; children and young people an average of 60 a day. */
export const ADULT_WEEK_MINS = 150;
export const CHILD_DAY_MINS = 60;
/** A day the trail saw less of than this says nothing about how active it was. */
const MIN_SEEN_MINS = 8 * 60;
const RECENT_DAYS = 7;
const BEFORE_DAYS = 28;
/** Home after this is a late one. */
export const LATE_MIN = 22 * 60;
const MIN_EACH_SIDE = 5;

export interface Averages { days: number; active: number; daylight: number; walkKm: number; vehicle: number; out: number; trips: number; steps: number | null; sleepHours: number | null; restingHr: number | null }

export interface Link {
  /** What was compared, in words: "a late night out". */
  when: string;
  what: 'sleep' | 'steps' | 'restingHr';
  with: number;
  without: number;
  daysWith: number;
  daysWithout: number;
}

export interface ActivityWeek { from: string; active: number; daylight: number; vehicle: number; walkKm: number; steps: number | null; days: number }

export interface PersonActivity {
  subject: string;
  child: boolean;
  /** The last seven whole days, and the four weeks before them. */
  week: Averages;
  before: Averages;
  /** Active minutes the guide asks for over a week, and how many the trail saw. */
  guide: { minutes: number; seen: number; share: number };
  /** Weeks, oldest first, for the chart. */
  weeks: ActivityWeek[];
  longestWalkDay: { date: string; km: number } | null;
  lateNights: number;
  links: Link[];
}

const mean = (v: number[]) => (v.length ? v.reduce((a, b) => a + b, 0) / v.length : 0);
const nums = (v: Array<number | null | undefined>) => v.filter((n): n is number => n != null && Number.isFinite(n));
const r0 = Math.round;
const r1 = (n: number) => Math.round(n * 10) / 10;
const shift = (date: string, n: number) => new Date(Date.parse(`${date}T12:00:00Z`) + n * 86_400_000).toISOString().slice(0, 10);

function averages(days: readonly LoggedDay[]): Averages {
  const seen = days.filter((d) => d.observed >= MIN_SEEN_MINS), of = (k: 'active' | 'daylight' | 'vehicle' | 'out' | 'trips' | 'walkKm') => mean(seen.map((d) => d[k]));
  const maybe = (v: Array<number | undefined>) => { const n = nums(v); return n.length ? mean(n) : null; };
  const steps = maybe(days.map((d) => d.steps)), sleep = maybe(days.map((d) => d.sleepHours)), hr = maybe(days.map((d) => d.restingHr));
  return {
    days: seen.length, active: r0(of('active')), daylight: r0(of('daylight')), walkKm: r1(of('walkKm')), vehicle: r0(of('vehicle')), out: r0(of('out')), trips: r1(of('trips')),
    steps: steps == null ? null : r0(steps), sleepHours: sleep == null ? null : r1(sleep), restingHr: hr == null ? null : r0(hr),
  };
}

/** Two sets of days, and whether they differ by more than chance would: twice the standard error, five a side. `bar`: more than twice, when it is one of many comparisons. */
export function differ(a: number[], b: number[], bar = 2): boolean {
  if (a.length < MIN_EACH_SIDE || b.length < MIN_EACH_SIDE) return false;
  const v = (x: number[]) => { const m = mean(x); return x.reduce((s, n) => s + (n - m) ** 2, 0) / (x.length - 1); };
  const se = Math.sqrt(v(a) / a.length + v(b) / b.length);
  return se > 0 && Math.abs(mean(a) - mean(b)) >= bar * se;
}

function linksOf(days: readonly LoggedDay[]): Link[] {
  const by = new Map(days.map((d) => [d.date, d])), seen = days.filter((d) => d.observed >= MIN_SEEN_MINS);
  const out: Link[] = [];
  const compare = (when: string, what: Link['what'], split: (d: LoggedDay) => boolean | null, read: (d: LoggedDay) => number | undefined) => {
    const yes: number[] = [], no: number[] = [];
    for (const d of seen) { const side = split(d), v = read(d); if (side != null && v != null) (side ? yes : no).push(v); }
    if (!differ(yes, no)) return;
    const say = what === 'sleep' ? r1 : r0;
    out.push({ when, what, with: say(mean(yes)), without: say(mean(no)), daysWith: yes.length, daysWithout: no.length });
  };
  // A night is written on the day it ends.
  const night = (d: LoggedDay) => by.get(shift(d.date, 1))?.sleepHours;
  const active = [...seen.map((d) => d.active)].sort((a, b) => a - b), middle = active[Math.floor(active.length / 2)] ?? 0;
  const light = [...seen.map((d) => d.daylight)].sort((a, b) => a - b), lit = light[Math.floor(light.length / 2)] ?? 0;
  compare('home after ten at night', 'sleep', (d) => (d.lastHome == null ? null : d.lastHome >= LATE_MIN), night);
  compare('a more active day than usual', 'sleep', (d) => d.active > middle, night);
  compare('more daylight than usual', 'sleep', (d) => d.daylight > lit, night);
  compare('over an hour in a car', 'steps', (d) => d.vehicle > 60, (d) => d.steps);
  compare('the day after a more active one', 'restingHr', (d) => { const y = by.get(shift(d.date, -1)); return y && y.observed >= MIN_SEEN_MINS ? y.active > middle : null; }, (d) => d.restingHr);
  return out;
}

/** One person, up to and not including `today`: a part day is never set against whole ones. */
export function activityOf(subject: string, all: readonly LoggedDay[], today: string, child: boolean, weeks = 12): PersonActivity | null {
  const days = all.filter((d) => d.subject === subject && d.date < today).sort((a, b) => a.date.localeCompare(b.date));
  if (!days.length) return null;
  const from = shift(today, -RECENT_DAYS), base = shift(from, -BEFORE_DAYS);
  const last = days.filter((d) => d.date >= from), week = averages(last), before = averages(days.filter((d) => d.date >= base && d.date < from));
  const guide = child ? CHILD_DAY_MINS * 7 : ADULT_WEEK_MINS;
  // Days nobody saw are not days on the sofa: scaled to the ones that were seen.
  const minutes = week.active * 7;
  const recent = days.filter((d) => d.date >= base);
  const longest = recent.filter((d) => d.walkKm > 0).sort((a, b) => b.walkKm - a.walkKm)[0];
  return {
    subject, child, week, before, guide: { minutes: guide, seen: minutes, share: Math.round((minutes / guide) * 100) / 100 },
    weeks: Array.from({ length: weeks }, (_, i) => {
      const start = shift(today, -7 * (weeks - i)), a = averages(days.filter((d) => d.date >= start && d.date < shift(start, 7)));
      return { from: start, active: a.active, daylight: a.daylight, vehicle: a.vehicle, walkKm: a.walkKm, steps: a.steps, days: a.days };
    }).filter((w) => w.days >= 3),
    longestWalkDay: longest ? { date: longest.date, km: longest.walkKm } : null,
    lateNights: recent.filter((d) => (d.lastHome ?? 0) >= LATE_MIN).length,
    links: linksOf(days),
  };
}

/** What stands out this week against their own last four, in words. Nothing is said of a small change. */
export function activityNotes(a: PersonActivity): string[] {
  const out: string[] = [], { week: w, before: b } = a;
  if (w.days < 4 || b.days < 10) return out;
  const moved = (now: number, was: number, least: number) => Math.abs(now - was) >= least && Math.abs(now - was) >= was * 0.25;
  if (moved(w.active, b.active, 10)) out.push(`${w.active > b.active ? 'More' : 'Less'} time on foot: ${w.active} min a day, against ${b.active} in the four weeks before.`);
  if (moved(w.daylight, b.daylight, 8)) out.push(`${w.daylight > b.daylight ? 'More' : 'Less'} of it in daylight: ${w.daylight} min a day, against ${b.daylight}.`);
  if (moved(w.vehicle, b.vehicle, 20)) out.push(`${w.vehicle > b.vehicle ? 'Longer' : 'Shorter'} in a car or on a train: ${w.vehicle} min a day, against ${b.vehicle}.`);
  return out;
}
export const LINK_WORDS: Record<Link['what'], (l: Link) => string> = {
  sleep: (l) => `${l.with} h asleep after ${l.when}, ${l.without} h otherwise (${l.daysWith} nights and ${l.daysWithout})`,
  steps: (l) => `${l.with.toLocaleString('en-GB')} steps on days with ${l.when}, ${l.without.toLocaleString('en-GB')} otherwise (${l.daysWith} days and ${l.daysWithout})`,
  restingHr: (l) => `Resting heart rate ${l.with} on ${l.when}, ${l.without} otherwise (${l.daysWith} days and ${l.daysWithout})`,
};
