/** What he does with an ambition: say it, reword it, rest, wake, end or drop it, ask for a look, answer, and set what it may do. */

import { json } from '@sveltejs/kit';
import { requireOwnerAction } from '$lib/server/owner-action';
import {
  AmbitionError, answerAsk, rewordAmbition, sayAmbition, setAmbitionState, setMay, setOutside, touchAmbition, viewOfId,
} from '$lib/brain/ambitions.server';
import { lookAtSaid, startLook } from '$lib/brain/look.server';
import type { AmbitionState } from '$lib/brain/types';
import type { RequestHandler } from './$types';

const STATES: Record<string, AmbitionState> = { rest: 'resting', wake: 'active', met: 'met', drop: 'dropped' };

export const POST: RequestHandler = async (event) => {
  await requireOwnerAction(event);
  const body = (await event.request.json().catch(() => null)) as Record<string, unknown> | null;
  const str = (k: string) => (typeof body?.[k] === 'string' ? (body[k] as string) : '');
  const op = str('op');
  const id = str('id');
  if (op !== 'say' && !id) return json({ error: 'Say which one.' }, { status: 400 });
  try {
    let made = id;
    if (op === 'say') {
      const said = await sayAmbition(str('words'), { thread: str('thread') || undefined });
      await lookAtSaid(said);
      made = said.id;
    } else if (op === 'reword') await lookAtSaid(await rewordAmbition(id, str('words')));
    else if (Object.hasOwn(STATES, op)) await lookAtSaid(await setAmbitionState(id, STATES[op]));
    else if (op === 'look') await startLook(await touchAmbition(id));
    else if (op === 'answer') await lookAtSaid(await answerAsk(id, str('ask'), str('text')), true);
    else if (op === 'may' && typeof body?.on === 'boolean') await setMay(id, str('standing'), body.on);
    else if (op === 'outside') await setOutside(id, str('text'));
    else return json({ error: 'That is not something it can do.' }, { status: 400 });
    const ambition = await viewOfId(made);
    return ambition ? json({ ok: true, ambition }) : json({ error: 'That ambition is not there.' }, { status: 404 });
  } catch (err) {
    if (err instanceof AmbitionError) return json({ error: err.message }, { status: err.status });
    console.error('[brain] an ambition not changed:', err instanceof Error ? err.message : err);
    return json({ error: 'That could not be done just now.' }, { status: 500 });
  }
};
