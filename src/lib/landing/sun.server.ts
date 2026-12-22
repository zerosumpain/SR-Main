// sun.server.ts — the owner's sun, from Home Assistant's position.
//
// The position is rounded to the nearest half degree BEFORE the sun is worked
// out, and only the result leaves this module: an altitude in whole degrees and
// whether it is climbing (OwnerSun). Never a coordinate, a timezone or an
// offset. Read by /api/vitals/state.

import { isColdFallback, type VitalsLocation } from '$lib/vitals/location';
import { roundCoord, sunFrom, type OwnerSun } from './sun';

/**
 * The sun at a resolved location, or null for the cold-start default (Home
 * Assistant has never answered), so nobody is shown London's light labelled
 * as the owner's.
 */
export function sunAt(loc: VitalsLocation, now: number): OwnerSun | null {
  if (isColdFallback(loc)) return null;
  if (!Number.isFinite(loc.lat) || !Number.isFinite(loc.lon)) return null;
  const { alt, rising } = sunFrom(roundCoord(loc.lat), roundCoord(loc.lon), now);
  return { alt, rising };
}
