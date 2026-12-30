/**
 * Pause, resume, or stop a research run.
 *
 * What is asked for is written to the run, so it reaches whichever process is
 * doing the work, and the answer says what really happened: `ok` with the run's
 * status and a sentence, or 409 with why not.
 *
 * The hook opens it to `research` holders; `requireResearchSession` then
 * decides whether this caller may change this run.
 */
import { json } from '@sveltejs/kit';
import type { RequestHandler } from './$types';
import { requireResearchSession, reserveResearchStart } from '$lib/deepdive/session-access.server';
import { coerceDepth } from '$lib/deepdive/depth';
import { controlRun, refused } from '$lib/research/runs.server';

const ACTIONS = ['stop', 'pause', 'resume'] as const;

export const POST: RequestHandler = async (event) => {
  const { session, access } = await requireResearchSession(event, event.params.id, 'write');
  const body = await event.request.json().catch(() => ({}) as Record<string, unknown>);
  const action = ACTIONS.find((a) => a === body.action);
  if (!action) return json({ error: `Unknown action. Use ${ACTIONS.join(', ')}.` }, { status: 400 });

  // A resume of a short run starts it afresh, so for a member it takes a slot
  // like a new run (the owner is never counted).
  if (action === 'resume' && session.engine === 'classic' && session.status !== 'complete') {
    await reserveResearchStart(access, coerceDepth(session.depth));
  }
  try {
    const answer = await controlRun(session.id, action);
    return answer.ok
      ? json({ ok: true, status: answer.status, note: answer.message })
      : json({ error: answer.message, status: answer.status }, { status: 409 });
  } catch (err) {
    return refused(err);
  }
};
