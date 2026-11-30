import { json } from '@sveltejs/kit';
import type { RequestHandler } from './$types';
import { withDevice } from '$lib/server/native-handler';
import { sendKeynote, talkNow } from '$lib/server/native-keynote';

/**
 * The SR app's keynote mode (Casebook's talk, through its service lane — see
 * $lib/server/native-keynote). Owner only: a family member's phone gets 403.
 *
 * GET /api/native/keynote[?since=<seq>] — the talk being given: where it is,
 * this slide's notes and practice cues, and whether Back and Next go anywhere.
 * With `since`, waits (up to ~12 s) for the talk to move past it.
 * `{ live: false }` when no talk is running.
 *
 * POST /api/native/keynote {slug, deck, cmd: 'next' | 'back'} — moves it.
 */
export const GET: RequestHandler = withDevice(async ({ url }) => {
  const raw = url.searchParams.get('since');
  const since = raw !== null && /^\d{1,12}$/.test(raw) ? Number(raw) : null;
  return talkNow(since);
});

const SLUG = /^[a-z0-9][a-z0-9-]{0,120}$/i;

export const POST: RequestHandler = withDevice(async ({ request }) => {
  const body = (await request.json().catch(() => null)) as Record<string, unknown> | null;
  const slug = typeof body?.slug === 'string' ? body.slug : '';
  const deck = typeof body?.deck === 'string' ? body.deck : '';
  const cmd = body?.cmd === 'next' ? 'right' : body?.cmd === 'back' ? 'left' : null;
  if (!SLUG.test(slug) || !SLUG.test(deck) || !cmd) {
    return json({ error: 'Send slug, deck and cmd: next or back.' }, { status: 400 });
  }
  return { ok: await sendKeynote(slug, deck, cmd) };
});
