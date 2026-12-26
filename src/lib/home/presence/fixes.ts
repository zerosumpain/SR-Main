// src/lib/home/presence/fixes.ts
//
// The trail's readings, made fit to analyse: what a usable fix is, which two are
// one unbroken track, which place a fix is in, provider readings put back on the
// clock they were taken at, and a sleeping phone's stays put back. PURE. Split
// from `insights.ts` (which re-exports it) so that `moves.ts` can stand between.

import { metresBetween } from './cluster';
import { MAX_USABLE_ACCURACY_M, STILL_RADIUS_M } from './types';

const MINUTE = 60_000;
/**
 * The longest gap between two readings that is still one unbroken track.
 * Ten minutes, not the poll floor's six: Life360 reports a MOVING phone every
 * few minutes of its own choosing, and 6–7 minute gaps split 24 of 37 school
 * runs into nothing (measured on 28 days, 2026-09-28; 10 min recovers 30/37,
 * 12 min no more). A 200 km/h ceiling still refuses a jump.
 */
export const CONTINUOUS_GAP_MINS = 10;
export interface InsightFix {
  subject: string; ts: Date; lat: number | null; lon: number | null;
  accuracyM?: number | null; readingAgeS?: number | null; placeId?: string | null;
  mode?: string | null; speedKmh?: number | null; isHome?: boolean | null;
  /** The writer: 'companion' (the app), 'life360', 'backfill'. Only month-on-month comparisons read it. */
  source?: string | null;
}
export interface InsightPlace {
  id: string; label: string | null; kind: string; lat: number; lon: number; radiusM: number;
  source?: string; suggestedLabel?: string | null; alerts?: boolean;
}
export type Fix = InsightFix & { lat: number; lon: number };
export interface Trip {
  subject: string; from: string; to: string; start: number; end: number; minutes: number;
  mode: string; path: Fix[];
}
export function usableFix(f: InsightFix, now: number): f is Fix {
  return f.lat != null && f.lon != null && Number.isFinite(f.lat) && Number.isFinite(f.lon)
    && Math.abs(f.lat) <= 90 && Math.abs(f.lon) <= 180 && !(f.lat === 0 && f.lon === 0)
    && f.ts.getTime() <= now && Number.isFinite(f.ts.getTime())
    && (f.accuracyM == null || (f.accuracyM >= 0 && f.accuracyM <= MAX_USABLE_ACCURACY_M))
    && (f.readingAgeS == null || (f.readingAgeS >= 0 && f.readingAgeS <= 120));
}
export function continuous(a: Fix, b: Fix): boolean {
  const dt = b.ts.getTime() - a.ts.getTime();
  return dt > 0 && dt <= CONTINUOUS_GAP_MINS * MINUTE && metresBetween(a.lat, a.lon, b.lat, b.lon) / dt * 3600 <= 200;
}
/** A common two-minute analysis cadence keeps five-second phone uploads from
 * looking stationary simply because each step is shorter than GPS accuracy.
 * Preserve invalid observations, gaps, place crossings and the latest fix. */
export function analysisFixes(rows: InsightFix[], now: Date): InsightFix[] {
  const ordered = [...new Map(rows.map(f => [+f.ts, f])).values()].sort((a, b) => +a.ts - +b.ts);
  const out: InsightFix[] = [];
  let kept: InsightFix | null = null, previous: InsightFix | null = null;
  for (const f of ordered) {
    if (!usableFix(f, +now)) {
      if (previous && kept !== previous) out.push(previous);
      out.push(f); kept = null; previous = null; continue;
    }
    if (previous && usableFix(previous, +now) && !continuous(previous, f)) {
      if (kept !== previous) out.push(previous);
      out.push(f); kept = f;
    } else if (!kept || +f.ts - +kept.ts >= 2 * MINUTE || f.placeId !== kept.placeId) {
      out.push(f); kept = f;
    }
    previous = f;
  }
  if (previous && kept !== previous) out.push(previous);
  return out;
}

export function located(f: Fix, places: InsightPlace[]): Fix {
  // The latitude gap alone rules out almost every place before the haversine:
  // ~100k fixes against ~130 places is otherwise 13M haversines per analysis.
  const candidates = places.filter(p => Math.abs(f.lat - p.lat) * 111_320 <= p.radiusM && metresBetween(f.lat, f.lon, p.lat, p.lon) <= p.radiusM
    && (f.accuracyM ?? 0) <= p.radiusM && (f.speedKmh ?? 0) < 90);
  // A named place beats an unnamed one it overlaps: a 266 m street cluster
  // around the school gate otherwise "won" the school run by being nearer.
  const named = (p: InsightPlace) => (p.label || p.kind === 'home' ? 0 : 1);
  candidates.sort((a, b) => named(a) - named(b) || metresBetween(f.lat, f.lon, a.lat, a.lon) - metresBetween(f.lat, f.lon, b.lat, b.lon));
  // Recheck geometry: place ids on historical rows can predate an edited boundary.
  return { ...f, placeId: candidates[0]?.id ?? null };
}
/**
 * How long a repeated provider reading still says "they are still there".
 *
 * Life360 (via Home Assistant) only checks in when the phone moves, so a
 * two-minute poll of a still phone returns the SAME reading for hours, its
 * age (`last_seen`) climbing — median 16–36 minutes across the household,
 * measured 2026-09-28. Refusing every reading over 120 s threw away 92% of
 * the Life360 trail: 28-day coverage read 1–5% and not one route was learned.
 * Six hours covers a still night or a school day; past it, a silent phone is
 * a gap, never a stay.
 */
export const HEARTBEAT_MAX_S = 6 * 3600;
/** Younger than this, a repeat after a MOVING reading is a phone between reports. */
export const HEARTBEAT_MIN_S = 5 * 60;

/**
 * Put provider readings back on the clock they were taken at. PURE.
 *
 * A NEW reading (its seen time differs from the last one) moves to that seen
 * time — `ts − readingAgeS` — which is when the phone was actually there. A
 * REPEAT of the last reading is a heartbeat at the poll time: still here, not
 * moving. A repeat older than `HEARTBEAT_MAX_S` becomes a gap. A heartbeat
 * that a newer reading proves was already out of date (the phone had moved by
 * then) is dropped, so a stale position never follows a fresh one.
 * Readings with no age (the app, backfill) pass through untouched.
 */
export function normaliseReadings(rows: InsightFix[], heartbeatMaxS = HEARTBEAT_MAX_S): InsightFix[] {
  const bySubject = new Map<string, InsightFix[]>();
  for (const r of rows) {
    const list = bySubject.get(r.subject) ?? [];
    list.push(r); bySubject.set(r.subject, list);
  }
  const out: InsightFix[] = [];
  for (const list of bySubject.values()) {
    list.sort((a, b) => +a.ts - +b.ts);
    const kept: InsightFix[] = [], beats = new Set<InsightFix>();
    let lastSeen = -Infinity, lastReading: InsightFix | null = null, moving = false;
    for (const r of list) {
      if (!r.readingAgeS || r.readingAgeS < 0 || r.lat == null || r.lon == null) { kept.push(r); continue; }
      const seen = +r.ts - r.readingAgeS * 1000;
      if (Math.abs(seen - lastSeen) > 5_000) {
        while (kept.length && beats.has(kept.at(-1)!) && +kept.at(-1)!.ts > seen) kept.pop();
        moving = lastReading != null && metresBetween(lastReading.lat!, lastReading.lon!, r.lat, r.lon) > STILL_RADIUS_M;
        lastReading = r; lastSeen = seen;
        kept.push({ ...r, ts: new Date(seen), readingAgeS: 0 });
      } else if (r.readingAgeS < HEARTBEAT_MIN_S && moving) {
        // A moving phone between reports (it reports every minute or three):
        // the repeat says nothing about stillness, and pinning the old spot
        // at the poll time would drag the journey backwards. Skip it.
        continue;
      } else if (r.readingAgeS <= heartbeatMaxS) {
        const beat: InsightFix = { ...r, readingAgeS: 0, speedKmh: 0, mode: 'still' };
        beats.add(beat); kept.push(beat);
      } else {
        kept.push({ ...r, lat: null, lon: null });
      }
    }
    out.push(...kept.sort((a, b) => +a.ts - +b.ts));
  }
  return out;
}

/**
 * The longest silence of a sleeping app phone that still reads as "there".
 * The app turns GPS off while the phone is still and is woken by leaving
 * (region exit, significant change, visit departure), so its silence is
 * stillness — a school day, a night. Past this a flat battery is likelier.
 */
export const SLEEP_BRIDGE_MAX_S = 16 * 3600;
/** Still fixes looked back over to decide which place the phone fell asleep at. */
const SLEEP_LOOKBACK_MS = 15 * MINUTE;
/** Walking pace assumed for a phone that woke without knowing its speed. */
const WAKE_SPEED_MPS = 1.4;

/** The place a phone fell asleep at: the one most of its last still fixes sit in. */
function sleepPlace(list: InsightFix[], i: number, places: InsightPlace[], now: number): InsightPlace | null {
  const a = list[i] as Fix, counts = new Map<string, number>();
  for (let k = i; k >= 0; k--) {
    const f = list[k];
    if (+a.ts - +f.ts > SLEEP_LOOKBACK_MS || !usableFix(f, now) || (f.speedKmh ?? 0) > 3
      || metresBetween(f.lat, f.lon, a.lat, a.lon) > STILL_RADIUS_M) break;
    const id = located(f, places).placeId;
    if (id) counts.set(id, (counts.get(id) ?? 0) + 1);
  }
  const best = [...counts].sort((x, y) => y[1] - x[1])[0];
  return best ? places.find(p => p.id === best[0]) ?? null : null;
}

/**
 * Put back the stays a sleeping app phone does not report. PURE.
 *
 * A Life360 phone repeats its reading every poll, and `normaliseReadings`
 * turns the repeats into heartbeats; the app sends one still fix and goes
 * quiet until it moves. Its first fix after waking is often already a few
 * hundred metres out. Without heartbeats the stay before that and the trail
 * into the journey are both a gap, and no trip is ever made — every app user's
 * trips stopped the day they moved off Life360 (measured 2026-10-25).
 *
 * For each silence longer than `CONTINUOUS_GAP_MINS` between two app fixes
 * (no reading age): if the phone fell asleep still inside a place, and woke
 * either there or close enough to have left it in the last few minutes, still
 * heartbeats at that place fill the silence until it left. The silence after
 * the last fix runs to `now` the same way. Anything else stays a gap. Provider
 * readings are never bridged.
 */
export function bridgeSleeps(rows: InsightFix[], places: InsightPlace[], now: Date): InsightFix[] {
  const bySubject = new Map<string, InsightFix[]>();
  for (const r of rows) {
    const list = bySubject.get(r.subject) ?? [];
    list.push(r); bySubject.set(r.subject, list);
  }
  const out: InsightFix[] = [];
  for (const list of bySubject.values()) {
    list.sort((x, y) => +x.ts - +y.ts);
    for (let i = 0; i < list.length; i++) {
      const a = list[i], b: InsightFix | undefined = list[i + 1];
      out.push(a);
      // The last fix is a silence up to `now`: asleep since arriving home.
      const until = b ? +b.ts : +now;
      if (a.readingAgeS != null || (b && b.readingAgeS != null) || !usableFix(a, +now) || (b && !usableFix(b, +now))) continue;
      if (until - +a.ts <= CONTINUOUS_GAP_MINS * MINUTE || (a.speedKmh ?? 0) > 3) continue;
      // Past the cap a flat battery is likelier than a still phone: a gap.
      if (until - +a.ts > SLEEP_BRIDGE_MAX_S * 1000) continue;
      const place = sleepPlace(list, i, places, +now);
      if (!place) continue;
      let leftAt = until;
      if (b) {
        // Woke INSIDE another place (a visit wake on arriving): it went
        // somewhere unseen; back-dating a departure would invent a trip.
        const woke = located(b as Fix, places).placeId;
        if (woke && woke !== place.id) continue;
        const edge = Math.max(0, metresBetween(place.lat, place.lon, b.lat!, b.lon!) - place.radiusM);
        const speed = (b.speedKmh ?? 0) > 1 ? b.speedKmh! / 3.6 : WAKE_SPEED_MPS;
        leftAt = +b.ts - (edge / speed) * 1000;
        // Woke too far out to have only just left: where it was meanwhile is unknown.
        if (+b.ts - leftAt > (CONTINUOUS_GAP_MINS - 1) * MINUTE) continue;
      }
      const end = leftAt - 1000;
      // At the fix's own spot if that is the place, else the place's centre (a
      // fix flickering into an overlapping circle must not move the stay).
      const at = located(a as Fix, places).placeId === place.id ? { lat: a.lat, lon: a.lon } : { lat: place.lat, lon: place.lon };
      const beat = (t: number): InsightFix => ({ ...a, ...at, ts: new Date(t), speedKmh: 0, mode: 'still', placeId: place.id });
      for (let t = +a.ts + 2 * MINUTE; t < end; t += 2 * MINUTE) out.push(beat(t));
      if (end > +a.ts) out.push(beat(end));
    }
  }
  return out.sort((x, y) => +x.ts - +y.ts);
}
