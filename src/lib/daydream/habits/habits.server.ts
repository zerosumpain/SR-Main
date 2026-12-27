// src/lib/daydream/habits/habits.server.ts
//
// His habits, what they have done, and finding whether one's moment has come.
// OWNER ONLY: his own phone, his own diary.
//
// Finding a moment is a read or two. Only once one has come is everything he
// holds gathered up, and only when something bears on it is a model asked. A
// position goes to the household's own geocoder and no further
// (`home/presence/geocode.server.ts`); the model is given a place's name.

import { and, desc, eq, gte, inArray, isNotNull, sql } from 'drizzle-orm';
import { db } from '$lib/db';
import { appSettings, daydreamPlaces, daydreamTrail } from '$lib/db/schema';
import { metresBetween } from '$lib/home/presence/cluster';
import { lookupSpot } from '$lib/home/presence/geocode.server';
import { loadPlaceTypes } from '$lib/home/presence/place-types.server';
import { localDay } from '../features/build';
import { familyCalendar } from '../family-calendar.server';
import { OWN_HOME, isOut } from '../here/here';
import { linksIn } from '../joined/join';
import { calendarTrace, type Trace } from '../joined/traces';
import { DEFAULT_SUBJECT } from '../types';
import { backHome, clockDue, isStock, owed, readFired, readHabits, settledAt, withFired, type Fired, type Fix, type Habit, type When } from './habits';
import { cameWhileOut, cardsFrom, comingUp, goesWith, nearHim, saysIt, type Moment, type Spot } from './moment';

const HABITS_KEY = 'daydream.habits';
const FIRED_KEY = 'daydream.habits.fired';
const ASKED_KEY = 'daydream.habits.asked';
const SPOTS_KEY = 'daydream.spots';
const MINUTE = 60_000;
const DAY = 86_400_000;

// Straight from the table: the page writes in one process and the worker reads in another, and settings are held for half a minute.
async function fresh(keys: string[]): Promise<Record<string, unknown>> {
  const rows = await db.select({ key: appSettings.key, value: appSettings.value }).from(appSettings).where(inArray(appSettings.key, keys));
  return Object.fromEntries(rows.map((r) => [r.key, r.value]));
}
const put = (key: string, value: unknown) =>
  db.insert(appSettings).values({ key, value }).onConflictDoUpdate({ target: appSettings.key, set: { value, updatedAt: new Date() } });

export async function loadHabits(): Promise<{ habits: Habit[]; fired: Fired[]; asked: string | null }> {
  const v = await fresh([HABITS_KEY, FIRED_KEY, ASKED_KEY]);
  const asked = v[ASKED_KEY] as { id?: unknown; at?: unknown } | undefined;
  // One nobody took up in an hour was for a moment that has gone.
  const live = typeof asked?.id === 'string' && typeof asked.at === 'string' && Date.now() - Date.parse(asked.at) < 60 * MINUTE;
  return { habits: readHabits(v[HABITS_KEY]), fired: readFired(v[FIRED_KEY]), asked: live ? (asked!.id as string) : null };
}

export async function saveHabit(h: Habit): Promise<void> {
  const { habits } = await loadHabits();
  await put(HABITS_KEY, habits.some((x) => x.id === h.id) ? habits.map((x) => (x.id === h.id ? h : x)) : [...habits, h]);
}
export async function dropHabit(id: string): Promise<void> {
  const { habits } = await loadHabits();
  // A built-in one goes back to how it came.
  await put(HABITS_KEY, habits.filter((x) => x.id !== id));
}
export const askFor = (id: string, now = new Date()) => put(ASKED_KEY, { id, at: now.toISOString() });
export const askedDone = () => db.delete(appSettings).where(eq(appSettings.key, ASKED_KEY));

export async function noteFired(f: Fired): Promise<void> {
  await put(FIRED_KEY, withFired(readFired((await fresh([FIRED_KEY]))[FIRED_KEY]), f));
}

// ── Where he is ─────────────────────────────────────────────────────────────

async function trailSince(since: Date): Promise<Fix[]> {
  const rows = await db.select({ ts: daydreamTrail.ts, lat: daydreamTrail.lat, lon: daydreamTrail.lon, speedKmh: daydreamTrail.speedKmh, home: daydreamTrail.isHome }).from(daydreamTrail)
    .where(and(eq(daydreamTrail.subject, DEFAULT_SUBJECT), gte(daydreamTrail.ts, since), isNotNull(daydreamTrail.lat), isNotNull(daydreamTrail.lon), sql`coalesce(${daydreamTrail.accuracyM}, 0) <= 150`, sql`coalesce(${daydreamTrail.readingAgeS}, 0) <= 120`))
    .orderBy(desc(daydreamTrail.ts)).limit(4000);
  return rows.reverse().map((r) => ({ ...r, lat: r.lat!, lon: r.lon! }));
}

/** Home or not, every five minutes: days of it, in a few hundred rows. */
async function homeSince(since: Date): Promise<Fix[]> {
  const bin = sql`date_bin('5 minutes', ${daydreamTrail.ts}, timestamptz '2000-01-01')`;
  const rows = await db.select({ ts: sql<string>`max(${daydreamTrail.ts})`, home: sql<boolean>`bool_or(${daydreamTrail.isHome})` }).from(daydreamTrail)
    .where(and(eq(daydreamTrail.subject, DEFAULT_SUBJECT), gte(daydreamTrail.ts, since), isNotNull(daydreamTrail.isHome))).groupBy(bin).orderBy(bin);
  return rows.map((r) => ({ ts: new Date(r.ts), lat: 0, lon: 0, speedKmh: null, home: r.home }));
}

const hush = new Map<string, number>();
/** The name of a spot that is not a kept place. Kept, so one spot is asked about once. */
async function nameSpot(lat: number, lon: number): Promise<{ name: string; address: string; kind: string } | null> {
  const key = `${Math.round(lat * 1000) / 1000},${Math.round(lon * 1000) / 1000}`;
  const spots = ((await fresh([SPOTS_KEY]))[SPOTS_KEY] ?? {}) as Record<string, { name: string; address: string; kind: string }>;
  if (spots[key]) return spots[key];
  // Nobody could say, a moment ago. Asking again every two minutes would not help.
  if ((hush.get(key) ?? 0) > Date.now()) return null;
  const hit = await lookupSpot(lat, lon);
  if (!hit) {
    hush.set(key, Date.now() + 30 * MINUTE);
    return null;
  }
  const spot = { name: hit.label, address: hit.address, kind: hit.kind };
  await put(SPOTS_KEY, Object.fromEntries([...Object.entries(spots), [key, spot]].slice(-300)));
  return spot;
}

/** Everything he holds, put in its place. Labels are read and never asked for here. */
async function everything(now: Date) {
  const [{ loadTraces }, { household }, { placeAll }] = await Promise.all([import('../joined/traces.server'), import('../joined/joined.server'), import('../joined/place-all.server')]);
  const [{ traces }, who] = await Promise.all([loadTraces(now), household()]);
  return placeAll(traces, who, now, { ask: false });
}

const clock = (d: Date) => d.toLocaleTimeString('en-GB', { timeZone: 'Europe/London', hour: '2-digit', minute: '2-digit' });
const coarse = (n: number) => Math.round(n * 100) / 100;
/** A look at one area is good for this long. */
const GAP_DAYS = 3;
/** This far from home, being there is worth a look even with nothing on the cards. */
const FAR_KM = 40;
const SAME_AREA_M = 2_000;

/** The key it was given last time, when he is still about there. */
function areaKey(fired: readonly Fired[], h: Habit, lat: number, lon: number, now: Date, day: string): { key: string; lately: boolean } {
  for (const f of [...fired].reverse()) {
    if (f.habit !== h.id || +now - Date.parse(f.at) > GAP_DAYS * DAY) continue;
    const m = /^spot:(\S+):(-?[\d.]+),(-?[\d.]+)$/.exec(f.key);
    if (!m || metresBetween(Number(m[2]), Number(m[3]), lat, lon) > SAME_AREA_M) continue;
    if (m[1] === day) return { key: f.key, lately: false };
    if (f.came === 'note' || f.came === 'nothing') return { key: f.key, lately: true };
  }
  return { key: `spot:${day}:${coarse(lat)},${coarse(lon)}`, lately: false };
}

type Settled = Extract<When, { kind: 'settled' }>;
export type Found = Omit<Moment, 'found'> & { gather: () => Promise<Trace[]> };

async function settledMoment(h: Habit, w: Settled, fired: readonly Fired[], now: Date, asked: boolean): Promise<Found | null> {
  const fixes = await trailSince(new Date(+now - (w.minutes + (asked ? 720 : 75)) * MINUTE));
  const at = settledAt(fixes, w.minutes, now) ?? (asked && fixes.length ? { ...fixes.at(-1)!, since: fixes.at(-1)!.ts } : null);
  if (!at) return null;
  const today = localDay(now);
  const places = await db.select().from(daydreamPlaces).where(eq(daydreamPlaces.status, 'active'));
  const isOwn = (p: (typeof places)[number]) => p.kind === 'home' && (!p.label?.trim() || /^home$/i.test(p.label.trim()));
  const home = places.find(isOwn);
  const away = (p: { lat: number; lon: number }) => metresBetween(p.lat, p.lon, at.lat, at.lon);
  const place = places.filter((p) => away(p) <= p.radiusM).sort((a, b) => away(a) - away(b))[0] ?? null;
  const km = home ? away(home) / 1000 : null;
  if (!w.match && !asked) {
    if (km === null || km < w.km) return null;
    // His own door and his desk are not somewhere he has turned up.
    if (place && !isOut({ kind: isOwn(place) ? OWN_HOME : place.kind })) return null;
    // A place he goes to that has a name is `daydream-here`'s, which keeps this same habit: never two looks at one stop.
    if (isStock(h.id) && (place?.label?.trim() || place?.suggestedLabel?.trim())) return null;
  }
  const { key, lately } = areaKey(fired, h, at.lat, at.lon, now, today);
  if (!asked && (lately || !owed(fired, h, key, now))) return null;
  const types = await loadPlaceTypes();
  const known = place ? { name: place.label?.trim() || types[place.id]?.name || place.suggestedLabel?.trim() || '', address: place.suggestedAddress?.trim() ?? '', kind: types[place.id]?.type ?? place.kind } : null;
  const spot = known?.name ? known : await nameSpot(at.lat, at.lon);
  if (!spot?.name) return null;
  if (w.match && !`${spot.name} ${spot.address}`.toLowerCase().includes(w.match.toLowerCase())) return null;
  const here: Spot = { name: spot.name, address: spot.address || spot.name, lat: at.lat, lon: at.lon };
  return {
    // Somebody's home, or a spot nobody can say what it is, which may be one.
    company: place ? place.kind === 'home' && !isOwn(place) : !spot.kind || spot.kind === 'unknown' || spot.kind === 'other',
    key, ref: `place:${place?.id ?? key}`, about: spot.name, href: '/home/people/places', anyway: !!h.ask || asked || (km ?? 0) >= FAR_KM,
    card: `John is at ${spot.name}${spot.address && spot.address !== spot.name ? ` (${spot.address})` : ''}, and has been there or close by since ${clock(at.since)}.${km === null ? '' : ` It is about ${Math.max(1, Math.round(km))} km from home.`}${spot.kind && spot.kind !== 'unknown' && spot.kind !== 'other' ? ` Kind of place: ${spot.kind}.` : ''}`,
    gather: async () => { const { traces } = await everything(now); return cardsFrom(h.ask ? saysIt(traces, h.ask) : [], nearHim(traces, here, today)); },
  };
}

async function homeMoment(h: Habit, hours: number, fired: readonly Fired[], now: Date, asked: boolean): Promise<Found | null> {
  const today = localDay(now);
  if (!asked && !owed(fired, h, today, now)) return null;
  const out = backHome(await homeSince(new Date(+now - (hours + 30) * 3_600_000)), hours, now) ?? (asked ? { left: new Date(+now - hours * 3_600_000), back: now } : null);
  return out && {
    key: today, ref: 'place:home', about: `Out since ${clock(out.left)}`, href: null, anyway: !!h.ask,
    card: `John got home at ${clock(out.back)}. He had been out since ${localDay(out.left) === today ? '' : 'the day before or earlier, at least from '}${clock(out.left)}.`,
    gather: async () => { const { traces } = await everything(now); return cardsFrom(h.ask ? saysIt(traces, h.ask) : [], cameWhileOut(traces, localDay(out.left), today)); },
  };
}

async function diaryMoment(h: Habit, minutes: number, match: string, fired: readonly Fired[], now: Date, asked: boolean): Promise<Found | null> {
  const soon = (await familyCalendar()).map(calendarTrace).filter((t): t is Trace & { hours: { from: string; to: string } } => {
    if (!t?.hours || (match && !t.title.toLowerCase().includes(match.toLowerCase()))) return false;
    const inMs = Date.parse(t.hours.from) - +now;
    return inMs > 0 && (asked || inMs <= minutes * MINUTE);
  }).sort((a, b) => a.hours.from.localeCompare(b.hours.from));
  const next = asked ? soon[0] : soon.find((t) => owed(fired, h, t.ref, now));
  return next ? {
    key: next.ref, ref: next.ref, about: next.title, href: null, anyway: !!h.ask, card: `Starting soon. ${next.text}`,
    gather: async () => { const { traces, graph } = await everything(now); return cardsFrom(goesWith(traces, linksIn(traces, localDay(now), graph), next.ref), h.ask ? saysIt(traces, h.ask) : []).filter((t) => t.ref !== next.ref); },
  } : null;
}

/** Has this one's moment come? `asked`: he pressed for it, so whatever is nearest to its moment will do. */
export async function momentOf(h: Habit, fired: readonly Fired[], now: Date, asked = false): Promise<Found | null> {
  const w = h.when;
  switch (w.kind) {
    case 'settled': return settledMoment(h, w, fired, now, asked);
    case 'home': return homeMoment(h, w.hours, fired, now, asked);
    case 'diary': return diaryMoment(h, w.minutes, w.match, fired, now, asked);
    // On the way somewhere is `daydream-here`'s own.
    case 'heading': return null;
    case 'clock': {
      const today = localDay(now);
      if (!asked && (!clockDue(w, now) || !owed(fired, h, today, now))) return null;
      return {
        key: today, ref: `calendar:habit:${h.id}`, about: h.name, href: null, anyway: true,
        card: `It is ${now.toLocaleString('en-GB', { timeZone: 'Europe/London', weekday: 'long', day: 'numeric', month: 'long', hour: '2-digit', minute: '2-digit' })}: the time John has set aside for "${h.name}".`,
        gather: async () => { const { traces } = await everything(now); return cardsFrom(isStock(h.id) ? [] : saysIt(traces, h.ask), comingUp(traces, today)); },
      };
    }
  }
}
