// What goes together across his email, calendar, documents, trips, chats,
// research and movements (`$lib/daydream/joined`), for the jkai front page and
// Drive's search, on this origin. Owner only, and read-only.
//
//   GET          → { items, left, last }   `items`: as they are on the one list, most worth first
//   GET ?q=      → { hits, missing }       one search over all of it
//
// They are answered on the one list: POST /api/needs { id: 'joined:…', op }.
import { error, json } from '@sveltejs/kit';
import { isOwnerRequest } from '$lib/server/owner';
import { loadJoined, loadJoinedState, searchEverything } from '$lib/daydream/joined/joined.server';
import { mailAsks } from '$lib/today/mail-asks.server';
import { loadNeedsState } from '$lib/today/needs-state.server';
import { joinedItem, notPutOff, splitPutOff } from '$lib/today/waiting';
import type { RequestHandler } from './$types';

const LEFT_SENT = 12;

export const GET: RequestHandler = async (event) => {
  if (!(await isOwnerRequest(event))) throw error(403, 'owner access required');
  const headers = { 'cache-control': 'private, no-store' };
  const q = event.url.searchParams.get('q');
  if (q !== null) return json(await searchEverything(q.slice(0, 200)), { headers });
  const now = new Date();
  const [notes, state, needs, mail] = await Promise.all([
    loadJoined(now), loadJoinedState(), loadNeedsState(),
    mailAsks(now).catch((err) => { console.error('[joined] his email not read:', err instanceof Error ? err.message : err); return []; }),
  ]);
  return json({ items: splitPutOff(notes.map((n) => joinedItem(n, notPutOff(mail, needs.later, now))), needs.later, now).on, left: state.left.slice(0, LEFT_SENT), last: state.last }, { headers });
};
