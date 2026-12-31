/**
 * A shared page, for whoever holds its link. The token is checked by hash on
 * every request, so withdrawing the link ends it.
 */
import { error } from '@sveltejs/kit';
import type { RequestHandler } from './$types';
import { findSharedArtefact, serveArtefact } from '$lib/research/make.server';

export const GET: RequestHandler = async ({ params }) => {
  const artefact = await findSharedArtefact(params.token);
  if (!artefact) throw error(404, 'Not found');
  return serveArtefact(artefact);
};
