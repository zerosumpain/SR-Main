/** The things made from a run, and asking for another (`{ kind, options?, need? }`, the owner). */
import type { RequestHandler } from './$types';
import { withNativeAccess } from '$lib/server/native-handler';
import { canRead, canWrite } from '$lib/server/area-scope';
import { requireResearchSession } from '$lib/deepdive/session-access.server';
import { cardOf, listArtefacts } from '$lib/research/make.server';
import { asWeb, reshape } from '$lib/research/phone.server';
import { thingWire } from '$lib/research/phone-wire';
import { POST as web } from '../../../../research/[id]/artefacts/+server';

export const GET: RequestHandler = withNativeAccess('research', async (event) => {
  const { access } = await requireResearchSession(event, event.params.id, 'read');
  const rows = await listArtefacts({ sessionId: event.params.id });
  return {
    things: rows
      .filter((a) => canRead(a.principalId, access))
      .map((a) => thingWire(cardOf(a), { owner: access.level === 'owner', canWrite: canWrite(a.principalId, access) })),
  };
});

export const POST: RequestHandler = withNativeAccess('research', async (event) =>
  reshape(await asWeb(web, event), (r: { artefact: ReturnType<typeof cardOf> }) => ({ thing: thingWire(r.artefact, { owner: true, canWrite: true }) })),
);
