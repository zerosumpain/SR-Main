import { json } from '@sveltejs/kit';
import { countVisit, mostUsed } from '$lib/server/nav-usage';
import { isOwnerRequest } from '$lib/server/owner';
import { ownerPlaces } from '$lib/server/owner-places';
import { owningHref } from '$lib/nav/usage';
import { OWNER_ONLY_CARDS } from '$lib/projects/owner-cards.server';
import type { RequestHandler } from './$types';

// The owner's most used places, for the nav map and the signed-in home page,
// and every place there is, so the map's box finds admin pages and projects.
// Owner only twice over: the hook gates every /api route, and this checks again.
const places = ownerPlaces(OWNER_ONLY_CARDS);
const known = [...places.keys()];
const headers = { 'cache-control': 'private, no-store' };

export const GET: RequestHandler = async (event) => {
  if (!(await isOwnerRequest(event))) return json({ top: [], places: [] }, { status: 403, headers });
  const top = (await mostUsed(known, 8)).map((k) => places.get(k)!);
  return json({ top, places: [...places.values()] }, { headers });
};

export const POST: RequestHandler = async (event) => {
  if (!(await isOwnerRequest(event))) return json({ ok: false }, { status: 403, headers });
  const body = (await event.request.json().catch(() => null)) as { href?: unknown } | null;
  const key = typeof body?.href === 'string' ? owningHref(body.href, known) : null;
  if (key) await countVisit(key);
  return json({ ok: key !== null }, { headers });
};
