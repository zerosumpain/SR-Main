import { json } from '@sveltejs/kit';
import type { RequestHandler } from './$types';
import { isOwnerRequest } from '$lib/server/owner';
import { errMsg } from '$lib/home/presence/types';

// POST /api/home/checks { id, right } — the owner's word on something jkai
// checked on a home page. OWNER ONLY, checked again here: it changes what the
// pages say and what jkai remembers.

const PRIVATE = { 'Cache-Control': 'private, no-store' };

export const POST: RequestHandler = async (event) => {
  if (!(await isOwnerRequest(event))) return json({ error: 'Forbidden' }, { status: 403, headers: PRIVATE });
  const body = (await event.request.json().catch(() => null)) as { id?: unknown; right?: unknown } | null;
  if (typeof body?.id !== 'string' || typeof body.right !== 'boolean') return json({ error: 'Say which, and whether it is right.' }, { status: 400, headers: PRIVATE });
  try {
    const { ruleOnClaim } = await import('$lib/home-check/rule.server');
    const r = await ruleOnClaim(body.id, body.right);
    return r ? json(r, { headers: PRIVATE }) : json({ error: 'The page no longer says that.' }, { status: 404, headers: PRIVATE });
  } catch (err) {
    console.error('[home-check] ruling failed:', errMsg(err));
    return json({ error: 'That did not save. Try again.' }, { status: 500, headers: PRIVATE });
  }
};
