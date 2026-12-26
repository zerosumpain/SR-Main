// src/lib/home/presence/school-breaks.ts
//
// When school is off, read from the family calendar. PURE.
//
// The forecast has always known what to do with a holiday (`forecast.ts`), and
// for a year nobody typed one in: the list the owner keeps by hand was empty, so
// every August and every Christmas it expected five school runs a week. The
// calendar the family already keeps says "School hols" and "Half term" on the
// days themselves. A break typed in by hand still counts; both are used.

import { localClock, type Holiday } from './forecast';

export interface DiaryEntry { title: string; start: string; end: string | null }

/** Days the school is shut, by name. "Boys ski holiday" and "Forest holidays" are trips, and not this. */
const SHUT = /\b(school\s+hol(?:iday)?s?|school\s+(?:closed|shut|break)|half[\s-]*term(?:\s+(?:holidays?|break))?|inset(?:\s+day)?|(?:easter|summer|christmas|term)\s+(?:school\s+)?(?:holidays|break))\b/i;
/** The words round a break that make it something else: a sale, a camp, a form to fill in. */
const NOT_SHUT = /\b(camp|club|sale|offer|deal|booking|tickets?|deadline|form|childcare|activities)\b/i;
const DATE = /^\d{4}-\d{2}-\d{2}$/;
/** Longer than a summer is a mistake in the calendar. */
const MAX_DAYS = 60;
const DAY = 86_400_000;

export const isBreak = (title: string): boolean => SHUT.test(title) && !NOT_SHUT.test(title);

/** The breaks in a calendar's entries, in date order, each once. */
export function breaksFrom(entries: readonly DiaryEntry[]): Holiday[] {
  const out = new Map<string, Holiday>();
  for (const e of entries) {
    if (!e?.title || !isBreak(e.title) || !Number.isFinite(Date.parse(e.start))) continue;
    // A whole day is written midnight to midnight, UTC, and ends on the day AFTER its last.
    const allDay = DATE.test(e.start) || (/T00:00(:00(\.0+)?)?Z$/.test(e.start) && (!e.end || /T00:00(:00(\.0+)?)?Z$/.test(e.end)));
    const from = allDay ? e.start.slice(0, 10) : localClock(new Date(e.start)).date;
    const endAt = e.end && Number.isFinite(Date.parse(e.end)) ? Date.parse(e.end) : null;
    const last = endAt == null ? from : allDay ? new Date(endAt - DAY).toISOString().slice(0, 10) : localClock(endAt).date;
    const to = last > from ? last : from;
    if (Date.parse(to) - Date.parse(from) > MAX_DAYS * DAY) continue;
    out.set(`${from}|${to}`, { from, to, label: e.title.trim().slice(0, 60) });
  }
  return [...out.values()].sort((a, b) => a.from.localeCompare(b.from));
}

/** Every entry in the calendar's kept copy (`intel.family_calendar`: months of entries), read defensively. */
export function diaryEntries(value: unknown): DiaryEntry[] {
  const months = value && typeof value === 'object' ? (value as { months?: unknown }).months : null;
  if (!months || typeof months !== 'object') return [];
  return Object.values(months).flatMap((list) => (Array.isArray(list) ? list : (list as { entries?: unknown })?.entries ?? []))
    .filter((e): e is DiaryEntry => !!e && typeof (e as DiaryEntry).title === 'string' && typeof (e as DiaryEntry).start === 'string')
    .map((e) => ({ title: e.title, start: e.start, end: typeof e.end === 'string' ? e.end : null }));
}
