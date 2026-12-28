// A new trip from an opening message, for the site and for jkai: a draft trip
// is made, the message is the planner's first turn, and research starts once
// the planner has said where it is.

import { converse } from './converse.server';
import { draftTrip } from './intake';
import type { ConverseResult } from './model';
import { ensurePack } from './pack.server';
import { localDateIn } from './routing';
import { createTrip, getTripById, type TripRecord } from './store.server';

export async function beginTrip(owner: string, text: string, surface: 'site' | 'jkai'): Promise<{ trip: TripRecord; turn: ConverseResult | null; error?: string }> {
  const trip = await createTrip(owner, draftTrip(localDateIn('Europe/London', new Date())));
  let turn: ConverseResult;
  try {
    turn = await converse(trip, { text, surface, caller: { isOwner: true, canEdit: true, name: null, email: owner } });
  } catch (err) {
    // The site shows its own error page. jkai must know there is a trip, or it makes a second.
    if (surface === 'site') throw err;
    return { trip, turn: null, error: err instanceof Error ? err.message : String(err) };
  }
  void getTripById(trip.id).then((t) => t && ensurePack(t, { reason: 'created' })).catch(() => {});
  return { trip: (await getTripById(trip.id)) ?? trip, turn };
}
