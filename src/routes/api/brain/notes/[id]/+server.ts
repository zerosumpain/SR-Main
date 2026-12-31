/** One thing it noticed, for its own page, and what he presses on it. */

import { error, json } from '@sveltejs/kit';
import { isOwnerRequest } from '$lib/server/owner';
import { requireOwnerAction } from '$lib/server/owner-action';
import { isNoteOp, NOTE_GONE } from '$lib/brain/notes';
import { loadNotePage, pressNote } from '$lib/brain/notes.server';
import type { RequestHandler } from './$types';

export const GET: RequestHandler = async (event) => {
  if (!(await isOwnerRequest(event))) throw error(403, 'Forbidden');
  const page = await loadNotePage(event.params.id);
  return page ? json(page, { headers: { 'cache-control': 'no-store' } }) : json({ error: NOTE_GONE }, { status: 404 });
};

export const POST: RequestHandler = async (event) => {
  await requireOwnerAction(event);
  const body = (await event.request.json().catch(() => null)) as Record<string, unknown> | null;
  const op = body?.op;
  if (!isNoteOp(op)) return json({ error: 'That is not something this takes.' }, { status: 400 });
  try {
    const out = await pressNote(event.params.id, op);
    if (out.ok) return json(out);
    return json({ error: out.reason, ...(out.calendars ? { calendars: out.calendars } : {}) }, { status: out.reason === NOTE_GONE ? 404 : 409 });
  } catch (err) {
    console.error('[brain] a note not pressed:', err instanceof Error ? err.message : err);
    return json({ error: 'That could not be done just now.' }, { status: 500 });
  }
};
