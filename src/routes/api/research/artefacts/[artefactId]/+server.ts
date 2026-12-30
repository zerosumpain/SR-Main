/** One made thing: its state, making it again, and removing it. */
import { json } from '@sveltejs/kit';
import type { RequestHandler } from './$types';
import { cardOf, deleteArtefact, refreshStale, remake } from '$lib/research/make.server';
import { refusedMake, requireArtefact, requireOwner } from '$lib/research/make/access.server';

export const GET: RequestHandler = async (event) => {
  const { artefact } = await requireArtefact(event, event.params.artefactId);
  const [fresh] = await refreshStale([artefact]);
  return json({ artefact: { ...cardOf(fresh), content: fresh.content } });
};

/** Make it again from what is there now. */
export const POST: RequestHandler = async (event) => {
  await requireOwner(event);
  const { artefact } = await requireArtefact(event, event.params.artefactId, 'write');
  try {
    return json({ artefact: cardOf(await remake(artefact)) }, { status: 202 });
  } catch (err) {
    return refusedMake(err);
  }
};

export const DELETE: RequestHandler = async (event) => {
  const { artefact } = await requireArtefact(event, event.params.artefactId, 'write');
  await deleteArtefact(artefact.id);
  return json({ ok: true });
};
