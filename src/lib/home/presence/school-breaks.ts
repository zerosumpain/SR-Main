// src/lib/home/presence/school-breaks.ts
//
// When school is off, read from the family calendar. PURE.
//
// The forecast has always known what to do with a holiday (`forecast.ts`), and
// for a year nobody typed one in: the list the owner keeps by hand was empty, so
// every August and every Christmas it expected five school runs a week. The
// calendar the family already keeps says "School hols" and "Half term" on the
// days themselves. Since 2026-12-27 jkai reads every entry (`diary.ts`), and this
// is what stands for a break nobody has read yet.

export interface DiaryEntry { title: string; start: string; end: string | null; location?: string }

/** Days the school is shut, by name. "Boys ski holiday" and "Forest holidays" are trips, and not this. */
const SHUT = /\b(school\s+hol(?:iday)?s?|school\s+(?:closed|shut|break)|half[\s-]*term(?:\s+(?:holidays?|break))?|inset(?:\s+day)?|(?:easter|summer|christmas|term)\s+(?:school\s+)?(?:holidays|break))\b/i;
/** The words round a break that make it something else: a sale, a camp, a form to fill in. */
const NOT_SHUT = /\b(camp|club|sale|offer|deal|booking|tickets?|deadline|form|childcare|activities)\b/i;

export const isBreak = (title: string): boolean => SHUT.test(title) && !NOT_SHUT.test(title);

/** Every entry in the calendar's kept copy (`intel.family_calendar`: months of entries), read defensively. */
export function diaryEntries(value: unknown): DiaryEntry[] {
  const months = value && typeof value === 'object' ? (value as { months?: unknown }).months : null;
  if (!months || typeof months !== 'object') return [];
  return Object.values(months).flatMap((list) => (Array.isArray(list) ? list : (list as { entries?: unknown })?.entries ?? []))
    .filter((e): e is DiaryEntry => !!e && typeof (e as DiaryEntry).title === 'string' && typeof (e as DiaryEntry).start === 'string')
    .map((e) => ({ title: e.title, start: e.start, end: typeof e.end === 'string' ? e.end : null, ...(typeof e.location === 'string' ? { location: e.location } : {}) }));
}
