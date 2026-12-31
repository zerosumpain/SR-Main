/**
 * What a run is tied to. GET for everyone who may read the run; PATCH to put a
 * tie aside, bring it back or add one by hand.
 */
import { json, type RequestHandler } from '@sveltejs/kit';
import { requireResearchSession } from '$lib/deepdive/session-access.server';
import { addLink, LinkError, relatedRuns, runLinks, setDismissed } from '$lib/research/links.server';

export const GET: RequestHandler<{ id: string }> = async (event) => {
  const { session, access } = await requireResearchSession(event, event.params.id, 'read');
  // The rest of the site is the owner's; anyone else sees ties between runs only.
  const owner = access.level === 'owner';
  const [runs, all] = await Promise.all([relatedRuns(session.id), owner ? runLinks(session.id) : []]);
  return json({
    runs,
    things: all.filter((l) => l.toKind !== 'research' && !l.dismissedAt),
    dismissed: all.filter((l) => l.dismissedAt),
  });
};

export const PATCH: RequestHandler<{ id: string }> = async (event) => {
  const { session } = await requireResearchSession(event, event.params.id, 'write');
  const body = await event.request.json().catch(() => ({}) as Record<string, unknown>);
  const str = (v: unknown) => (typeof v === 'string' ? v : undefined);
  try {
    if (body.action === 'add') {
      return json({ link: await addLink(session, { toSessionId: str(body.toSessionId), href: str(body.href), title: str(body.title), reason: str(body.reason) }) });
    }
    if (body.action === 'dismiss' || body.action === 'restore') {
      return json({ link: await setDismissed(session.id, String(body.id ?? ''), body.action === 'dismiss') });
    }
    return json({ error: 'Unknown action. Use add, dismiss or restore.' }, { status: 400 });
  } catch (err) {
    if (err instanceof LinkError) return json({ error: err.message }, { status: err.status });
    throw err;
  }
};
