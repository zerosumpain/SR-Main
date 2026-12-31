/** The reader has seen what is new. Only their own run: somebody else looking is not reading it. */
import type { RequestHandler } from './$types';
import { withNativeAccess } from '$lib/server/native-handler';
import { requireResearchSession } from '$lib/deepdive/session-access.server';
import { markSeen } from '$lib/research/view.server';

export const POST: RequestHandler = withNativeAccess('research', async (event) => {
  const { session, access } = await requireResearchSession(event, event.params.id, 'read');
  const mine = session.principalId === access.own;
  if (mine) await markSeen(session.id);
  return { ok: true, marked: mine };
});
