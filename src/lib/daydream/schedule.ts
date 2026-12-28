// src/lib/daydream/schedule.ts
//
// The Schedule page's looks: what each is, and what a change to one means. PURE
// and client-safe.

import { nextWindowOpening, withinActiveHours, type WindowSpec } from '$lib/constants/active-hours';

/** The looks he can move. What only keeps the books (places, the daily table) is not one. */
export const LOOKS = [
  { name: 'daydream-mail', label: 'Email, calendar and documents', what: 'What is waiting, a dozen at a time.', paced: true },
  { name: 'daydream-joined', label: 'What goes together', what: 'Things from different places that belong side by side.', paced: true },
  { name: 'daydream-think', label: 'Its own question', what: 'One question of its own about your life, and your reminders.', paced: true },
  { name: 'daydream-notebook', label: 'Your notebook', what: 'Reads what you have added to the notebook.', paced: false },
  { name: 'daydream-memory', label: 'Tidying its memory', what: 'Puts the day’s memories in order.', paced: false },
  { name: 'daydream-news', label: 'The news', what: 'What is new on your news page, read at 07:30 and 17:30. Up to two a day are written up.', paced: false },
  { name: 'daydream-brief', label: 'What today comes down to', what: 'Weighs everything waiting for you just before the 07:00 message, and picks at most three.', paced: false },
  { name: 'daydream-site-review', label: 'The site', what: 'Looks hard at one page or app, and suggests a change.', paced: false },
] as const;
export type LookName = (typeof LOOKS)[number]['name'];
export const isLookName = (v: unknown): v is LookName => LOOKS.some((l) => l.name === v);

const HHMM = /^([01]\d|2[0-3]):[0-5]\d$/;
/** The hours he asked for, or what is wrong with them. */
export function readHours(start: unknown, end: unknown): { start: string; end: string } | string {
  if (typeof start !== 'string' || typeof end !== 'string' || !HHMM.test(start) || !HHMM.test(end)) return 'Pick a time to start and a time to stop.';
  return start === end ? 'It has to stop at a different time from when it starts.' : { start, end };
}

/** When it will really go: one due outside its hours waits for them to open. */
export const inHours = (row: WindowSpec, due: Date): Date => (withinActiveHours(row, due) ? due : (nextWindowOpening(row, due) ?? due));

/** When it is next due, once its hours or its switch have changed: a cadence after its last run, or when it next opens. */
export function nextAfterEdit(row: WindowSpec & { lastRunAt: Date | null; cadenceSeconds: number }, now: Date): Date {
  return inHours(row, new Date(Math.max(+now, row.lastRunAt ? +row.lastRunAt + row.cadenceSeconds * 1000 : 0)));
}

/** "07:00" as a part of the day, 0 to 1. */
export const partOfDay = (hhmm: string): number => (Number(hhmm.slice(0, 2)) * 60 + Number(hhmm.slice(3, 5))) / 1440;
/** The open hours as bars across one day. One that runs past midnight is two. */
export function openBars(start: string | null, end: string | null): Array<{ from: number; to: number }> {
  if (!start || !end) return [{ from: 0, to: 1 }];
  const [a, b] = [partOfDay(start), partOfDay(end)];
  return a <= b ? [{ from: a, to: b }] : [{ from: 0, to: b }, { from: a, to: 1 }];
}
