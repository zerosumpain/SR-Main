// src/lib/daydream/joined/family.ts
//
// The household's movement as things that can go with other things: what they did
// that was out of the ordinary, and what they usually do next. PURE.
//
// Two rules keep it from being noise. An outing is a trace only when it was not a
// routine: school every day says nothing, and a hospital, a new place or a long
// way from home may be the answer to an email. And a habit is a trace only when
// it is strong and somebody has to be there, because its use is the diary: he is
// in Manchester on the evening she is always driven to her club.
//
// What stays out: a visit to anywhere medical by anyone but him. His own is
// already in `place`. Named places only, and positions to about a kilometre.

import { localClock } from '$lib/home/presence/forecast';
import { WEEKDAYS } from '$lib/home/presence/habits';
import { categoryLabel, type Category } from '$lib/home/presence/patterns';
import type { LoggedTrip } from '$lib/home/presence/trip-log';
import type { AheadDay, Expected } from '$lib/home/presence/week-ahead';
import { contextsOfPlace } from './context';
import { outingTrace, usualTrace, type Trace } from './traces';

export interface FamilyMoves {
  trips: LoggedTrip[];
  ahead: AheadDay[];
  names: Record<string, string>;
  places: Record<string, { name: string; category: string; lat: number; lon: number }>;
  /** He has his own stream (`place`), so an outing of his alone is not told twice. */
  owner: string;
}

const LOOK_BACK_DAYS = 14;
/** Been there on more days than this in the last three months, and it is a habit. */
const ROUTINE_DAYS = 4;
const OUTING_MINS = 20;
/** Enough of a habit to set against a diary. */
const USUAL_MIN = 0.45;
const USUAL_TIMES = 4;
const OUTINGS_MAX = 40;
const EVERYDAY: ReadonlySet<Category> = new Set(['home', 'school', 'work', 'unnamed']);
/** Another shop is not an outing. */
const ERRAND: ReadonlySet<Category> = new Set(['shops', 'services', 'transport']);
/** Being at the shops on a Saturday is not somewhere anybody has to be. */
const LOOSE: ReadonlySet<Category> = new Set([...EVERYDAY, 'health', 'shops', 'food', 'far', 'stay', 'transport', 'services']);
const coarse = (n: number) => Math.round(n * 100) / 100;
const clockOf = (min: number) => `${String(Math.floor((((min % 1440) + 1440) % 1440) / 60)).padStart(2, '0')}:${String(((min % 1440) + 1440) % 1440 % 60).padStart(2, '0')}`;
const london = new Intl.DateTimeFormat('en-GB', { timeZone: 'Europe/London', hour: '2-digit', minute: '2-digit', hourCycle: 'h23' });
/** The instant a London clock minute falls on. Only ever an hour out, on the two nights it changes. */
export function instant(date: string, minute: number): string {
  const utc = Date.parse(`${date}T00:00:00Z`) + minute * 60_000, [h, m] = london.format(utc).split(':').map(Number);
  const off = ((h * 60 + m - (((minute % 1440) + 1440) % 1440) + 720 + 1440) % 1440) - 720;
  return new Date(utc - off * 60_000).toISOString();
}
const localDate = (t: number) => localClock(t).date;
const daysBack = (today: string, n: number) => new Date(Date.parse(`${today}T12:00:00Z`) - n * 86_400_000).toISOString().slice(0, 10);

function outings(m: FamilyMoves, today: string): Trace[] {
  const since = daysBack(today, LOOK_BACK_DAYS), days = new Map<string, Set<string>>();
  for (const t of m.trips) if (!t.loop) days.set(t.to, (days.get(t.to) ?? new Set()).add(t.date));
  const groups = new Map<string, LoggedTrip[]>();
  for (const t of m.trips) {
    if (t.loop || t.date < since || EVERYDAY.has(t.category) || ERRAND.has(t.category) || (t.stay ?? 0) < OUTING_MINS) continue;
    if ((t.category === 'health' && t.subject !== m.owner) || (days.get(t.to)?.size ?? 0) > ROUTINE_DAYS || !m.places[t.to]) continue;
    groups.set(`${t.date}|${t.to}`, [...(groups.get(`${t.date}|${t.to}`) ?? []), t]);
  }
  return [...groups.values()].filter((g) => g.some((t) => t.subject !== m.owner)).sort((a, b) => b[0].start - a[0].start).slice(0, OUTINGS_MAX).map((g) => {
    const first = g.reduce((a, b) => (b.end < a.end ? b : a)), p = m.places[first.to], who = [...new Set(g.map((t) => t.subject))].sort(), until = Math.max(...g.map((t) => t.end + (t.stay ?? 0) * 60_000));
    return outingTrace({
      id: `${first.date}:${first.to}`, who, names: who.map((s) => m.names[s] ?? s), place: p.name, kind: categoryLabel(first.category).toLowerCase(), day: first.date, from: london.format(first.end), to: localDate(until) === first.date ? london.format(until) : `${london.format(until)} on ${localDate(until)}`,
      minutes: Math.round((until - first.end) / 60_000), contexts: contextsOfPlace(first.category), at: { lat: coarse(p.lat), lon: coarse(p.lon) }, href: `/home/people/patterns/trips/${first.id}`,
    });
  });
}

function usual(m: FamilyMoves, today: string): Trace[] {
  const out: Trace[] = [];
  for (const d of m.ahead) {
    if (d.away || d.date < today) continue;
    const by = new Map<string, Expected[]>();
    for (const e of d.expected) if (e.chance >= USUAL_MIN && e.went >= USUAL_TIMES && !LOOSE.has(e.category)) by.set(e.what, [...(by.get(e.what) ?? []), e]);
    for (const [what, es] of by) {
      const top = es.reduce((a, b) => (b.chance > a.chance ? b : a)), main = top.places[0], p = main && main.share >= 0.5 ? m.places[main.placeId] : null;
      // Whoever takes them is in it too: that is the person a clash falls on.
      const who = [...new Set([...es.map((e) => e.subject), ...top.with])].filter((s) => m.names[s]).sort();
      out.push(usualTrace({
        id: `usual:${d.date}:${what}`, who, names: who.map((s) => m.names[s]), what: what.startsWith('kind:') ? categoryLabel(top.category).toLowerCase() : (p?.name ?? categoryLabel(top.category).toLowerCase()), place: p?.name ?? null,
        day: d.date, weekday: WEEKDAYS[d.weekday], hours: { from: instant(d.date, top.arrive), to: instant(d.date, Math.max(top.leave, top.arrive + 15)) }, clock: clockOf(top.arrive), chance: top.chance, went: top.went, of: top.of,
        contexts: contextsOfPlace(top.category), at: p ? { lat: coarse(p.lat), lon: coarse(p.lon) } : null, href: '/home/people/patterns#wa-h',
      }));
    }
  }
  return out;
}

export const familyTraces = (m: FamilyMoves, today: string): Trace[] => [...outings(m, today), ...usual(m, today)];
