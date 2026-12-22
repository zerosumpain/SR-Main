// src/lib/home/presence/travel.ts
//
// How long a journey takes, for chat's `travel_time`. PURE rules here; the
// lookups are `travelTime` in `agenda.server.ts`, which already times the
// diary's journeys.

import type { RouteProfile } from './agenda';

export interface SavedPlace {
  label: string | null;
  isHome: boolean;
  lat: number;
  lon: number;
}

const METRES_PER_MILE = 1609.344;
const HOME = /^(?:my |our )?(?:home|house|the house|my house)$/i;
const plain = (s: string) => s.toLowerCase().replace(/^(?:the|my|our)\s+/, '').replace(/[^\p{L}\p{N}]+/gu, ' ').trim();

/** A saved place by its exact name, or "home". Anything looser goes to the map. */
export function findSavedPlace(text: string, places: readonly SavedPlace[]): SavedPlace | null {
  if (!text.trim() || HOME.test(text.trim())) return places.find((p) => p.isHome) ?? null;
  const want = plain(text);
  return places.find((p) => p.label && plain(p.label) === want) ?? null;
}

export const profileFor = (mode: unknown): RouteProfile => (mode === 'walking' ? 'foot-walking' : 'driving-car');

export function journeyFigures(minutes: number, metres: number): { minutes: number; duration: string; miles: number } {
  const total = Math.max(1, Math.round(minutes));
  const h = Math.floor(total / 60);
  const m = total % 60;
  const miles = metres / METRES_PER_MILE;
  return {
    minutes: total,
    duration: h ? `${h} h${m ? ` ${m} min` : ''}` : `${m} min`,
    miles: miles < 10 ? Math.round(miles * 10) / 10 : Math.round(miles),
  };
}
