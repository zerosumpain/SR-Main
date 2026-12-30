/**
 * One source. GET: what is known and quoted; `?text=1` adds the kept text, for
 * the owner. POST `{ action: 'watch' | 'unwatch' | 'keep' }`: the page's own.
 */
import { json } from '@sveltejs/kit';
import type { RequestHandler } from './$types';
import { withNativeAccess } from '$lib/server/native-handler';
import { canWrite } from '$lib/server/area-scope';
import { requireResearchSession } from '$lib/deepdive/session-access.server';
import { runSources, sourceView } from '$lib/research/view.server';
import { asWeb } from '$lib/research/phone.server';
import { sourceDetailWire } from '$lib/research/phone-wire';
import { POST as web } from '../../../../../research/[id]/sources/[sourceId]/+server';

export const GET: RequestHandler = withNativeAccess('research', async (event) => {
  const { session, access } = await requireResearchSession(event, event.params.id, 'read');
  const owner = access.level === 'owner';
  const [source, listed] = await Promise.all([
    sourceView(session.id, event.params.sourceId, { withText: owner && event.url.searchParams.get('text') === '1' }),
    runSources(session, access),
  ]);
  const row = listed.find((s) => s.id === event.params.sourceId);
  if (!source || !row) return json({ error: 'No such source in this run.' }, { status: 404 });
  return { source: sourceDetailWire(source, { owner, canWrite: canWrite(session.principalId, access), watched: row.watched, hasText: row.hasText }) };
});

export const POST: RequestHandler = withNativeAccess('research', (event) => asWeb(web, event));
