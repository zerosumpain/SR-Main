/** One made thing: its state, making it again, keeping it in Drive, and removing it. */
import { json, type RequestHandler } from '@sveltejs/kit';
import { cardOf, deleteArtefact, refreshStale, remake } from '$lib/research/make.server';
import { refusedMake, requireArtefact, requireOwner } from '$lib/research/make/access.server';
import { saveArtefactToDrive } from '$lib/research/make/drive.server';

export const GET: RequestHandler<{ artefactId: string }> = async (event) => {
  const { artefact } = await requireArtefact(event, event.params.artefactId);
  const [fresh] = await refreshStale([artefact]);
  return json({ artefact: { ...cardOf(fresh), content: fresh.content } });
};

/** Make it again from what is there now; `{ action: 'drive' }` keeps a copy in Drive instead. */
export const POST: RequestHandler<{ artefactId: string }> = async (event) => {
  await requireOwner(event);
  const { artefact } = await requireArtefact(event, event.params.artefactId, 'write');
  const body = await event.request.json().catch(() => ({}) as Record<string, unknown>);
  try {
    if (body?.action === 'drive') return json(await saveArtefactToDrive(artefact));
    return json({ artefact: cardOf(await remake(artefact)) }, { status: 202 });
  } catch (err) {
    return refusedMake(err);
  }
};

export const DELETE: RequestHandler<{ artefactId: string }> = async (event) => {
  const { artefact } = await requireArtefact(event, event.params.artefactId, 'write');
  await deleteArtefact(artefact.id);
  return json({ ok: true });
};
