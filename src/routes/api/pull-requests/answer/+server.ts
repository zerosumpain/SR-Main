// POST /api/pull-requests/answer — what the owner says of an idea that is ready to
// test, from the desk at /releases/pulls.
//
//   { slug, good: true }                it can be merged
//   { slug, good: false, why: "…" }     back to the queue, with the reason
//
// Owner only, by the hook and again here. Deliberately NOT under /api/site-queue,
// which the hook lets past for Claude Code's bearer: HOOK_BYPASSES is a prefix
// list, so anything beneath it is reachable without a session. Claude Code can
// never answer for him: its door has no such action.
import { error, json } from '@sveltejs/kit';
import { isOwnerRequest } from '$lib/server/owner';
import { answerItem } from '$lib/site-review/queue.server';
import type { RequestHandler } from './$types';

export const POST: RequestHandler = async (event) => {
  if (!(await isOwnerRequest(event))) throw error(401, 'unauthorized');
  const body = (await event.request.json().catch(() => null)) as Record<string, unknown> | null;
  const slug = typeof body?.slug === 'string' ? body.slug.trim() : '';
  if (!slug || typeof body?.good !== 'boolean') return json({ ok: false, error: 'slug and good are required' }, { status: 400 });
  try {
    const res = await answerItem(slug, body.good ? { good: true } : { good: false, why: typeof body.why === 'string' ? body.why : '' });
    if (!res.ok) return json({ ok: false, error: res.reason }, { status: 409 });
    return json({ ok: true, message: body.good ? 'Marked as good. The next Claude Code session on the site queue will see that.' : 'Sent back to the queue with your note.' });
  } catch (err) {
    console.error('[site-queue] answer:', err instanceof Error ? err.message : err);
    return json({ ok: false, error: 'It could not be saved.' }, { status: 500 });
  }
};
