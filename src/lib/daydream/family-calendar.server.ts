// src/lib/daydream/family-calendar.server.ts
//
// The family calendar (Apple), from the copy SR-Jkai-Core keeps. OWNER ONLY.
import { getSetting } from '$lib/server/models/settings';
import type { CalendarEntry } from './mail-words';

/** SR-Jkai-Core's copy of the family calendar: read every six hours, two months ahead. */
const CALENDAR_KEY = 'intel.family_calendar';

export async function familyCalendar(): Promise<CalendarEntry[]> {
  const v = (await getSetting(CALENDAR_KEY)) as { months?: Record<string, CalendarEntry[]> } | null;
  // One that crosses a month end is in both months.
  const seen = new Set<string>();
  return Object.values(v?.months ?? {}).flat().filter((e) => {
    const k = `${e.title}|${e.start}`;
    return !seen.has(k) && !!seen.add(k);
  });
}
