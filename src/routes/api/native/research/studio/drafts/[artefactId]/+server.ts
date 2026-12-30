/** `{ action: 'check' }` reads a draft against its findings; `{ action: 'revise', note }` writes a new one. The page's own. */
import type { RequestHandler } from './$types';
import { withNativeAccess } from '$lib/server/native-handler';
import type { cardOf } from '$lib/research/make.server';
import { asWeb, reshape } from '$lib/research/phone.server';
import { thingWire } from '$lib/research/phone-wire';
import { POST as web } from '../../../../../research/studio/drafts/[artefactId]/+server';

type Answer = { artefact?: ReturnType<typeof cardOf>; checked?: number; unsupported?: string[] };

export const POST: RequestHandler = withNativeAccess('research', async (event) =>
  reshape(await asWeb(web, event), (r: Answer) =>
    r.artefact ? { thing: thingWire(r.artefact, { owner: true, canWrite: true }) } : { checked: r.checked, unsupported: r.unsupported },
  ),
);
