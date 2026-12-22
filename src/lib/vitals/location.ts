import { eq } from 'drizzle-orm';
import { db } from '$lib/db';
import { homeAssistantConfig } from '$lib/db/schema';

export interface VitalsLocation {
  lat: number;
  lon: number;
  /** Town-level label, or null when it could not be resolved. */
  town: string | null;
}

// Cold-start fallback only — used before the first successful Home Assistant
// query. `town` stays null so the hero never displays a wrong place name.
const FALLBACK: VitalsLocation = { lat: 51.5, lon: -0.1, town: null };

/**
 * True when `loc` is the cold-start default rather than a position Home
 * Assistant ever gave (by identity: the fallback is never copied). A caller
 * that draws something from the position itself, like the landing sky's sun,
 * uses this to say "unknown" instead of describing London.
 */
export function isColdFallback(loc: VitalsLocation): boolean {
  return loc === FALLBACK;
}

const HA_ENTITY = 'person.john';
const LOCATION_TTL_MS = 10 * 60 * 1000; // HA position re-query cadence
const COLD_TTL_MS = 60 * 1000; // brief cache when HA is unreachable
const GEOCODE_TTL_MS = 6 * 60 * 60 * 1000; // town name barely changes
const HTTP_TIMEOUT_MS = 8000;

let cached: { value: VitalsLocation; expires: number } | null = null;
let lastGood: VitalsLocation | null = null;
const geocodeCache = new Map<string, { town: string | null; expires: number }>();

async function getHaConfig(): Promise<{ url: string; token: string } | null> {
  try {
    const [cfg] = await db
      .select()
      .from(homeAssistantConfig)
      .where(eq(homeAssistantConfig.id, 'default'))
      .limit(1);
    if (cfg?.url && cfg?.token) {
      return { url: cfg.url.replace(/\/$/, ''), token: cfg.token };
    }
  } catch (err) {
    console.warn('[vitals-location] HA config read failed:', err);
  }
  return null;
}

async function queryHaCoords(): Promise<{ lat: number; lon: number } | null> {
  const cfg = await getHaConfig();
  if (!cfg) return null;
  try {
    const res = await fetch(`${cfg.url}/api/states/${HA_ENTITY}`, {
      headers: { Authorization: `Bearer ${cfg.token}` },
      signal: AbortSignal.timeout(HTTP_TIMEOUT_MS),
    });
    if (!res.ok) return null;
    const data = await res.json();
    const lat = data?.attributes?.latitude;
    const lon = data?.attributes?.longitude;
    if (typeof lat === 'number' && typeof lon === 'number') return { lat, lon };
  } catch (err) {
    console.warn('[vitals-location] HA query failed:', err);
  }
  return null;
}

/** About a kilometre. The exact position goes no further than the line that reads it. */
export const coarse = (deg: number): number => Math.round(deg * 100) / 100;

/**
 * The place name the public may see: a town, or the wider area when there is
 * no town. A village, hamlet or suburb is small enough to point at a home, so
 * it is never used, even when it is the only name on offer.
 */
export function publicTown(address: Record<string, string | undefined>): string | null {
  return address.town || address.city || address.municipality || address.county || null;
}

/**
 * Town name for a coordinate.
 *
 * Nominatim is used for this caller because it returns a town at zoom 12 and
 * permits the long-lived cache used below.
 */
async function reverseGeocode(lat: number, lon: number): Promise<string | null> {
  // Round to ~1 km so the cache is effective and Nominatim's usage policy
  // (heavy caching, low request volume) is respected.
  const key = `${lat.toFixed(2)},${lon.toFixed(2)}`;
  const now = Date.now();
  const hit = geocodeCache.get(key);
  if (hit && hit.expires > now) return hit.town;

  try {
    const params = new URLSearchParams({
      lat: String(lat),
      lon: String(lon),
      format: 'json',
      zoom: '12', // town / city granularity
    });
    const res = await fetch(`https://nominatim.openstreetmap.org/reverse?${params}`, {
      headers: { 'User-Agent': 'strangeramblings.com vitals (john@strangeramblings.com)' },
      signal: AbortSignal.timeout(HTTP_TIMEOUT_MS),
    });
    if (res.ok) {
      const data = await res.json();
      const a = (data?.address ?? {}) as Record<string, string>;
      const town = publicTown(a);
      geocodeCache.set(key, { town, expires: now + GEOCODE_TTL_MS });
      return town;
    }
  } catch (err) {
    console.warn('[vitals-location] reverse geocode failed:', err);
  }
  return hit?.town ?? null;
}

/** The one read in flight, so concurrent callers on a cold cache share it. */
let inflight: Promise<VitalsLocation> | null = null;

async function resolveLocation(): Promise<VitalsLocation> {
  const now = Date.now();
  const coords = await queryHaCoords();
  if (!coords) {
    const fb = lastGood ?? FALLBACK;
    cached = { value: fb, expires: now + COLD_TTL_MS };
    return fb;
  }

  // Rounded once, here, so the outside map and weather services, the cache and
  // the sun all get the same coarse position.
  const lat = coarse(coords.lat);
  const lon = coarse(coords.lon);
  const town = await reverseGeocode(lat, lon);
  const value: VitalsLocation = { lat, lon, town };
  lastGood = value;
  cached = { value, expires: Date.now() + LOCATION_TTL_MS };
  return value;
}

/**
 * Resolve the current location from Home Assistant's `person.john`
 * entity, reverse-geocoded to a town. Coordinates are for server-side weather
 * lookup only; never expose them to clients. Falls back to the last known
 * location, then a neutral default, and never throws.
 *
 * Single-flight: however many callers arrive while the cache is cold (the
 * landing page's load, /api/vitals/state, several visitors at once), one
 * Home Assistant query and at most one reverse geocode run, and they all
 * receive its answer.
 */
export function getVitalsLocation(): Promise<VitalsLocation> {
  if (cached && cached.expires > Date.now()) return Promise.resolve(cached.value);
  return (inflight ??= resolveLocation().finally(() => {
    inflight = null;
  }));
}

/**
 * The newest location already resolved, without waiting: the cached answer
 * even if it has expired (the position moves slowly), or null before Home
 * Assistant has been asked at all. When the cache has expired it starts the
 * one shared refresh in the background, so the next caller has a fresh one.
 */
export function peekVitalsLocation(): VitalsLocation | null {
  if (!cached || cached.expires <= Date.now()) void getVitalsLocation().catch(() => {});
  return cached?.value ?? null;
}
