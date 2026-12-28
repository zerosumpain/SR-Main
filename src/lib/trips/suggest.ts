// src/lib/trips/suggest.ts
//
// What to do with the open parts of a trip, decided here and nowhere else.
//
// Why (28 Dec 2026): the planner's ideas were "whatever is nearest". A swap or
// a fill was ranked by metres alone, so three columns in a row was a fine
// morning, a church was offered for after dinner, and what the owner's notes
// say never counted. And a five-day plan came back with every afternoon empty,
// because a whole-trip shape held 8–14 places however long the trip was and
// the solver, told nothing about when, put them all before lunch.
//
//  - `placeCost` weighs one place for one slot, in METRES: how far it is, plus
//    or minus what makes it a better or worse idea there (what they like, the
//    children, the weather, the time of day, how much of the gap it uses, what
//    the day already has). Metres, because everything that ranks places here
//    already speaks them, and "worth 800 m further" is a thing you can argue
//    with. The good reasons come back as words, for the card.
//  - `suggestTrip` offers the best three for every open part of every day, no
//    model and no search, so the page has ideas on it before anyone asks.
//  - `fillOps` takes the best for one day, or all of them, as ops.
//  - `roundOut` gives a shape a morning AND an afternoon on every full day.
//
// PURE. Reasons may quote what the notes say, so they are for the owner's own
// site only: they never go on the phone's wire (contract rule 8).

import { windowsOn } from '$lib/trips/solver';
import type { PackCalendarItem, PackKind, PackPlace } from './decisions';
import type { Gap } from './ideas';
import type { Booking, DayStage, LatLng, LocalDate, MealOption, Pace, PartOfDay, PlaceImage, PlannedDay, SolvedPlan, TravellerProfile, TravelMode, TripOp, Wish } from './model';
import { metresBetween } from './nearby-ideas';
import { waysThere, type WayThere } from './pack-routes';
import { stagedStops } from './stages';
import type { Candidate, Slot } from './proposals';

// ── What they like ─────────────────────────────────────────────────────────

export interface Taste {
  /** Children going (under 13), by name where there is one. */
  children: string[];
  vegetarian: boolean;
  lateStart: boolean;
  longLunch: boolean;
  /** Would rather not walk far. */
  shortWalks: boolean;
  /** Words from what they said and what their notes say they like, for matching a place's kind and tags. */
  likes: Set<string>;
}

export const NO_TASTE: Taste = { children: [], vegetarian: false, lateStart: false, longLunch: false, shortWalks: false, likes: new Set() };

/** A word a place carries → how people say they like it. */
const LIKE_WORDS: Record<string, RegExp> = {
  museum: /\bmuseums?\b/i,
  art: /\b(art|galler(y|ies)|paintings?|sculptures?)\b/i,
  church: /\b(church(es)?|cathedrals?)\b/i,
  park: /\b(parks?|gardens?|green spaces?)\b/i,
  viewpoint: /\b(views?|viewpoints?|sunsets?)\b/i,
  market: /\bmarkets?\b/i,
  gelato: /\b(gelato|ice cream)\b/i,
  cafe: /\b(coffee|caf[eé]s?)\b/i,
  walk: /\b(walks|strolls?|wander(ing)?)\b/i,
  history: /\b(history|historical|ancient)\b/i,
  roman: /\broman\b/i,
  architecture: /\b(architecture|buildings)\b/i,
  shop: /\b(shops?|shopping)\b/i,
};
/** "Not museums", "hates churches": a dislike must not read as a like. */
const DISLIKE = /\b(hates?|dislikes?|avoid(s|ing)?|not keen|no more|bored (by|of)|not?)\b/i;

export function tasteFrom(profile: Pick<TravellerProfile, 'travellers' | 'preferences' | 'constraints'> | null, said: string | null = null): Taste {
  const lines = [...(profile?.preferences ?? []).map((p) => p.text), ...(profile?.constraints ?? []).map((c) => c.text), ...(said ?? '').split(/[.;,\n]+/)].map((l) => l.trim()).filter(Boolean);
  const any = (re: RegExp) => lines.some((l) => re.test(l));
  const likes = new Set<string>();
  for (const l of lines) {
    if (DISLIKE.test(l)) continue;
    for (const [word, re] of Object.entries(LIKE_WORDS)) if (re.test(l)) likes.add(word);
  }
  return {
    children: (profile?.travellers ?? []).filter((t) => t.age != null && t.age < 13).map((t) => t.name || 'the children'),
    vegetarian: any(/\b(vegetarian|vegan|veggie)\b/i),
    lateStart: any(/\b(hates?|dislikes?|no|not|avoids?)\b[^.]*\bearly\b|\blate (starts?|mornings?)\b|\blie[- ]ins?\b/i),
    longLunch: any(/\blong(er)? lunch(es)?\b/i),
    shortWalks: any(/\b(short walks?|not? (much|far|long) walk|bad (knee|hip|back)|can('|no)t walk far|pushchair|buggy)\b/i),
    likes,
  };
}

// ── Weighing a place for a slot ────────────────────────────────────────────

export interface SlotContext {
  taste: Taste;
  /** What the day already holds, by kind (not counting this slot). */
  dayKinds: PackKind[];
  /** The forecast says rain that day. */
  wet: boolean;
  /** Days from today to the slot, when known: a place that wants booking sooner than that is a poor idea. */
  daysAway: number | null;
  /** How they get about: a bike ride is no idea without a bike. */
  modes?: readonly TravelMode[];
  /** Sunset, local minutes, when the research knows it. */
  sunsetMin?: number | null;
}

export interface Weighed {
  /** Lower is better, in metres. */
  cost: number;
  /** Why it is a good idea here, best first, in plain words. */
  reasons: string[];
}

const OUTDOOR: readonly PackKind[] = ['walk', 'park', 'viewpoint', 'market'];
const EATING: readonly PackKind[] = ['food', 'cafe', 'gelato'];
const outdoors = (p: PackPlace) => (p.indoor !== null ? !p.indoor : OUTDOOR.includes(p.kind));
const LIKE_SAID: Record<string, string> = { museum: 'museums', art: 'art', church: 'churches', park: 'gardens', viewpoint: 'a view', market: 'markets', gelato: 'gelato', cafe: 'good coffee', walk: 'a wander', history: 'history', roman: 'Roman history', architecture: 'architecture', shop: 'shops' };

/** Further than anyone crosses a city on foot. */
const DRIVE_M = 6_000;

/** What makes a place a better or worse idea for a slot than its distance says. */
export function placeCost(p: PackPlace, slot: Pick<Slot, 'date' | 'stage' | 'gap'>, distanceM: number, ctx: SlotContext): Weighed {
  // Out in the country everything is a drive: a few miles more matters less than rain or a closed door.
  const far = (m: number) => (m <= DRIVE_M ? m : DRIVE_M + (m - DRIVE_M) * 0.15);
  let cost = Number.isFinite(distanceM) ? far(distanceM) : 3000;
  const why: Array<{ worth: number; text: string }> = [];
  const good = (worth: number, text: string | null = null) => {
    cost -= worth;
    if (text) why.push({ worth, text });
  };
  const bad = (worth: number) => void (cost += worth);
  const { taste } = ctx;
  if (taste.shortWalks) cost += Math.max(0, Math.min(distanceM, DRIVE_M) - 500) || 0;

  // What they like: one match says so; more only add weight.
  // A trattoria tagged "roman" is its cooking, not history.
  const liked = [p.kind, ...(EATING.includes(p.kind) ? [] : p.tags)].map((t) => t.toLowerCase()).filter((t) => taste.likes.has(t));
  if (liked.length) good(700 + 150 * Math.min(2, liked.length - 1), `You like ${LIKE_SAID[liked[liked.length - 1]] ?? liked[0]}`);
  if (taste.children.length && !EATING.includes(p.kind)) {
    if (p.kidFriendly === true) good(500, `Good for ${taste.children[0]}`);
    else if (p.kidFriendly === false) bad(1500);
  }
  if (taste.vegetarian && p.kind === 'food' && p.tags.some((t) => /vege|vegan/i.test(t))) good(1200, 'Vegetarian choices');

  // The time of day.
  if (slot.stage === 'evening' && !slot.gap.meal) {
    if (p.kind === 'church' || p.kind === 'museum' || p.kind === 'shop') bad(2500);
    if (p.tags.includes('evening') || p.kind === 'viewpoint') good(600, 'Good in the evening');
  }
  if (slot.stage === 'afternoon' && p.kind === 'viewpoint') good(300, 'Good light late in the day');
  if (slot.stage === 'afternoon' && p.kind === 'gelato') good(200, 'An afternoon stop');

  // A walk or a ride: the thing to do in the country, with a bike and by daylight.
  if (p.tags.includes('route')) {
    if (p.tags.includes('cycling') && !ctx.modes?.includes('cycle')) bad(6000);
    else good(distanceM <= WALKABLE_M ? 1500 : 900, distanceM <= WALKABLE_M ? (p.tags.includes('cycling') ? 'A ride from near the door' : 'A walk from near the door') : null);
    if (ctx.sunsetMin && slot.gap.before.min + (p.durationMin ?? 60) > ctx.sunsetMin) bad(5000);
  }

  // The weather.
  if (ctx.wet) {
    if (outdoors(p)) bad(1500);
    else if (p.indoor === true) good(600, 'Indoors, and rain is likely');
  }

  // Opening hours the research actually found.
  const windows = p.facts ? windowsOn(p.facts, slot.date) : null;
  if (windows?.length) {
    const [from, to] = [slot.gap.before.min, slot.gap.after.min];
    if (windows.some((w) => Math.min(w.closeMin, to) - Math.max(w.openMin, from) >= Math.min(45, p.durationMin ?? 45))) good(250);
    else bad(4000);
  }

  // A coffee is a pause, not something to do with a free half day, unless coffee is what they like.
  if (p.kind === 'cafe' && !slot.gap.meal && !taste.likes.has('cafe')) bad(1800);

  // How much of the gap it uses. A ten-minute column does not fill an afternoon.
  if (!EATING.includes(p.kind)) {
    const free = slot.gap.freeMin;
    const mins = p.durationMin ?? 45;
    if (mins > free) bad(3000);
    else if (free >= 120 && mins < 30) bad(2200);
    else if (free >= 150 && mins >= 60) good(300);
  }

  // Not another of the same: the day should have some shape to it.
  const same = ctx.dayKinds.filter((k) => k === p.kind).length;
  if (same && !EATING.includes(p.kind)) bad(700 * same);
  else if (ctx.dayKinds.length >= 2 && !same && !EATING.includes(p.kind)) good(200, 'A change from the rest of the day');

  // Well known, and well recorded.
  if (p.image) good(200);
  if (!p.lessVisited && p.wikidata) good(250);
  if (p.lessVisited) good(100, 'Off the usual list');
  if (p.costText && /\bfree\b/i.test(p.costText)) good(100, 'Free');
  const ahead = p.bookAheadDays ?? 0;
  if (ctx.daysAway !== null && ahead > ctx.daysAway) bad(2000);

  return { cost, reasons: why.sort((a, b) => b.worth - a.worth).map((w) => w.text) };
}

// ── One place, two names ───────────────────────────────────────────────────

/** Words that say what a place is, not which one. */
const PLAIN = new Set(['basilica', 'church', 'chiesa', 'igreja', 'santa', 'santo', 'saint', 'museum', 'museo', 'museu', 'palace', 'palazzo', 'palacio', 'piazza', 'praca', 'forum', 'column', 'temple', 'tower', 'torre', 'market', 'mercado', 'mercato', 'garden', 'gardens', 'jardim', 'giardini', 'gallery', 'galleria', 'castle', 'fountain', 'roman', 'national', 'ristorante', 'restaurante', 'trattoria', 'osteria']);
const nameWords = (n: string) => new Set(n.normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase().replace(/['’]s\b/g, '').split(/[^a-z]+/).filter((w) => w.length >= 5 && !PLAIN.has(w)));
export interface Named {
  name: string;
  location: LatLng | null;
  /** Somewhere to eat: the café in a museum's courtyard is not the museum. */
  eats: boolean;
}
/** "Trajan's Forum" and "Forum of Trajan", or two records of one castle on the same spot. */
export function samePlace(a: Named, b: Named): boolean {
  if (a.name.trim().toLowerCase() === b.name.trim().toLowerCase()) return true;
  if (!a.location || !b.location) return false;
  const m = metresBetween(a.location, b.location);
  if (m > 200 || a.eats !== b.eats) return false;
  const words = nameWords(b.name);
  return m < 25 || [...nameWords(a.name)].some((w) => words.has(w));
}
export const namedOf = (p: PackPlace): Named => ({ name: p.name, location: p.place.location, eats: EATING.includes(p.kind) });

// ── The day around a slot ──────────────────────────────────────────────────

const packOfWish = (w: Wish, pack: PackPlace[]) =>
  pack.find((p) => p.wishId === w.id) ?? (w.place?.osmId ? pack.find((p) => p.place.osmId === w.place!.osmId) : undefined) ?? pack.find((p) => p.name.trim().toLowerCase() === w.title.trim().toLowerCase());

/** The kinds of place a day already has, leaving out one wish (the one being swapped). */
export function dayKinds(day: PlannedDay | undefined, wishes: Wish[], pack: PackPlace[], without: string | null = null): PackKind[] {
  return (day?.stops ?? [])
    .filter((s) => s.kind === 'wish' && s.wishId && s.wishId !== without)
    .map((s) => wishes.find((w) => w.id === s.wishId))
    .map((w) => (w ? packOfWish(w, pack)?.kind : undefined))
    .filter((k): k is PackKind => !!k);
}

export const wetOn = (calendar: PackCalendarItem[], date: LocalDate): boolean => calendar.some((c) => c.date === date && c.kind === 'weather' && /\b(rain|showers?|storms?|wet|snow)\b/i.test(c.text) && !/\bno rain|\bdry\b/i.test(c.text));

export const daysBetween = (from: LocalDate, to: LocalDate): number => Math.round((Date.parse(`${to}T00:00:00Z`) - Date.parse(`${from}T00:00:00Z`)) / 86_400_000);

export interface TripContext {
  plan: SolvedPlan;
  wishes: Wish[];
  bookings: Booking[];
  places: PackPlace[];
  calendar: PackCalendarItem[];
  taste: Taste;
  /** Today where the trip is, or null when it does not matter. */
  today: LocalDate | null;
  /** Where they stay (or the centre), for a slot with no located neighbour. */
  anchor: LatLng | null;
  modes?: readonly TravelMode[];
}

/** "Light from about 08:23 to 15:44" → 944. */
export function sunsetOf(calendar: PackCalendarItem[]): number | null {
  const m = /\bto (\d{1,2}):(\d{2})/.exec(calendar.find((c) => c.kind === 'sun')?.text ?? '');
  return m ? Number(m[1]) * 60 + Number(m[2]) : null;
}

export function slotContext(t: Pick<TripContext, 'plan' | 'wishes' | 'places' | 'calendar' | 'taste' | 'today' | 'modes'>, slot: Pick<Slot, 'date' | 'replaces'>): SlotContext {
  return {
    taste: t.taste,
    dayKinds: dayKinds(t.plan.days.find((d) => d.date === slot.date), t.wishes, t.places, slot.replaces?.wishId ?? null),
    wet: wetOn(t.calendar, slot.date),
    daysAway: t.today ? daysBetween(t.today, slot.date) : null,
    modes: t.modes,
    sunsetMin: sunsetOf(t.calendar),
  };
}

// ── Which parts of a day are open ──────────────────────────────────────────

/** A part is worth offering something for with at least this long free. */
export const OPEN_MIN = 60;
/** …and with something already in it, only when this much is still free. */
export const ROOMY_MIN = 150;

export interface OpenPart {
  date: LocalDate;
  stage: DayStage;
  freeMin: number;
  /** Lunch or dinner with nowhere chosen. */
  meal: boolean;
}

type SlotOf = (plan: SolvedPlan, date: LocalDate, stage: DayStage) => Gap | null;

/** The parts of a day with room in them, in the day's order. */
export function openParts(plan: SolvedPlan, day: PlannedDay, gapOf: SlotOf): OpenPart[] {
  const stops = stagedStops(day);
  const out: OpenPart[] = [];
  for (const stage of ['morning', 'lunch', 'afternoon', 'evening'] as const) {
    const here = stops.filter((s) => s.stage === stage);
    if (stage === 'lunch' || stage === 'evening') {
      // A meal nobody has chosen a place for. No meal stop at all is a day spent travelling.
      const meal = here.find((s) => s.kind === 'meal' && s.id.endsWith(stage === 'lunch' ? ':lunch' : ':dinner'));
      if (meal) out.push({ date: day.date, stage, freeMin: meal.departMin - meal.arriveMin, meal: true });
      continue;
    }
    const gap = gapOf(plan, day.date, stage);
    if (!gap) continue;
    // Out for the whole of it already, or only the crumbs left.
    const busy = here.some((s) => s.kind === 'wish');
    if (gap.freeMin >= (busy ? ROOMY_MIN : OPEN_MIN)) out.push({ date: day.date, stage, freeMin: gap.freeMin, meal: false });
  }
  return out;
}

// ── Ideas for every open part ──────────────────────────────────────────────

export interface Suggestion {
  placeId: string;
  name: string;
  kind: PackKind;
  why: string | null;
  image: PlaceImage | null;
  minutes: number | null;
  costText: string | null;
  /** The best two reasons it suits this slot. */
  reasons: string[];
  /** Roughly how long the walk is from what is before or after it; null when nobody would walk it. */
  walkMin: number | null;
  /** How far it is, when it is too far to walk. */
  awayKm?: number;
  /** Roughly how long by each way worth taking, when it is more than a stroll. */
  ways?: WayThere[];
  needsBooking: boolean;
}

export interface OpenIdeas extends OpenPart {
  ideas: Suggestion[];
}

/** Metres on foot in a minute, along streets rather than over roofs. */
const WALK_M_PER_MIN = 62;
/** Past this it is a drive, and an hour's walk is no way to describe it. */
export const WALKABLE_M = 3_500;

export interface Ranker {
  gapOf: SlotOf;
  slotOf: (plan: SolvedPlan, date: LocalDate, stage: DayStage) => Slot | null;
  /** `also`: kinds picked for the day so far but not yet in the plan. */
  rank: (places: PackPlace[], slot: Slot, limit: number, exclude: Set<string>, also?: PackKind[]) => Candidate[];
}

/**
 * The best three for each open part from `today` on. A place to see is offered
 * once, so the page never says the same thing twice; the emptiest day has first
 * call, or the last day would be left with nothing to offer.
 */
export function suggestTrip(t: TripContext, r: Ranker, limit = 3): OpenIdeas[] {
  const used = new Set<string>();
  const out: OpenIdeas[] = [];
  const planned = (d: PlannedDay) => d.stops.filter((s) => s.kind === 'wish').length;
  for (const day of [...t.plan.days].sort((a, b) => planned(a) - planned(b) || a.date.localeCompare(b.date))) {
    if (t.today && day.date < t.today) continue;
    for (const part of openParts(t.plan, day, r.gapOf)) {
      const slot = r.slotOf(t.plan, part.date, part.stage);
      if (!slot) continue;
      const ctx = slotContext(t, slot);
      let fresh = r.rank(t.places, slot, limit, used);
      // There are only so many places to eat: a good one may be offered again on another day, never twice in one.
      if (part.meal && fresh.length < limit) {
        const today = new Set([...fresh.map((c) => c.place.id), ...out.filter((o) => o.date === part.date).flatMap((o) => o.ideas.map((i) => i.placeId))]);
        fresh = [...fresh, ...r.rank(t.places, slot, limit - fresh.length, today)];
      }
      for (const c of fresh) used.add(c.place.id);
      const ideas = fresh.map((c): Suggestion => ({
        placeId: c.place.id,
        name: c.place.name,
        kind: c.place.kind,
        why: c.place.why,
        image: c.place.image,
        minutes: c.place.durationMin,
        costText: c.place.costText,
        reasons: placeCost(c.place, slot, c.distanceM, ctx).reasons.slice(0, 2),
        walkMin: c.distanceM <= WALKABLE_M ? Math.max(1, Math.round(c.distanceM / WALK_M_PER_MIN)) : null,
        ...(waysThere(c.distanceM, t.modes ?? []).some((w) => w.mode !== 'walk') ? { ways: waysThere(c.distanceM, t.modes ?? []) } : {}),
        ...(Number.isFinite(c.distanceM) && c.distanceM > WALKABLE_M ? { awayKm: Math.round(c.distanceM / 1000) } : {}),
        needsBooking: c.place.bookingRequired === true,
      }));
      out.push({ ...part, ideas });
    }
  }
  // Back in the trip's own order (a day's parts are already in theirs).
  return out.sort((a, b) => a.date.localeCompare(b.date));
}

// ── Filling a day ──────────────────────────────────────────────────────────

/** How much of an open part to use: a relaxed trip keeps its gaps. */
export const FILL_SHARE: Record<Pace, number> = { relaxed: 0.45, normal: 0.65, packed: 0.85 };
const MOST_IN_A_PART: Record<Pace, number> = { relaxed: 1, normal: 2, packed: 3 };
const BETWEEN_MIN = 20;

/**
 * The best places for the open parts of the days named, as picks in order:
 * each next one is chosen from where the last leaves you.
 */
export function fillPicks(t: TripContext, r: Ranker, pace: Pace, dates: LocalDate[], opts: { meals?: boolean } = {}): Array<{ place: PackPlace; slot: Slot }> {
  const used = new Set<string>();
  const picks: Array<{ place: PackPlace; slot: Slot }> = [];
  for (const day of t.plan.days) {
    if (!dates.includes(day.date) || (t.today && day.date < t.today)) continue;
    const kinds: PackKind[] = [];
    for (const part of openParts(t.plan, day, r.gapOf)) {
      if (part.meal && opts.meals === false) continue;
      let slot = r.slotOf(t.plan, part.date, part.stage);
      if (!slot) continue;
      let left = part.freeMin * FILL_SHARE[pace];
      for (let n = 0; n < (part.meal ? 1 : MOST_IN_A_PART[pace]); n++) {
        const next: Candidate | undefined = r.rank(t.places, slot, 8, used, kinds).find((c) => part.meal || (c.place.durationMin ?? 45) <= Math.max(left, n === 0 ? 45 : 0));
        if (!next) break;
        used.add(next.place.id);
        kinds.push(next.place.kind);
        picks.push({ place: next.place, slot });
        left -= (next.place.durationMin ?? 45) + BETWEEN_MIN;
        if (left < 30) break;
        const from: Gap['before'] = { stopId: slot.gap.before.stopId, title: next.place.name, location: next.place.place.location, min: slot.gap.before.min + (next.place.durationMin ?? 45) + BETWEEN_MIN };
        slot = { ...slot, gap: { ...slot.gap, before: from, freeMin: Math.max(0, slot.gap.after.min - from.min) } };
      }
    }
  }
  return picks;
}

// ── A whole-trip shape with no empty afternoons ────────────────────────────

/** Minutes of places (visits, not walks) a half day holds, by pace. */
export const HALF_DAY: Record<Pace, { morning: number; afternoon: number }> = {
  relaxed: { morning: 90, afternoon: 100 },
  normal: { morning: 120, afternoon: 150 },
  packed: { morning: 165, afternoon: 210 },
};

/** Which halves of a date are theirs to fill: a landing at noon leaves no morning. */
export type Halves = { morning: boolean; afternoon: boolean };

export interface Placed {
  id: string;
  date: LocalDate;
  part: PartOfDay;
}

/**
 * A shape's places, laid over the days as mornings and afternoons, with the
 * thin halves topped up from the research with what is near and suits them.
 * What the shape chose always stays; it is only given its time of day.
 */
export function roundOut(
  chosen: Array<{ id: string; date: LocalDate | null }>,
  places: PackPlace[],
  dates: LocalDate[],
  opts: { pace: Pace; taste: Taste; calendar: PackCalendarItem[]; halves?: Map<LocalDate, Halves>; anchor?: LatLng | null; quiet?: boolean },
): Placed[] {
  const byId = new Map(places.map((p) => [p.id, p]));
  const room = HALF_DAY[opts.pace];
  const open = (d: LocalDate): Halves => opts.halves?.get(d) ?? { morning: true, afternoon: true };
  const mins = (p: PackPlace) => p.durationMin ?? 45;
  const onDate = new Map<LocalDate, PackPlace[]>(dates.map((d) => [d, []]));
  const shut = (p: PackPlace, d: LocalDate) => {
    const w = p.facts ? windowsOn(p.facts, d) : null;
    return w !== null && w.length === 0;
  };
  // Those the shape gave a day; then the rest, each to the day it is nearest that still has room.
  const loose: PackPlace[] = [];
  const seen: PackPlace[] = [];
  for (const c of chosen) {
    const p = byId.get(c.id);
    if (!p || seen.some((q) => samePlace(namedOf(q), namedOf(p)))) continue;
    seen.push(p);
    if (c.date && onDate.has(c.date)) onDate.get(c.date)!.push(p);
    else loose.push(p);
  }
  const holds = (d: LocalDate) => (open(d).morning ? room.morning : 0) + (open(d).afternoon ? room.afternoon : 0);
  const used = (d: LocalDate) => onDate.get(d)!.reduce((s, p) => s + mins(p), 0);
  const nearTo = (p: PackPlace, d: LocalDate) => {
    const there = onDate.get(d)!;
    return there.length ? Math.min(...there.map((x) => metresBetween(x.place.location, p.place.location))) : 600;
  };
  for (const p of loose) {
    const days = dates.filter((d) => holds(d) > 0 && !shut(p, d));
    const best = (days.length ? days : dates).map((d) => ({ d, cost: nearTo(p, d) + Math.max(0, used(d) + mins(p) - holds(d)) * 60 })).sort((a, b) => a.cost - b.cost || a.d.localeCompare(b.d))[0];
    if (best) onDate.get(best.d)!.push(p);
  }

  // A small city runs out of places: a day left with nothing borrows from the fullest,
  // the places furthest from the rest of that day, which keeps at least three.
  const middle = opts.anchor ?? seen[0]?.place.location ?? null;
  const spare = places.filter((p) => p.status === 'candidate' && !EATING.includes(p.kind) && (!middle || metresBetween(middle, p.place.location) <= 1600) && !seen.some((q) => samePlace(namedOf(q), namedOf(p)))).length;
  const bare = dates.filter((d) => holds(d) > 0 && !onDate.get(d)!.length).length;
  if (spare < bare * 4) {
    for (const d of dates) {
      if (!holds(d) || onDate.get(d)!.length) continue;
      for (let n = 0; n < 3; n++) {
        const from = dates.filter((x) => onDate.get(x)!.length > 3).sort((a, b) => onDate.get(b)!.length - onDate.get(a)!.length || used(b) - used(a))[0];
        if (!from) break;
        const list = onDate.get(from)!;
        const apart = (p: PackPlace) => list.reduce((s, q) => s + metresBetween(p.place.location, q.place.location), 0) - nearTo(p, d) * list.length;
        const move = list.filter((p) => !shut(p, d)).sort((a, b) => apart(b) - apart(a))[0];
        if (!move) break;
        onDate.set(from, list.filter((p) => p !== move));
        onDate.get(d)!.push(move);
      }
    }
  }

  const got = [...onDate.values()].flat();
  const taken = new Set(got.map((p) => p.id));
  const out: Placed[] = [];
  // The emptiest day has first call on what is left, or the last day would always go without.
  const emptiest = [...dates].sort((a, b) => used(a) - used(b) || a.localeCompare(b));
  for (const d of emptiest) {
    const list = onDate.get(d)!;
    const half = open(d);
    const parts: Array<{ part: 'morning' | 'afternoon'; ps: PackPlace[]; room: number }> = [];
    if (half.morning) parts.push({ part: 'morning', ps: [], room: room.morning });
    if (half.afternoon) parts.push({ part: 'afternoon', ps: [], room: room.afternoon });
    if (!parts.length) {
      for (const p of list) out.push({ id: p.id, date: d, part: 'any' });
      continue;
    }
    // In the shape's own order, the morning first until it is full.
    for (const p of list) {
      const spent = (x: (typeof parts)[number]) => x.ps.reduce((s, q) => s + mins(q), 0);
      const into = parts.find((x) => spent(x) + mins(p) <= x.room || !x.ps.length) ?? parts[parts.length - 1];
      into.ps.push(p);
    }
    // Top up the thin halves.
    for (const x of parts) {
      for (let guard = 0; guard < 3; guard++) {
        const spent = x.ps.reduce((s, q) => s + mins(q), 0);
        const left = x.room - spent;
        if (left < 30) break;
        const last: PackPlace | undefined = x.ps.at(-1) ?? parts.flatMap((y) => y.ps).at(-1);
        const from: LatLng | null = last?.place.location ?? opts.anchor ?? null;
        const kinds = parts.flatMap((y) => y.ps.map((q) => q.kind));
        const at = x.part === 'morning' ? { min: 9 * 60 + 30, end: 12 * 60 } : { min: 14 * 60, end: 18 * 60 };
        const slot = {
          date: d,
          stage: x.part as DayStage,
          gap: { date: d, stage: x.part as DayStage, before: { stopId: '', title: '', location: from, min: at.min }, after: { stopId: '', title: '', location: null, min: at.end }, freeMin: left, meal: null, replacesStopId: null },
        };
        const next: { p: PackPlace; far: number; cost: number } | undefined = places
          .filter((p) => p.status === 'candidate' && !taken.has(p.id) && !EATING.includes(p.kind) && !got.some((g) => samePlace(namedOf(g), namedOf(p))) && !shut(p, d) && mins(p) <= left)
          .map((p) => {
            const far = from ? metresBetween(from, p.place.location) : 0;
            return { p, far, cost: placeCost(p, slot, far, { taste: opts.taste, dayKinds: kinds, wet: wetOn(opts.calendar, d), daysAway: null }).cost + (opts.quiet && !p.lessVisited ? 900 : 0) };
          })
          // Twenty-five minutes' walk is not "near what you are doing".
          .filter((c) => c.far <= 1600)
          .sort((a, b) => a.cost - b.cost || a.p.name.localeCompare(b.p.name))[0];
        if (!next) break;
        taken.add(next.p.id);
        got.push(next.p);
        x.ps.push(next.p);
      }
    }
    for (const x of parts) for (const p of x.ps) out.push({ id: p.id, date: d, part: x.part });
  }
  return out.sort((a, b) => a.date.localeCompare(b.date));
}

// ── What the notes say that the plan does not do ───────────────────────────

export interface Mismatch {
  key: 'late-start' | 'long-lunch';
  text: string;
  /** What puts it right. */
  pace: Pace;
  action: string;
}

/** "You don't like early starts", and four days begin at nine: say so, with the one press that fixes it. */
export function mismatches(plan: SolvedPlan, taste: Taste, pace: Pace): Mismatch[] {
  if (pace === 'relaxed') return [];
  const out: Mismatch[] = [];
  const early = plan.days.filter((d) => {
    const first = d.stops.find((s) => s.kind === 'wish');
    return first && !first.locked && first.arriveMin < 9 * 60 + 45;
  }).length;
  if (taste.lateStart && early) out.push({ key: 'late-start', text: `You don’t like early starts, and ${early === 1 ? 'one day begins' : `${early} days begin`} before 09:45.`, pace: 'relaxed', action: 'Start later' });
  else if (taste.longLunch && plan.days.some((d) => d.stops.some((s) => s.kind === 'meal' && s.id.endsWith(':lunch') && s.departMin - s.arriveMin < 75))) out.push({ key: 'long-lunch', text: 'You like a long lunch, and these are an hour.', pace: 'relaxed', action: 'Make lunch longer' });
  return out;
}

/** The ops a list of picks replays. */
export const picksToOps = (picks: Array<{ place: PackPlace; slot: Slot }>, wishOf: (p: PackPlace, slot: Slot) => Extract<TripOp, { op: 'addWish' }>['wish']): TripOp[] => picks.map(({ place, slot }) => ({ op: 'addWish' as const, wish: wishOf(place, slot) }));

// ── Real places to eat, found on the map ───────────────────────────────────

/** A place that came from the map rather than the research: `osm:node/123`. Only ever looked up again on the server, never trusted from the page. */
export const MAP_PLACE = 'osm:';
export function mealPlace(o: MealOption): PackPlace {
  return {
    id: `${MAP_PLACE}${o.id}`, name: o.name, kind: o.kind === 'cafe' ? 'cafe' : 'food', tags: o.diet, place: o.place, why: o.why, neighbourhood: null, durationMin: 60, indoor: null, kidFriendly: null, costText: null,
    lessVisited: false, bookingRequired: null, bookAheadDays: null, facts: null, image: null, wikidata: o.wikidata, sources: [], status: 'candidate', rejectReason: null, wishId: null, checkedAt: null,
  };
}
export const mealIdea = (o: MealOption): Suggestion => ({
  placeId: `${MAP_PLACE}${o.id}`,
  name: o.name,
  kind: o.kind === 'cafe' ? 'cafe' : 'food',
  why: o.cuisine,
  image: null,
  minutes: null,
  costText: null,
  reasons: [o.diet.length ? `${o.diet[0].charAt(0).toUpperCase()}${o.diet[0].slice(1)} choices` : null, o.openText].filter((x): x is string => !!x),
  walkMin: o.walkMin,
  needsBooking: false,
});
