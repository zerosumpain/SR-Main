/** A run's sources, numbered as its answer cites them: ?offset= &limit= &q= */
import type { RequestHandler } from './$types';
import { clampLimit, withNativeAccess } from '$lib/server/native-handler';
import { requireResearchSession } from '$lib/deepdive/session-access.server';
import { runSources } from '$lib/research/view.server';
import { offsetOf } from '$lib/research/phone.server';
import { pageOf, sourceRow } from '$lib/research/phone-wire';

export const GET: RequestHandler = withNativeAccess('research', async (event) => {
  const { session, access } = await requireResearchSession(event, event.params.id, 'read');
  const reader = { owner: access.level === 'owner' };
  const text = event.url.searchParams.get('q')?.trim().toLowerCase();
  const all = await runSources(session, access);
  const picked = text ? all.filter((s) => `${s.title} ${s.publisher ?? ''}`.toLowerCase().includes(text)) : all;
  return pageOf(picked.map((s) => sourceRow(s, reader)), offsetOf(event.url), clampLimit(event.url.searchParams.get('limit'), 40, 100));
});
