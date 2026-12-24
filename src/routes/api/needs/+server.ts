// The one list of what needs him, for the page that manages it: Needs attention
// in SR-Drive (`/drive?tab=attention`), on this origin. Owner only.
//
//   GET                              → { count, items, putOff?, coming, changed, moreIdeas, missing }
//   POST { id, op, version?, text? } → { ok, message, item }   `item`: what is there now, or null
//   POST { add: { text, due? } }     → the same, for a to-do of his own
//
// The phone has the same list at /api/native/waiting, behind its own credential.
import { error, json } from '@sveltejs/kit';
import { isOwnerRequest } from '$lib/server/owner';
import { requireOwnerAction } from '$lib/server/owner-action';
import { TODO_MAX, isDay } from '$lib/today/needs-state';
import { addToList, answerWaiting, loadNeeds } from '$lib/today/waiting.server';
import type { RequestHandler } from './$types';

const MAX_TEXT = 5000;
const ID = /^[a-z-]{1,20}:[^\s/]{1,240}$/;

export const GET: RequestHandler = async (event) => {
  if (!(await isOwnerRequest(event))) throw error(403, 'owner access required');
  const ideas = Number(event.url.searchParams.get('ideas'));
  return json(await loadNeeds(Number.isFinite(ideas) && ideas > 0 ? { ideas } : {}), { headers: { 'cache-control': 'private, no-store' } });
};

export const POST: RequestHandler = async (event) => {
  await requireOwnerAction(event);
  const body = (await event.request.json().catch(() => null)) as Record<string, unknown> | null;
  const add = body?.add as { text?: unknown; due?: unknown } | undefined;
  try {
    if (add) {
      const text = typeof add.text === 'string' ? add.text.trim() : '';
      if (!text || text.length > TODO_MAX) return json({ error: text ? `Keep it under ${TODO_MAX} characters.` : 'Say what it is.' }, { status: 400 });
      if (add.due && !isDay(add.due)) return json({ error: 'That is not a day.' }, { status: 400 });
      const { status, body: out } = await addToList({ text, due: isDay(add.due) ? add.due : null });
      return json(out, { status });
    }
    const said = (k: string) => (typeof body?.[k] === 'string' ? (body[k] as string).trim() : '');
    const [id, op, text] = [said('id'), said('op'), said('text')];
    if (!ID.test(id) || !/^[a-z]{1,20}$/.test(op) || text.length > MAX_TEXT) return json({ error: 'That is not an answer this list takes.' }, { status: 400 });
    const { status, body: out } = await answerWaiting({ id, op, text, version: said('version').slice(0, 200) || null });
    return json(out, { status });
  } catch (err) {
    console.error('[needs] answer:', err instanceof Error ? err.message : err);
    return json({ error: 'It could not be saved.' }, { status: 500 });
  }
};
