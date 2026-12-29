import { json } from '@sveltejs/kit';
import type { RequestHandler } from './$types';
import { withNativeAccess } from '$lib/server/native-handler';
import { changeTopics, loadTaste, topicList } from '$lib/news/taste.server';

/**
 * GET and POST /api/native/news/topics: the reader's own topics, followed and
 * left out, for the phone (`$lib/news/taste` has the rules). Keyed on whoever holds it, so a member's topics are theirs.
 */
export const GET: RequestHandler = withNativeAccess('news', async (_event, identity) => topicList(await loadTaste(identity.ownerEmail)));

export const POST: RequestHandler = withNativeAccess('news', async (event, identity) => {
  const done = await changeTopics(identity.ownerEmail, await event.request.json().catch(() => null));
  return typeof done === 'string' ? json({ error: done }, { status: 400 }) : done;
});
