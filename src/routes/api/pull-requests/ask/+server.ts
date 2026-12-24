// POST /api/pull-requests/ask — something the owner wants changed, from the box on
// /releases/work. { text } goes straight into Claude Code's queue.
//
// Owner only, by the hook and again here. Like /answer, deliberately NOT under
// /api/site-queue, which the hook lets past for Claude Code's bearer.
import { json } from '@sveltejs/kit';
import { requireOwnerAction } from '$lib/server/owner-action';
import { lineBehind } from '$lib/site-review/ask';
import { askFor } from '$lib/site-review/queue.server';
import type { RequestHandler } from './$types';

export const POST: RequestHandler = async (event) => {
  await requireOwnerAction(event);
  const body = (await event.request.json().catch(() => null)) as { text?: unknown } | null;
  try {
    const res = await askFor({ text: typeof body?.text === 'string' ? body.text : '', from: 'on the site' });
    if (!res.ok) return json({ ok: false, error: res.reason }, { status: 400 });
    if (res.already) return json({ ok: true, message: 'You have asked for that already. It is in the list below.' });
    return json({ ok: true, message: `In line for ${res.repo}, ${lineBehind(res.ahead)}.` });
  } catch (err) {
    console.error('[site-queue] ask:', err instanceof Error ? err.message : err);
    return json({ ok: false, error: 'It could not be saved. Your words are still in the box.' }, { status: 500 });
  }
};
