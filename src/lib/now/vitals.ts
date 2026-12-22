/**
 * What /now may be sent of the site's vitals feed. A page's data is public
 * even where the page does not print it, so this is only what is printed:
 * never recovery, strain or sleep, and no heart rate at all once it is old.
 */
import type { VitalsState } from '$lib/vitals/state';

export type NowVitals = Pick<VitalsState, 'town' | 'weather' | 'sun' | 'dayPhase' | 'pulse' | 'pulseAt'> & { sources: { weather: boolean } };

export function nowVitals(v: VitalsState | null | undefined): NowVitals | null {
  if (!v) return null;
  return {
    town: v.town,
    weather: v.weather,
    sun: v.sun ? { alt: v.sun.alt, rising: v.sun.rising } : null,
    dayPhase: v.dayPhase,
    // The feed gives a time only while the reading is fresh; nought is no reading.
    pulse: v.pulseAt ? v.pulse : 0,
    pulseAt: v.pulseAt,
    sources: { weather: v.sources.weather },
  };
}

const london = (iso: string, how: Intl.DateTimeFormatOptions) => new Date(iso).toLocaleString('en-GB', { ...how, timeZone: 'Europe/London' });
/** "22:31", or "22:31 last night" when the page was opened the next day: it only goes back six hours. */
export function readAt(iso: string, opened: string): string {
  const day = (at: string) => london(at, { dateStyle: 'short' });
  return `${london(iso, { hour: '2-digit', minute: '2-digit' })}${day(iso) === day(opened) ? '' : ' last night'}`;
}
