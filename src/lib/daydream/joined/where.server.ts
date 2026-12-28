// src/lib/daydream/joined/where.server.ts
//
// Where things are, and what being there says about them. OWNER ONLY.
//
// Three sources, best first: where a phone actually was (`arrivals`), the stays
// on a planned trip, and the town a thing names. A phone's position goes only to
// the household's own geocoder (`home/presence/geocode.server.ts`); the public one
// is asked about towns, and nothing smaller.

import { and, asc, eq, gte, inArray, isNotNull, isNull, sql } from 'drizzle-orm';
import { db } from '$lib/db';
import { daydreamPlaces, daydreamTrail, tripStay } from '$lib/db/schema';
import { normaliseName } from '$lib/intel-client/names';
import { metresBetween } from '$lib/home/presence/cluster';
import { lookupSpot } from '$lib/home/presence/geocode.server';
import { categoryOf, type PatternPlace } from '$lib/home/presence/patterns';
import { loadPlaceTypes, refreshPlaceTypes } from '$lib/home/presence/place-types.server';
import { getSetting, setSetting } from '$lib/server/models/settings';
import { geocodePlace } from '$lib/tools/geocode';
import { errMsg } from '../types';
import { contextsOfPlace, type Context } from './context';
import type { Arrival } from './where';
import type { Trace } from './traces';

const DAY = 86_400_000;
const LOOK_BACK_DAYS = 14;
/** Far enough from home that being there is being away. */
const AWAY_KM = 25;
/** Shorter than this is passing through. */
const STAY_MINS = 20;
/** New spots looked up, and towns placed, in one cycle. */
const LOOKUPS = 4;
const SPOTS_KEY = 'daydream.spots';
/** Two decimals: about a kilometre. What leaves this file is never finer. */
const coarse = (n: number) => Math.round(n * 100) / 100;

type Spot = { name: string; address: string; kind: string };

export interface Whereabouts {
  list: Arrival[];
  home: { lat: number; lon: number } | null;
  places: Array<{ name: string; lat: number; lon: number }>;
}

/**
 * Everywhere away from home that somebody in the household has stopped at lately,
 * and what being there implies. The geocoder gives an address; what is AT it is
 * the search the nightly patterns report makes (`place-types.server.ts`), under
 * its rules: a name or an address goes out, and never who, when, or a home.
 * `ask`: that search may be made now, for the new ones.
 */
export async function arrivals(now: Date, opts: { ask: boolean }): Promise<Whereabouts> {
  const since = new Date(now.getTime() - LOOK_BACK_DAYS * DAY);
  const day = sql<string>`(${daydreamTrail.ts} AT TIME ZONE 'Europe/London')::date::text`;
  const minutes = sql<number>`count(distinct date_bin('2 minutes', ${daydreamTrail.ts}, timestamptz '2000-01-01'))::int * 2`;
  const lat = sql<number>`round(${daydreamTrail.lat}::numeric, 3)::float8`;
  const lon = sql<number>`round(${daydreamTrail.lon}::numeric, 3)::float8`;
  const [rows, seen, loose] = await Promise.all([
    db.select().from(daydreamPlaces).where(eq(daydreamPlaces.status, 'active')),
    db.select({ who: daydreamTrail.subject, placeId: daydreamTrail.placeId, day, minutes }).from(daydreamTrail)
      .where(and(gte(daydreamTrail.ts, since), isNotNull(daydreamTrail.placeId))).groupBy(daydreamTrail.subject, daydreamTrail.placeId, day),
    // Not a kept place yet: the first hours anywhere new. About a hundred metres to a square.
    db.select({ who: daydreamTrail.subject, day, minutes, lat, lon }).from(daydreamTrail)
      .where(and(gte(daydreamTrail.ts, since), isNull(daydreamTrail.placeId), isNotNull(daydreamTrail.lat), sql`coalesce(${daydreamTrail.speedKmh}, 0) < 7`, sql`coalesce(${daydreamTrail.mode}, '') not in ('rail', 'vehicle')`))
      .groupBy(daydreamTrail.subject, day, lat, lon),
  ]);
  const home = rows.find((p) => p.kind === 'home' && (!p.label?.trim() || /^home$/i.test(p.label.trim()))) ?? null;
  const named = rows.flatMap((p) => (p.label?.trim() ? [{ name: p.label.trim(), lat: p.lat, lon: p.lon }] : []));
  if (!home) return { list: [], home: null, places: named };
  const away = (a: number, b: number) => metresBetween(home.lat, home.lon, a, b) / 1000 >= AWAY_KM;

  const stops: Array<{ who: string; day: string; place: PatternPlace & { suggestedLabel?: string | null; suggestedAddress?: string | null } }> = [];
  const byId = new Map(rows.map((p) => [p.id, p]));
  for (const s of seen) {
    const p = byId.get(s.placeId!);
    if (p && s.minutes >= STAY_MINS && away(p.lat, p.lon)) stops.push({ who: s.who, day: s.day, place: p as PatternPlace });
  }
  const spots = (await getSetting<Record<string, Spot>>(SPOTS_KEY).catch(() => null)) ?? {};
  let asked = 0;
  for (const s of loose.filter((x) => x.minutes >= STAY_MINS && away(x.lat, x.lon)).sort((a, b) => b.day.localeCompare(a.day))) {
    const key = `${s.lat},${s.lon}`;
    if (!spots[key]) {
      if (asked >= LOOKUPS) continue;
      asked++;
      const hit = await lookupSpot(s.lat, s.lon);
      // Nothing back may be the geocoder being away, so it is not written down as nowhere.
      if (!hit) continue;
      spots[key] = { name: hit.label, address: hit.address, kind: hit.kind };
    }
    const spot = spots[key];
    stops.push({ who: s.who, day: s.day, place: { id: `spot:${key}`, label: null, kind: 'other', lat: s.lat, lon: s.lon, suggestedKind: spot.kind, suggestedLabel: spot.name, suggestedAddress: spot.address, radiusM: 100 } as PatternPlace });
  }
  if (asked) await setSetting(SPOTS_KEY, Object.fromEntries(Object.entries(spots).slice(-300))).catch((err: unknown) => console.error('[joined] spots not kept:', errMsg(err)));

  const places = [...new Map(stops.map((s) => [s.place.id, s.place])).values()];
  const types = opts.ask ? await refreshPlaceTypes(places, home.id, 1).then((r) => r.cache).catch(() => loadPlaceTypes()) : await loadPlaceTypes();
  const list = new Map<string, Arrival>();
  for (const { who, day: d, place: p } of stops) {
    const type = types[p.id] ?? null;
    const own = p.label?.trim();
    const name = own || type?.name || p.suggestedLabel?.trim();
    if (!name) continue;
    // Far from home `categoryOf` says only "far", so what the search found speaks first: it is a hint of what the trip is for, and not a fact about the place.
    const category = type && type.category !== 'other' ? type.category : categoryOf({ ...p, lookup: type }, home.id, home);
    const key = `${who}|${name}`;
    list.set(key, {
      who, name, what: type?.type ?? null, days: [...new Set([...(list.get(key)?.days ?? []), d])].sort(), lat: coarse(p.lat), lon: coarse(p.lon),
      contexts: [...new Set<Context>([...contextsOfPlace(category), 'travel'])],
    });
  }
  return { list: [...list.values()], home: { lat: home.lat, lon: home.lon }, places: named };
}

/** Put on the map what can be: by arrival, by the trip's own stays, by a place he has named, then by its town. */
export async function locate(traces: readonly Trace[], where: Whereabouts, today: string): Promise<Trace[]> {
  const trips = traces.filter((t) => t.stream === 'trip').map((t) => t.ref.slice('trip:'.length));
  const stays = trips.length ? await db.select({ tripId: tripStay.tripId, name: tripStay.name, lat: tripStay.lat, lng: tripStay.lng }).from(tripStay).where(inArray(tripStay.tripId, trips)).orderBy(asc(tripStay.fromDate)) : [];
  const known = new Map(where.places.map((p) => [normaliseName(p.name), p]));
  const at = (name: string, lat: number, lon: number) => ({ name, lat: coarse(lat), lon: coarse(lon) });
  let asked = 0;
  const out: Trace[] = [];
  for (const t of traces) {
    if (t.at) { out.push(t); continue; }
    const stay = t.stream === 'trip' ? stays.find((s) => `trip:${s.tripId}` === t.ref) : null;
    const mine = [...t.names, t.town ?? ''].map((n) => known.get(normaliseName(n))).find(Boolean);
    if (stay) { out.push({ ...t, at: at(stay.name, stay.lat, stay.lng) }); continue; }
    // A shop's email names the shop. A booking's names where to be.
    if (mine && (t.stream !== 'email' || (t.fixed && t.standing === 'booked'))) { out.push({ ...t, at: at(mine.name, mine.lat, mine.lon) }); continue; }
    // Only what is ahead can clash, and the public geocoder takes one question a second.
    const ahead = (t.fixed || t.span) && t.standing !== 'idea' && t.dates.some((d) => d >= today);
    if (!t.town || !ahead) { out.push(t); continue; }
    const hit = asked < LOOKUPS * 3 ? await geocodePlace(t.town, { keep: true }).catch(() => null) : null;
    if (hit?.source !== 'cache') asked++;
    out.push(hit ? { ...t, at: at(t.town, hit.lat, hit.lng) } : t);
  }
  return out;
}
