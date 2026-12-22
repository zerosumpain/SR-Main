// The mood he is in this minute, from the site's live readings and the coarse
// flags about jk's day. Shared by the man on the rail and the one at the doors.

import { HEALTH_TIMEZONE } from '$lib/constants/health-day';
import type { VitalsState } from '$lib/vitals/state';
import type { DayFlags } from './day';
import { moodFor, type Mood } from './mood';

/** The owner's local hour and whether it is a weekday, where the readings come from. */
function ownerClock(now = new Date()) {
  const parts = new Intl.DateTimeFormat('en-GB', { timeZone: HEALTH_TIMEZONE, hour: 'numeric', minute: 'numeric', weekday: 'short', hour12: false }).formatToParts(now);
  const get = (t: string) => parts.find((p) => p.type === t)?.value ?? '';
  const hour = (Number(get('hour')) % 24) + Number(get('minute')) / 60;
  return { hour, weekday: !['Sat', 'Sun'].includes(get('weekday')) };
}

export function moodNow(s: VitalsState | undefined, day: DayFlags): Mood {
  return moodFor({
    sky: s?.sources?.weather ? s.weather.condition : 'cloudy',
    temp: s?.weather.temp ?? 12,
    pulse: s?.sources?.heartRate && !s.stale && s.pulse > 0 ? s.pulse : null,
    dayPhase: s?.dayPhase ?? 'day',
    day,
    ...ownerClock(),
    sleep: day.sleep ?? null,
    recovery: day.recovery ?? null,
  });
}
