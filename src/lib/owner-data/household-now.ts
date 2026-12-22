// src/lib/owner-data/household-now.ts
//
// Who is where right now, as lines for chat's `household_now`. PURE: the read
// is `./household-now.server`. Named places and distances only, never a
// coordinate, and nothing at all about someone who is not sharing.

import { nowStatus } from '$lib/home/presence/now';
import type { HouseholdPresence } from '$lib/home/presence/household';

const KM_PER_MILE = 1.609344;

function agoText(mins: number): string {
  if (mins < 2) return 'just now';
  if (mins < 90) return `${mins} minutes ago`;
  if (mins < 48 * 60) return `${Math.round(mins / 60)} hours ago`;
  return `${Math.round(mins / 1440)} days ago`;
}

export function personLine(name: string, m: HouseholdPresence): string {
  if (m.notSharing) {
    return m.sharingUnknown ? `${name}: unknown (could not read who is sharing).` : `${name}: not sharing their location.`;
  }
  if (m.ageMins == null) return `${name}: no location recorded.`;
  const status = nowStatus(m);
  const seen = `last seen ${agoText(m.ageMins)}`;
  const miles = m.distanceHomeKm == null ? null : m.distanceHomeKm / KM_PER_MILE;
  const away = miles == null ? '' : `, ${miles < 10 ? miles.toFixed(1) : Math.round(miles)} miles from home`;
  const place = m.placeLabel ? ` at ${m.placeLabel}` : '';
  const battery = m.batteryPct == null ? '' : `, phone ${Math.round(m.batteryPct)}%`;
  if (status === 'home') return `${name}: at home (${seen}${battery}).`;
  if (status === 'out') return `${name}: out${place}${away} (${seen}${battery}).`;
  const last = m.isHome ? ' at home' : place || away ? `${place}${away}` : '';
  return `${name}: not known now${last ? `; last seen${last}` : ''}, ${agoText(m.ageMins)}. Too old to say where they are now.`;
}

export function householdNowText(
  members: readonly HouseholdPresence[],
  names: ReadonlyMap<string, string>,
  person: string,
): string {
  const named = members.map((m) => ({ m, name: names.get(m.subject) ?? m.subject }));
  const want = person.trim().toLowerCase();
  const one = want ? named.filter((p) => p.name.toLowerCase() === want || p.name.toLowerCase().split(/\s+/)[0] === want) : [];
  const shown = one.length ? one : named;
  if (!shown.length) return 'Nobody is on the household list.';
  const note = want && !one.length ? `Nobody on the household list is called "${person.trim()}". Everyone:\n` : '';
  return note + shown.map((p) => personLine(p.name, p.m)).join('\n');
}
