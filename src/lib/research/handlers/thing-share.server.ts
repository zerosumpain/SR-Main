/** Make or withdraw a page's share link. A new link ends the old one. */
import { json, type RequestHandler } from '@sveltejs/kit';
import { shareArtefact, unshareArtefact } from '$lib/research/make.server';
import { refusedMake, requireArtefact, requireOwner } from '$lib/research/make/access.server';

export const POST: RequestHandler<{ artefactId: string }> = async (event) => {
  await requireOwner(event);
  const { artefact } = await requireArtefact(event, event.params.artefactId, 'write');
  try {
    const token = await shareArtefact(artefact);
    return json({ path: `/api/research/artefacts/shared/${token}` });
  } catch (err) {
    return refusedMake(err);
  }
};

export const DELETE: RequestHandler<{ artefactId: string }> = async (event) => {
  await requireOwner(event);
  const { artefact } = await requireArtefact(event, event.params.artefactId, 'write');
  await unshareArtefact(artefact.id);
  return json({ ok: true });
};
