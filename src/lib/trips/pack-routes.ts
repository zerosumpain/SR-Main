// src/lib/trips/pack-routes.ts
//
// Walks and rides as things to do. Out in the country the day is a route, not
// a sight: OpenStreetMap's waymarked trails become places in the research with
// a length, a time and where they start, so the planner can put one in a day
// like anything else. Pure: the I/O is in ./pack.server.

import type { Source } from './decisions';
import type { LatLng } from './model';
import type { PackCandidate } from './pack';
import { haversineM } from './solver/estimate';

/** How far out a trail may start, and how near a long path must pass to walk a stretch of it. */
export const ROUTES_RADIUS_M = 12_000;
const STRETCH_WITHIN_M = 5_000;
export const KEEP_ROUTES = 10;
/** An afternoon's worth: longer than this and it is a day's expedition. */
const LONGEST_MIN = 240;
const STRETCH_MIN = 120;
const KMH = { walk: 4, ride: 12, mtb: 10 };
/** UK trail grades, as signed. */
const GRADE: Record<string, string> = { green: 'graded green, easy', blue: 'graded blue, moderate', red: 'graded red, difficult', black: 'graded black, severe' };

/** Asked for by name ("Look further: bike rides"). */
export const wantsRoutes = (theme: string | null) => /\b(walk|hik|trail|route|cycl|bik|ride|mtb)/i.test(theme ?? '');

/** National and international routes are left out: hundreds of km of geometry for a path nobody does in a day. */
export function routesQuery(anchors: LatLng[], radiusM = ROUTES_RADIUS_M): string {
  const lines = anchors.slice(0, 2).map((a) => `relation["type"="route"]["route"~"^(hiking|foot|walking|bicycle|mtb)$"]["name"]["network"!~"^(iwn|nwn|icn|ncn)$"](around:${Math.round(radiusM)},${a.lat.toFixed(6)},${a.lng.toFixed(6)});`);
  return `[out:json][timeout:45];(\n${lines.join('\n')}\n);out geom 60;`;
}

type Pt = { lat: number; lon: number };
interface Relation {
  type?: string;
  id?: number;
  tags?: Record<string, string>;
  members?: Array<{ type?: string; geometry?: Array<Pt | null> }>;
}

const at = (p: Pt): LatLng => ({ lat: p.lat, lng: p.lon });
const key = (p: Pt) => `${p.lat.toFixed(5)},${p.lon.toFixed(5)}`;
const round5 = (min: number) => Math.max(15, Math.round(min / 5) * 5);
const km = (m: number) => `${m < 9_950 ? (m / 1000).toFixed(1).replace(/\.0$/, '') : Math.round(m / 1000)} km`;
export const spell = (min: number) => (min < 60 ? `${min} min` : `${Math.floor(min / 60)} h${min % 60 ? ` ${min % 60} min` : ''}`);

/**
 * Whether the ways join up into a ring, run from one end to another, or
 * cannot be told (branches, gaps): a point where an odd number of ways end is
 * a loose end.
 */
function shapeOf(ways: Pt[][]): 'loop' | 'line' | null {
  const ends = new Map<string, { n: number; p: Pt }>();
  for (const w of ways) for (const p of [w[0], w[w.length - 1]]) ends.set(key(p), { n: (ends.get(key(p))?.n ?? 0) + 1, p });
  const loose = [...ends.values()].filter((e) => e.n % 2);
  if (!loose.length) return 'loop';
  return loose.length === 2 && haversineM(at(loose[0].p), at(loose[1].p)) > 400 ? 'line' : null;
}

/** Overpass's routes → candidates, each with how long it takes and one line that says what it is. */
export function routeCandidates(answer: unknown, anchors: LatLng[]): PackCandidate[] {
  const out: PackCandidate[] = [];
  for (const r of (answer as { elements?: Relation[] } | null)?.elements ?? []) {
    const t = r.tags ?? {};
    const name = t.name?.trim();
    const ways = (r.members ?? []).filter((m) => m.type === 'way').map((m) => (m.geometry ?? []).filter((p): p is Pt => !!p)).filter((w) => w.length > 1);
    if (r.type !== 'relation' || !r.id || !name || !ways.length || !anchors.length) continue;
    const mtb = t.route === 'mtb';
    const ride = mtb || t.route === 'bicycle';
    const length = ways.reduce((sum, w) => sum + w.slice(1).reduce((s, p, i) => s + haversineM(at(w[i]), at(p)), 0), 0);
    const away = (p: Pt) => Math.min(...anchors.map((a) => haversineM(a, at(p))));
    let nearest = ways[0][0];
    let nearestM = Infinity;
    for (const w of ways) for (const p of w) {
      const d = away(p);
      if (d < nearestM) [nearest, nearestM] = [p, d];
    }
    if (length < (ride ? 3_000 : 1_000)) continue;
    const minutes = (m: number) => round5((m / 1000 / (mtb ? KMH.mtb : ride ? KMH.ride : KMH.walk)) * 60);
    const shape = t.roundtrip === 'yes' ? 'loop' : shapeOf(ways);
    const grade = mtb ? GRADE[(t.colour ?? '').toLowerCase()] : undefined;
    const what = mtb ? 'mountain bike trail' : ride ? 'cycle route' : 'waymarked walk';
    const whole = minutes(length) <= LONGEST_MIN;
    // A hard trail is somewhere to go, never a stretch to drop a family on.
    if (!whole && (nearestM > STRETCH_WITHIN_M || /difficult|severe/.test(grade ?? ''))) continue;
    const thereAndBack = whole && shape === 'line' && minutes(length * 2) <= LONGEST_MIN;
    const durationMin = whole ? minutes(thereAndBack ? length * 2 : length) : STRETCH_MIN;
    const about = whole
      ? `${km(length)} ${shape === 'loop' ? 'circular ' : ''}${what}${grade ? `, ${grade}` : ''}${shape === 'line' ? (thereAndBack ? ' each way' : ', one way') : ''}. About ${spell(durationMin)}${thereAndBack ? ' there and back' : ''}.`
      : `A long ${ride ? 'cycle route' : 'path'} that passes ${km(nearestM)} away. ${ride ? 'Ride' : 'Walk'} a stretch and come back the same way, about ${spell(STRETCH_MIN)}.`;
    // A trail starts where its first way does; a stretch of a long path starts where it is nearest.
    const start = at(whole ? ways[0][0] : nearest);
    const site = mtb ? 'mtb' : ride ? 'cycling' : 'hiking';
    const links: Source[] = [{ url: `https://${site}.waymarkedtrails.org/#route?id=${r.id}&type=relation`, title: 'The route on a map (Waymarked Trails)' }];
    out.push({
      osmId: `relation/${r.id}`,
      name: `${name}${ride && !/\b(cycl|bik|mtb|ride)/i.test(name) ? ' by bike' : ''}${whole ? '' : ' (a stretch)'}`,
      location: start,
      address: null,
      kind: ride ? 'experience' : 'walk',
      tags: ['route', ride ? 'cycling' : 'walking', 'outdoor', 'free'],
      openingHours: null,
      website: null,
      wikidata: null,
      distanceM: Math.round(away({ lat: start.lat, lon: start.lng })),
      sitelinks: null,
      imageFile: null,
      about,
      durationMin,
      hard: /difficult|severe/.test(grade ?? ''),
      links,
    });
  }
  return out.sort((a, b) => a.distanceM - b.distanceM || a.name.localeCompare(b.name));
}

/** Some of each, nearest first: whole trails before stretches of long paths, and no more than two of those. */
export function selectRoutes(cands: PackCandidate[], keep = KEEP_ROUTES, exclude: Set<string> = new Set()): PackCandidate[] {
  const seen = new Set<string>();
  const pool = cands.filter((c) => {
    const n = c.name.toLowerCase();
    if (exclude.has(c.osmId) || exclude.has(n) || seen.has(n)) return false;
    seen.add(n);
    return true;
  });
  const stretch = (c: PackCandidate) => c.name.endsWith('(a stretch)');
  const of = (tag: string) => {
    const mine = pool.filter((c) => c.tags.includes(tag));
    return [...mine.filter((c) => !stretch(c)), ...mine.filter(stretch).slice(0, 2)];
  };
  const [walks, rides] = [of('walking'), of('cycling')];
  const out: PackCandidate[] = [];
  for (let i = 0; out.length < keep && (i < walks.length || i < rides.length); i++) out.push(...[walks[i], rides[i]].filter((c): c is PackCandidate => !!c));
  return out.slice(0, keep);
}

// ── How to get there ───────────────────────────────────────────────────────

export interface WayThere {
  mode: 'walk' | 'cycle' | 'drive';
  min: number;
}

/**
 * Roughly how long a place is by each way worth taking: on foot up to an
 * hour, by bike up to an hour, by car when it is more than a walk. An estimate
 * from the distance; the plan's own legs are routed.
 */
export function waysThere(distanceM: number, modes: readonly string[]): WayThere[] {
  if (!Number.isFinite(distanceM)) return [];
  const road = (distanceM * 1.3) / 1000;
  const far = distanceM > 3_500;
  const five = (m: number) => Math.max(5, Math.round(m / 5) * 5);
  const out: WayThere[] = [];
  const walk = (road / 4.8) * 60;
  const cycle = (road / 14) * 60;
  if (walk <= 60) out.push({ mode: 'walk', min: Math.max(1, Math.round(walk)) });
  if (cycle <= 60 && walk > 15 && (far || modes.includes('cycle'))) out.push({ mode: 'cycle', min: five(cycle) });
  // Country roads, and five minutes to park.
  if (walk > 15 && (far || modes.includes('drive') || modes.includes('taxi'))) out.push({ mode: 'drive', min: five((road / 45) * 60 + 5) });
  return out;
}

const WAY: Record<WayThere['mode'], string> = { walk: 'walk', cycle: 'by bike', drive: 'drive' };
/** "25 min drive, 55 min by bike". */
export const waysText = (ways: WayThere[]) => [...ways].sort((a, b) => a.min - b.min).map((w) => `${spell(w.min)} ${WAY[w.mode]}`).join(', ');
