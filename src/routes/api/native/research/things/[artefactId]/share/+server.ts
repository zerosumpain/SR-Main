/** Make or withdraw a finished page's public link: the page's own, so the owner's alone. */
import type { RequestHandler } from './$types';
import { withNativeAccess } from '$lib/server/native-handler';
import { asWeb } from '$lib/research/phone.server';
import { DELETE as unshareWeb, POST as shareWeb } from '../../../../../research/artefacts/[artefactId]/share/+server';

export const POST: RequestHandler = withNativeAccess('research', (event) => asWeb(shareWeb, event));
export const DELETE: RequestHandler = withNativeAccess('research', (event) => asWeb(unshareWeb, event));
