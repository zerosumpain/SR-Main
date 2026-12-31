/** `{ action: 'pause' | 'resume' | 'stop' }`: the page's own, which says what really happened. */
import type { RequestHandler } from './$types';
import { withNativeAccess } from '$lib/server/native-handler';
import { asWeb } from '$lib/research/phone.server';
import { POST as web } from '$lib/research/handlers/control.server';

export const POST: RequestHandler = withNativeAccess('research', (event) => asWeb(web, event));
