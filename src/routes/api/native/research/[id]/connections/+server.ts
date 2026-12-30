/**
 * What a run is tied to, as a list with reasons. GET reads what the page reads;
 * PATCH `{ action: 'dismiss' | 'restore', id }` is the page's own.
 */
import type { RequestHandler } from './$types';
import { withNativeAccess } from '$lib/server/native-handler';
import { requireResearchSession } from '$lib/deepdive/session-access.server';
import { relatedRuns, runLinks } from '$lib/research/links.server';
import { asWeb, reshape } from '$lib/research/phone.server';
import { PATCH as web } from '../../../../research/[id]/connections/+server';

export const GET: RequestHandler = withNativeAccess('research', async (event) => {
  const { session, access } = await requireResearchSession(event, event.params.id, 'read');
  // The rest of the site is the owner's; anyone else sees ties between runs only.
  const owner = access.level === 'owner';
  const [runs, links] = await Promise.all([relatedRuns(session.id), runLinks(session.id)]);
  // Only a tie written from this end can be put aside from here.
  const own = new Map(links.filter((l) => l.toKind === 'research').map((l) => [l.toRef, l.id]));
  return {
    runs: runs.map((r) => ({ runId: r.id, linkId: own.get(r.id) ?? null, title: r.topic, reason: r.reason })),
    things: links.filter((l) => owner && l.toKind !== 'research' && !l.dismissedAt).map((l) => ({ linkId: l.id, kind: l.toKind, title: l.title, path: l.href, reason: l.reason })),
    dismissed: links.filter((l) => l.dismissedAt && (owner || l.toKind === 'research')).map((l) => ({ linkId: l.id, title: l.title, reason: l.reason })),
  };
});

export const PATCH: RequestHandler = withNativeAccess('research', async (event) => reshape(await asWeb(web, event), () => ({ ok: true })));
