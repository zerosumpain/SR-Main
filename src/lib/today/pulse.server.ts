// src/lib/today/pulse.server.ts
//
// The reads behind the menu's live words, kept for a minute: the menu opens
// many times an hour and nothing it says is worth a query each time.

import { localToday } from '$lib/constants/health-day';
import { outside } from './brain-outside.server';
import { navPulse, type NavPulse, type PulseInput } from './pulse';
import { loadToday } from './today.server';

const KEEP_MS = 60_000;
let kept: { at: number; pulse: Promise<NavPulse> } | null = null;

export function loadNavPulse(now = new Date()): Promise<NavPulse> {
  if (kept && now.getTime() - kept.at < KEEP_MS) return kept.pulse;
  const pulse = Promise.all([loadToday({ ownerKey: 'owner', sections: ['needsYou', 'workflows', 'connections', 'briefing'] }), outside.needs()]).then(([t, needs]) =>
    navPulse({ ...(t as unknown as PulseInput), needs }, now, localToday(now)),
  );
  const entry = { at: now.getTime(), pulse };
  kept = entry;
  // A failure is not kept: the next opening asks again.
  pulse.catch(() => kept === entry && (kept = null));
  return pulse;
}
