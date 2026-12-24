// POST /api/pull-requests/answer — what the owner says of an idea that is ready to
// test, from the desk at /releases/work.
//
//   { slug, good: true }                it can be merged
//   { slug, good: false, why: "…" }     back to the queue, with the reason
//   { slug, start: true }               build it now, on the home server
//   { slug, drop: true }                out of the queue, while nobody has started it
//
// Owner only, by the hook and again here. Deliberately NOT under /api/site-queue,
// which the hook lets past for Claude Code's bearer: HOOK_BYPASSES is a prefix
// list, so anything beneath it is reachable without a session. Claude Code can
// never answer for him: its door has no such action.
import { json } from '@sveltejs/kit';
import { requireOwnerAction } from '$lib/server/owner-action';
import { answerItem, dropItem, startItem } from '$lib/site-review/queue.server';
import type { RequestHandler } from './$types';

export const POST: RequestHandler = async (event) => {
  await requireOwnerAction(event);
  const body = (await event.request.json().catch(() => null)) as Record<string, unknown> | null;
  const slug = typeof body?.slug === 'string' ? body.slug.trim() : '';
  if (!slug || (typeof body?.good !== 'boolean' && body?.drop !== true && body?.start !== true)) return json({ ok: false, error: 'slug, and good, start or drop, are required' }, { status: 400 });
  try {
    if (body.drop === true) {
      const gone = await dropItem(slug);
      return gone.ok ? json({ ok: true, message: 'Taken out of the queue.' }) : json({ ok: false, error: gone.reason }, { status: 409 });
    }
    if (body.start === true) {
      const begun = await startItem(slug);
      return begun.ok ? json({ ok: true, message: 'Started. The home server takes it within a minute or so.' }) : json({ ok: false, error: begun.reason }, { status: 409 });
    }
    const res = await answerItem(slug, body.good ? { good: true } : { good: false, why: typeof body.why === 'string' ? body.why : '' });
    if (!res.ok) return json({ ok: false, error: res.reason }, { status: 409 });
    return json({ ok: true, message: body.good ? 'Marked as good. The next Claude Code session on the site queue will see that.' : 'Sent back to the queue with your note.' });
  } catch (err) {
    console.error('[site-queue] answer:', err instanceof Error ? err.message : err);
    return json({ ok: false, error: 'It could not be saved.' }, { status: 500 });
  }
};
