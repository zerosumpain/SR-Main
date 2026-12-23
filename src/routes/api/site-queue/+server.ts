// POST /api/site-queue — the Claude Code queue, for `scripts/site-queue.mjs` on
// the machine where Claude Code runs.
//
// Service to service: no browser session, a bearer (CLAUDE_CHANGELOG_SECRET, the
// credential that machine already holds for the session log), compared in
// constant time and refused when unset. The hook lets this exact path through
// for POST and nothing beside it. It can read what he accepted and say how far
// it has got. It cannot accept anything: a yes is his.

import { json } from '@sveltejs/kit';
import { codegraphServiceAuthorized } from '$lib/codegraph/auth';
import { HANDOFF_STATES, type HandoffChange, type HandoffState } from '$lib/selfimprove/handoff';
import { loadQueue, moveItem, queueItem } from '$lib/site-review/queue.server';
import type { RequestHandler } from './$types';

export const POST: RequestHandler = async ({ request }) => {
  if (!codegraphServiceAuthorized(request)) return json({ error: 'unauthorised' }, { status: 401 });
  const body = (await request.json().catch(() => null)) as Record<string, unknown> | null;
  const str = (k: string): string | undefined => (typeof body?.[k] === 'string' ? (body[k] as string).trim() : undefined);
  const slug = str('slug') ?? '';
  try {
    switch (body?.action) {
      case 'list':
        return json({ items: await loadQueue({ live: body.live === true }) });
      case 'show': {
        const item = await queueItem(slug);
        return item ? json({ item }) : json({ error: 'There is no accepted item by that name.' }, { status: 404 });
      }
      case 'move': {
        const state = str('state');
        if (state && !(HANDOFF_STATES as readonly string[]).includes(state)) return json({ error: `state must be one of ${HANDOFF_STATES.join(', ')}` }, { status: 400 });
        const change: HandoffChange = { ...(state ? { state: state as HandoffState } : {}), link: str('link'), prUrl: str('prUrl'), note: str('note'), repo: str('repo') };
        const res = await moveItem(slug, change);
        return res.ok ? json({ ok: true, handoff: res.handoff }) : json({ error: res.reason }, { status: 409 });
      }
      default:
        return json({ error: 'action must be list, show or move' }, { status: 400 });
    }
  } catch (err) {
    console.error('[site-queue]', err instanceof Error ? err.message : err);
    return json({ error: 'The queue could not be read.' }, { status: 500 });
  }
};
