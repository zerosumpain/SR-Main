/**
 * Claim checks. GET: past checks, newest first. POST `{ claim, runId?, wait?, allowPaid? }`.
 * The rules are the page's: a member's check takes one of the day's research
 * acts and never buys a search.
 */
import { json } from '@sveltejs/kit';
import type { RequestHandler } from './$types';
import { clampLimit, withNativeAccess } from '$lib/server/native-handler';
import { areaAccess } from '$lib/server/area-scope';
import { requireResearchSession, reserveResearchStart } from '$lib/deepdive/session-access.server';
import { CheckError, listChecks, runCheckNow, startCheck } from '$lib/research/check.server';
import { bodyOf, offsetOf } from '$lib/research/phone.server';
import { checkWire, pageOf } from '$lib/research/phone-wire';

export const GET: RequestHandler = withNativeAccess('research', async (event) => {
  const access = await areaAccess(event, 'research');
  const rows = await listChecks(access.level === 'owner' ? null : access.own, 200);
  return pageOf(rows.map(checkWire), offsetOf(event.url), clampLimit(event.url.searchParams.get('limit'), 20, 50));
});

export const POST: RequestHandler = withNativeAccess('research', async (event) => {
  const access = await areaAccess(event, 'research');
  const body = await bodyOf(event.request);
  if (typeof body.claim !== 'string') return json({ error: 'Say what to check.' }, { status: 400 });
  const sessionId = typeof body.runId === 'string' ? body.runId : null;
  if (sessionId) await requireResearchSession(event, sessionId, 'write');
  await reserveResearchStart(access, 'brief');
  const o = { principalId: access.own, sessionId, askedFrom: 'phone', allowPaid: access.level === 'owner' && body.allowPaid === true };
  try {
    if (body.wait === true) {
      const { check, complete } = await runCheckNow(body.claim, { ...o, signal: event.request.signal });
      return { check: checkWire(check), complete };
    }
    const check = await startCheck({ ...o, claim: body.claim });
    return json({ check: checkWire(check), complete: check.status === 'done' }, { status: 202 });
  } catch (err) {
    if (err instanceof CheckError) return json({ error: err.message }, { status: err.status });
    throw err;
  }
});
