/** `?about=`: the shape Drive's graph asks for, so the phone's Drive screens can draw it. */
import type { RequestHandler } from './$types';
import { withNativeAccess } from '$lib/server/native-handler';
import { asWeb } from '$lib/research/phone.server';
import { GET as web } from '../../../../research/[id]/graph/+server';

export const GET: RequestHandler = withNativeAccess('research', (event) => asWeb(web, event));
