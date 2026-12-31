/**
 * Quick fact checks. GET lists them; POST checks a claim, either queued or,
 * with `wait`, while the caller waits. A member's check takes one of the day's
 * research acts and never buys a search.
 */
import { json } from '@sveltejs/kit';
import type { RequestHandler } from './$types';
import { requireResearchSession, reserveResearchStart } from '$lib/deepdive/session-access.server';
import { areaAccess } from '$lib/server/area-scope';
import { CheckError, listChecks, runCheckNow, startCheck } from '$lib/research/check.server';

export const GET: RequestHandler = async (event) => {
  const access = await areaAccess(event, 'research');
  return json({ checks: await listChecks(access.level === 'owner' ? null : access.own) });
};

export const POST: RequestHandler = async (event) => {
  const access = await areaAccess(event, 'research');
  const body = await event.request.json().catch(() => ({}) as Record<string, unknown>);
  if (typeof body.claim !== 'string') return json({ error: 'Say what to check.' }, { status: 400 });
  const sessionId = typeof body.sessionId === 'string' ? body.sessionId : null;
  if (sessionId) await requireResearchSession(event, sessionId, 'write');
  await reserveResearchStart(access, 'brief');
  const o = { principalId: access.own, sessionId, askedFrom: 'page', allowPaid: access.level === 'owner' && body.allowPaid === true };
  try {
    if (body.wait === true) return json(await runCheckNow(body.claim, { ...o, signal: event.request.signal }));
    return json({ check: await startCheck({ ...o, claim: body.claim }), complete: false }, { status: 202 });
  } catch (err) {
    if (err instanceof CheckError) return json({ error: err.message }, { status: err.status });
    throw err;
  }
};
