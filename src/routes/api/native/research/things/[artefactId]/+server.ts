/**
 * One made thing, with its content in a form a phone can show safely. POST makes
 * it again, or `{ action: 'drive' }` keeps a copy in Drive; DELETE removes it.
 * Both are the page's own.
 */
import type { RequestHandler } from './$types';
import { withNativeAccess } from '$lib/server/native-handler';
import { canWrite } from '$lib/server/area-scope';
import { cardOf, refreshStale } from '$lib/research/make.server';
import { requireArtefact } from '$lib/research/make/access.server';
import { asWeb, reshape } from '$lib/research/phone.server';
import { contentWire, thingWire } from '$lib/research/phone-wire';
import { DELETE as removeWeb, POST as againWeb } from '../../../../research/artefacts/[artefactId]/+server';

export const GET: RequestHandler = withNativeAccess('research', async (event) => {
  const { artefact, access } = await requireArtefact(event, event.params.artefactId);
  const [fresh] = await refreshStale([artefact]);
  const thing = thingWire(cardOf(fresh), { owner: access.level === 'owner', canWrite: canWrite(fresh.principalId, access) });
  return { thing, content: contentWire(fresh) };
});

type Answer = { artefact?: ReturnType<typeof cardOf>; folder?: string; name?: string; fileId?: string };

export const POST: RequestHandler = withNativeAccess('research', async (event) =>
  reshape(await asWeb(againWeb, event), (r: Answer) =>
    r.artefact ? { thing: thingWire(r.artefact, { owner: true, canWrite: true }) } : { folder: r.folder, name: r.name, fileId: r.fileId },
  ),
);

export const DELETE: RequestHandler = withNativeAccess('research', (event) => asWeb(removeWeb, event));
