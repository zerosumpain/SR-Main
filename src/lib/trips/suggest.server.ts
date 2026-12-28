// src/lib/trips/suggest.server.ts
//
// What the trip page opens with: ideas for every open part of every day, real
// places to eat for the meals, a photograph for each place in the plan, and
// where the plan goes against what the notes say. No model and no search is
// asked while the page waits: everything here is read from what the research
// and the background look-ups already stored.
//
// The OWNER'S SITE ONLY. The reasons quote their notes (contract rule 8), so
// none of this may be put on a native route.

import type { PackPlace } from './decisions';
import { listPackPlaces, readPack } from './decisions.store.server';
import type { TripRecord } from './store.server';
import type { Booking, LocalDate, PlaceImage, SolvedPlan, Stay, Wish } from './model';
import { readMealOptions, startMeals } from './meals.server';
import { rankerFor } from './proposals';
import { mealIdea, mismatches, suggestTrip, tasteFrom, type Mismatch, type OpenIdeas } from './suggest';

export interface TripIdeas {
  open: OpenIdeas[];
  mismatches: Mismatch[];
  /** By wish id. */
  photos: Record<string, PlaceImage>;
}
export const NO_IDEAS: TripIdeas = { open: [], mismatches: [], photos: {} };

const same = (a: string, b: string) => a.trim().toLowerCase() === b.trim().toLowerCase();

/** The research's photograph of each planned place. */
export function photosOf(wishes: Wish[], pack: PackPlace[]): Record<string, PlaceImage> {
  const out: Record<string, PlaceImage> = {};
  for (const w of wishes) {
    const p = pack.find((x) => x.image && (x.wishId === w.id || (!!w.place?.osmId && x.place.osmId === w.place.osmId) || same(x.name, w.title)));
    if (p?.image) out[w.id] = p.image;
  }
  return out;
}

export async function tripIdeas(trip: TripRecord, plan: SolvedPlan | null, state: { stays: Stay[]; wishes: Wish[]; bookings: Booking[] }, today: LocalDate): Promise<TripIdeas> {
  if (!plan) return NO_IDEAS;
  const [places, pack, meals] = await Promise.all([listPackPlaces(trip.id), readPack(trip.id), readMealOptions(trip.id, plan)]);
  // Looked up in the background, for the next time the page is opened.
  if (meals.pending) startMeals(trip, plan);
  const taste = tasteFrom(trip.profile, trip.notes);
  const context = { plan, wishes: state.wishes, bookings: state.bookings, places, calendar: pack?.calendar ?? [], taste, today, anchor: state.stays[0]?.location ?? null, modes: trip.modes };
  const known = new Set([...state.wishes.map((w) => w.title), ...places.map((p) => p.name)].map((n) => n.trim().toLowerCase()));
  // The research knows only so many places to eat: the map fills in the rest, once each.
  const open = suggestTrip(context, rankerFor(context)).map((o) => {
    if (!o.meal || o.ideas.length >= 3) return o;
    const more = (meals.options[`meal:${o.date}:${o.stage === 'lunch' ? 'lunch' : 'dinner'}`] ?? []).filter((m) => !known.has(m.name.trim().toLowerCase())).slice(0, 3 - o.ideas.length);
    for (const m of more) known.add(m.name.trim().toLowerCase());
    return { ...o, ideas: [...o.ideas, ...more.map(mealIdea)] };
  });
  return {
    open,
    mismatches: mismatches(plan, taste, trip.pace),
    photos: photosOf(state.wishes, places),
  };
}
