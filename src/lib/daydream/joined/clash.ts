// src/lib/daydream/joined/clash.ts
//
// Two things that cannot both happen, or not without somebody noticing first. PURE.
//
//   overlap  one person, two things, the same hours.
//   journey  one person, two things, and not enough time to get from one to the other.
//   far      one person, two things on one day, a long way apart, and no time on one of them.
//   away     he is away on a day that has something in it: a clash the diary implies
//            and nobody wrote down.
//
// This is where work and home meet, so contexts are not asked. Whose it is matters
// instead: one child's match and another's lesson at four o'clock are not a clash.

import { metresBetween } from '$lib/home/presence/cluster';
import { tellingWords } from '../mail-words';
import type { Trace } from './traces';

export interface Clash {
  a: Trace;
  b: Trace;
  how: 'overlap' | 'journey' | 'far' | 'away';
  /**
   * `sure`: one person, and the hours or the distance say so. `likely`: one person,
   * and nobody has said the hour or the place, so the diary only implies it.
   * `maybe`: nobody has said whose one of them is, or it is a weekly habit.
   */
  odds: 'sure' | 'likely' | 'maybe';
  say: string;
}

/** Door to door, with something for getting out of one and into the other. */
const KM_PER_HOUR = 65;
const LEAVING_HOURS = 0.25;
/** Nearer than this is the same trip out. */
const NEAR_KM = 15;
/** An outing from where he is staying, and not a reason to be somewhere else. */
const THERE_KM = 40;
/** A thing this far off is not clashing with anything yet. */
const AHEAD_DAYS = 180;

export const kmBetween = (a: Trace, b: Trace): number | null => (a.at && b.at ? metresBetween(a.at.lat, a.at.lon, b.at.lat, b.at.lon) / 1000 : null);
export const hoursApart = (km: number): number => km / KM_PER_HOUR + LEAVING_HOURS;

/** An email about the entry it is set beside is the entry. */
export function sameThing(a: Trace, b: Trace): boolean {
  if (a.subjects?.some((s) => /^(trip|event):/.test(s) && b.subjects?.includes(s))) return true;
  const words = new Set(tellingWords(`${b.title} ${b.names.join(' ')}`));
  const mine = tellingWords(`${a.title} ${a.names.join(' ')}`);
  const both = mine.filter((w) => words.has(w)).length;
  return both >= 2 || (both === 1 && Math.min(words.size, mine.length) === 1);
}

const whose = (a: Trace, b: Trace): 'same' | 'unknown' | 'different' => (!a.who?.length || !b.who?.length ? 'unknown' : a.who.some((w) => b.who!.includes(w)) ? 'same' : 'different');
/** The days it needs somebody. Never the day an email came. */
export const daysOn = (t: Trace): string[] => t.there ?? (t.stream === 'email' ? t.dates : [t.day, ...t.dates]);
const isOn = (t: Trace) => !!t.fixed && t.standing !== 'idea' && (t.standing !== 'record' || t.habit != null);
/** A habit bends round a booking most weeks, so it says "likely" at best, and two habits say nothing. */
const oddsWith = (a: Trace, b: Trace, odds: Clash['odds']): Clash['odds'] => { const h = a.habit ?? b.habit; return h == null ? odds : h >= SURE_HABIT ? 'likely' : 'maybe'; };
const bothHabits = (a: Trace, b: Trace) => a.habit != null && b.habit != null;
const usually = (a: Trace, b: Trace) => (a.habit != null || b.habit != null ? 'one is only what usually happens: ' : '');
/** A span he is somewhere for. "School hols" is a fortnight, and not a place. */
const isAway = (t: Trace) => !!t.span && t.standing !== 'idea' && t.standing !== 'record' && (t.stream === 'trip' || t.standing === 'away' || !!t.at);
const shift = (day: string, n: number) => new Date(Date.parse(`${day}T00:00:00Z`) + n * 86_400_000).toISOString().slice(0, 10);
const clock = (iso: string) => new Date(iso).toLocaleTimeString('en-GB', { timeZone: 'Europe/London', hour: '2-digit', minute: '2-digit' });

/** Gone to this often, a habit is as good as a plan nobody wrote down. */
const SURE_HABIT = 0.6;
/** In the diary this often under one name, it is a habit, and a week without it is not a clash. */
const HABIT = 4;

export function clashesIn(traces: readonly Trace[], today: string): Clash[] {
  const last = shift(today, AHEAD_DAYS);
  const times = new Map<string, number>();
  for (const t of traces) if (t.stream === 'calendar') times.set(t.title.toLowerCase(), (times.get(t.title.toLowerCase()) ?? 0) + 1);
  const habit = (t: Trace) => t.stream === 'calendar' && (times.get(t.title.toLowerCase()) ?? 0) >= HABIT;
  const out: Clash[] = [];
  const timed = traces.filter((t) => t.hours && isOn(t) && t.day >= today && t.day <= last).sort((a, b) => a.hours!.from.localeCompare(b.hours!.from));
  for (let i = 0; i < timed.length; i++) {
    for (let j = i + 1; j < timed.length; j++) {
      const [a, b] = [timed[i], timed[j]];
      if (Date.parse(b.hours!.from) - Date.parse(a.hours!.to) > 12 * 3_600_000) break;
      // Nobody named on either: two entries of a family of five, most likely two people.
      if (bothHabits(a, b) || whose(a, b) !== 'same' || sameThing(a, b)) continue;
      const gap = (Date.parse(b.hours!.from) - Date.parse(a.hours!.to)) / 3_600_000;
      const km = kmBetween(a, b);
      if (gap < 0) out.push({ a, b, how: 'overlap', odds: oddsWith(a, b, 'sure'), say: `${usually(a, b)}both are on ${b.day} at ${clock(b.hours!.from)}` });
      else if (km !== null && km > NEAR_KM && gap < hoursApart(km)) out.push({ a, b, how: 'journey', odds: oddsWith(a, b, 'sure'), say: `${usually(a, b)}${Math.round(gap * 60)} minutes between them on ${b.day}, and they are about ${Math.round(km)} km apart` });
    }
  }
  // An email says the day and seldom the hour.
  const booked = traces.filter((t) => isOn(t) && !t.span && !habit(t));
  for (let i = 0; i < booked.length; i++) for (const b of booked.slice(i + 1)) {
    const a = booked[i];
    if ((a.hours && b.hours) || bothHabits(a, b) || whose(a, b) !== 'same' || sameThing(a, b)) continue;
    const day = daysOn(a).find((d) => d >= today && d <= last && daysOn(b).includes(d));
    const km = kmBetween(a, b);
    if (day && km !== null && km >= THERE_KM) out.push({ a, b, how: 'far', odds: oddsWith(a, b, 'likely'), say: `${usually(a, b)}both are on ${day}, and they are about ${Math.round(km)} km apart` });
  }
  for (const s of traces) {
    if (!isAway(s) || s.span!.to < today) continue;
    for (const t of traces) {
      // A usual Tuesday missed on holiday is a holiday.
      if (t.ref === s.ref || !isOn(t) || (t.habit != null && s.stream === 'trip')) continue;
      // Both spans: said once, from the trip's side, or the longer one's.
      if (t.span && (t.stream === 'trip' || (s.stream !== 'trip' && isAway(t) && (t.day < s.day || (t.day === s.day && t.ref < s.ref))))) continue;
      const day = daysOn(t).find((d) => d >= today && d >= s.span!.from && d <= s.span!.to);
      if (!day) continue;
      const who = whose(s, t);
      if (who === 'different' || sameThing(s, t)) continue;
      // Two of the calendar's own, with nobody named, is what a calendar looks like.
      if (s.stream === t.stream && (who !== 'same' || habit(t))) continue;
      const km = kmBetween(s, t);
      if (km !== null && km < THERE_KM) continue;
      out.push({ a: s, b: t, how: 'away', odds: who === 'unknown' || habit(t) ? 'maybe' : oddsWith(s, t, km === null ? 'likely' : 'sure'), say: `${day} falls inside “${s.title}”${km === null ? '' : `, about ${Math.round(km)} km away`}` });
    }
  }
  return out;
}
