import { json } from '@sveltejs/kit';
import type { RequestHandler } from './$types';
import { withNativeAccess } from '$lib/server/native-handler';
import { familyCaller, NOT_FAMILY } from '$lib/family/access.server';
import { parseBlock } from '$lib/family/message-blocks';
import { blockViews, setBlock } from '$lib/family/message-blocks.server';

/**
 * PUT /api/native/family/messages/blocks — `{ personId, hours }`: stop seeing
 * and being notified of one person's family messages for 1, 8, 24 or 168
 * hours; 0 ends it now. Anybody in the family may block anybody else. A Bat
 * phone message and the SOS alarm always get through. Answers `{ blocked }`,
 * as the list does. Family only, as the list.
 */
export const PUT: RequestHandler = withNativeAccess('any', async (event, identity, role) => {
  const caller = await familyCaller(event, identity, role);
  if (!caller) return json({ error: NOT_FAMILY }, { status: 403 });
  const input = parseBlock(await event.request.json().catch(() => null));
  if ('error' in input) return json({ error: input.error }, { status: 400 });
  const blocks = await setBlock(caller.email, input.personId, input.hours);
  if (!blocks) return json({ error: 'That person cannot be blocked.' }, { status: 404 });
  return { blocked: blockViews(blocks) };
});
