// src/lib/home/presence/rail-grid.ts
//
// Whether somebody on the move is on a train. Speed and a straight line cannot
// say (`looksLikeRail` passes a motorway too), but where the fixes lie can: a
// train's lie on a railway, all of them, for miles.
//
// Checked 2026-12-27 on 120 days of the household's own journeys: about 117
// ordinary drives never matched once, and journeys that held 170 km/h and more
// matched nearly throughout. A road that hugs a railway for well over a mile
// can still pass, so this picks an icon and a word, and nothing is decided by it.

import { inflateSync } from 'node:zlib';
import { distanceM } from './geo';
import { RAIL_GRID } from './rail-grid.data';

// A square is 0.001° of latitude by 0.0015° of longitude. Its key is
// (row - 49000) * 10000 + column + 5000; the keys are sorted, and each is
// stored as its distance from the last, seven bits to a byte.
const LAT_STEP = 0.001;
const LON_STEP = 0.0015;
/** A fix this near a square counts as in it: about 45 m, a phone's error in a carriage. */
const SLACK_LAT = 0.0004;
const SLACK_LON = 0.0006;

/** Fixes closer together than this say the same thing twice. */
const SPACING_M = 150;
const MIN_FIXES = 5;
const MIN_DISPLACEMENT_M = 1500;
const MIN_SHARE = 0.9;

let grid: Set<number> | null = null;

function squares(): Set<number> {
  if (grid) return grid;
  const out = new Set<number>();
  let key = 0;
  let value = 0;
  let shift = 0;
  for (const byte of inflateSync(Buffer.from(RAIL_GRID, 'base64'))) {
    value |= (byte & 127) << shift;
    shift += 7;
    if (byte < 128) {
      key += value;
      out.add(key);
      value = 0;
      shift = 0;
    }
  }
  return (grid = out);
}

const keyOf = (lat: number, lon: number) =>
  (Math.floor(lat / LAT_STEP) - 49000) * 10000 + Math.floor(lon / LON_STEP) + 5000;

/** Whether a railway runs within a phone's error of here. */
export function onRailway(lat: number, lon: number): boolean {
  // Outside Great Britain the keys would wrap round into it.
  if (lat < 49.5 || lat > 61 || lon < -7.4 || lon > 2.5) return false;
  const at = squares();
  for (const dLat of [0, SLACK_LAT, -SLACK_LAT]) {
    for (const dLon of [0, SLACK_LON, -SLACK_LON]) if (at.has(keyOf(lat + dLat, lon + dLon))) return true;
  }
  return false;
}

/** Whether these fixes, oldest first, ran along a railway. PURE. */
export function alongRailway(fixes: ReadonlyArray<{ lat: number; lon: number }>): boolean {
  if (fixes.length < MIN_FIXES) return false;
  const last = fixes[fixes.length - 1];
  if (distanceM(fixes[0].lat, fixes[0].lon, last.lat, last.lon) < MIN_DISPLACEMENT_M) return false;
  const spaced = [last];
  for (let i = fixes.length - 2; i >= 0; i--) {
    const near = spaced[spaced.length - 1];
    if (distanceM(near.lat, near.lon, fixes[i].lat, fixes[i].lon) >= SPACING_M) spaced.push(fixes[i]);
  }
  if (spaced.length < MIN_FIXES) return false;
  return spaced.filter((f) => onRailway(f.lat, f.lon)).length / spaced.length >= MIN_SHARE;
}
