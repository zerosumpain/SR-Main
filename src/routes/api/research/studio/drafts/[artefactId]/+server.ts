/** `{ action: 'revise', note }` writes a new draft; `{ action: 'check' }` reads this one against its findings. */
import { json } from '@sveltejs/kit';
import type { RequestHandler } from './$types';
import { cardOf } from '$lib/research/make.server';
import { refusedMake, requireArtefact, requireOwner } from '$lib/research/make/access.server';
import { checkDraft, reviseDraft } from '$lib/research/studio.server';

export const POST: RequestHandler = async (event) => {
  await requireOwner(event);
  const { artefact } = await requireArtefact(event, event.params.artefactId, 'write');
  const body = await event.request.json().catch(() => ({}) as Record<string, unknown>);
  try {
    if (body.action === 'check') return json(await checkDraft(artefact, event.request.signal));
    if (body.action === 'revise') return json({ artefact: cardOf(await reviseDraft(artefact, String(body.note ?? ''))) }, { status: 202 });
    return json({ error: 'Unknown action. Use revise or check.' }, { status: 400 });
  } catch (err) {
    return refusedMake(err);
  }
};
