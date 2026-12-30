/** The made thing as a file, for the share sheet (`?download=1` names it): the page's own serving, sandbox headers and all. */
import type { RequestHandler } from './$types';
import { withNativeAccess } from '$lib/server/native-handler';
import { asWeb } from '$lib/research/phone.server';
import { GET as web } from '../../../../../research/artefacts/[artefactId]/content/+server';

export const GET: RequestHandler = withNativeAccess('research', (event) => asWeb(web, event));
