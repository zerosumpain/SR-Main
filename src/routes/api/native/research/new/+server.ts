/** Is there anything new? For the one line on Home: the phone asks only this, whoever is looking. */
import type { RequestHandler } from './$types';
import { withNativeAccess } from '$lib/server/native-handler';
import { areaAccess } from '$lib/server/area-scope';
import { newResearch } from '$lib/research/phone.server';

export const GET: RequestHandler = withNativeAccess('research', async (event) => newResearch((await areaAccess(event, 'research')).own));
