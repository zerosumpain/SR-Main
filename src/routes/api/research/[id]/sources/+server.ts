/** A run's sources, numbered as its answer cites them. */
import { json } from '@sveltejs/kit';
import type { RequestHandler } from './$types';
import { requireResearchSession } from '$lib/deepdive/session-access.server';
import { runSources } from '$lib/research/view.server';

export const GET: RequestHandler = async (event) => {
  const { session, access } = await requireResearchSession(event, event.params.id, 'read');
  return json({ sources: await runSources(session, access) });
};
