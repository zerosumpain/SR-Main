/** `{ need, audience?, form?, words?, voice?, factIds?, sessionIds? }`: ask for a draft. The page's own. */
import type { RequestHandler } from './$types';
import { withNativeAccess } from '$lib/server/native-handler';
import type { cardOf } from '$lib/research/make.server';
import { asWeb, reshape } from '$lib/research/phone.server';
import { thingWire } from '$lib/research/phone-wire';
import { POST as web } from '../../../../research/studio/drafts/+server';

export const POST: RequestHandler = withNativeAccess('research', async (event) =>
  reshape(await asWeb(web, event), (r: { artefact: ReturnType<typeof cardOf> }) => ({ thing: thingWire(r.artefact, { owner: true, canWrite: true }) })),
);
