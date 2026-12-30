/** A run's findings, a page at a time: ?offset= &limit= &standing= &dismissed=1, or ?id= for one. */
import { json } from '@sveltejs/kit';
import type { RequestHandler } from './$types';
import { clampLimit, withNativeAccess } from '$lib/server/native-handler';
import { requireResearchSession } from '$lib/deepdive/session-access.server';
import { runView } from '$lib/research/view.server';
import { offsetOf } from '$lib/research/phone.server';
import { findingWire, pageOf } from '$lib/research/phone-wire';

export const GET: RequestHandler = withNativeAccess('research', async (event) => {
  const { session, access } = await requireResearchSession(event, event.params.id, 'read');
  const q = event.url.searchParams;
  const all = (await runView(session.id, { access })).findings;
  const one = q.get('id');
  if (one) {
    const found = all.find((f) => f.id === one);
    return found ? { finding: findingWire(found) } : json({ error: 'No such finding in this run.' }, { status: 404 });
  }
  const dismissed = q.get('dismissed') === '1';
  const standing = q.get('standing');
  const picked = all.filter((f) => f.dismissed === dismissed && (!standing || f.standing === standing));
  return pageOf(picked.map(findingWire), offsetOf(event.url), clampLimit(q.get('limit'), 40, 100));
});
