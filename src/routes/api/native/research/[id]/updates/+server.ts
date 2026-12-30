/** "What's new" for a run, newest first, a page at a time. */
import type { RequestHandler } from './$types';
import { clampLimit, withNativeAccess } from '$lib/server/native-handler';
import { requireResearchSession } from '$lib/deepdive/session-access.server';
import { runUpdates } from '$lib/research/view.server';
import { offsetOf } from '$lib/research/phone.server';
import { pageOf } from '$lib/research/phone-wire';

export const GET: RequestHandler = withNativeAccess('research', async (event) => {
  const { session } = await requireResearchSession(event, event.params.id, 'read');
  return pageOf(await runUpdates(session), offsetOf(event.url), clampLimit(event.url.searchParams.get('limit'), 30, 100));
});
