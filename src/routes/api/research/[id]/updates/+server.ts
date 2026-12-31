/** "What's new" for a run, newest first; `?since=<time>` for only what is newer. */
import { json } from '@sveltejs/kit';
import type { RequestHandler } from './$types';
import { requireResearchSession } from '$lib/deepdive/session-access.server';
import { runUpdates } from '$lib/research/view.server';

export const GET: RequestHandler = async (event) => {
  const { session } = await requireResearchSession(event, event.params.id, 'read');
  const since = Date.parse(event.url.searchParams.get('since') ?? '');
  return json({ status: session.status, updates: await runUpdates(session, Number.isFinite(since) ? new Date(since) : undefined) });
};
