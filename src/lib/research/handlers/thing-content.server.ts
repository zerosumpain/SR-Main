/** The thing itself. A page or drawing is served sandboxed, with no scripts and no network. */
import type { RequestHandler } from '@sveltejs/kit';
import { serveArtefact } from '$lib/research/make.server';
import { refusedMake, requireArtefact } from '$lib/research/make/access.server';

export const GET: RequestHandler<{ artefactId: string }> = async (event) => {
  const { artefact } = await requireArtefact(event, event.params.artefactId);
  try {
    return await serveArtefact(artefact, { download: event.url.searchParams.has('download') });
  } catch (err) {
    return refusedMake(err);
  }
};
