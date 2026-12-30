/** `{ action: 'dismiss' | 'restore' }` a finding: the page's own handler. */
import type { RequestHandler } from './$types';
import { withNativeAccess } from '$lib/server/native-handler';
import { asWeb } from '$lib/research/phone.server';
import { PATCH as web } from '../../../../../research/[id]/facts/[factId]/+server';

export const PATCH: RequestHandler = withNativeAccess('research', (event) => asWeb(web, event));
