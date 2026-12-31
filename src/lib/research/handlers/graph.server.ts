/**
 * A run on the Connections graph, in the shape Drive's graph asks for:
 * `{ name, thing, ties[], with[] }`. `?about=` is a name in the run, the run
 * itself (the default), another run it is tied to, or one of its sources.
 */
import { json, type RequestHandler } from '@sveltejs/kit';
import { requireResearchSession } from '$lib/deepdive/session-access.server';
import { graphAbout } from '$lib/research/view.server';

export const GET: RequestHandler<{ id: string }> = async (event) => {
  const { session, access } = await requireResearchSession(event, event.params.id, 'read');
  const asked = event.url.searchParams.get('about')?.trim();
  const about = await graphAbout(session, !asked || asked === 'me' ? `research:${session.id}` : asked, access);
  return about ? json(about) : json({ error: 'That is no longer in the graph.' }, { status: 404 });
};
