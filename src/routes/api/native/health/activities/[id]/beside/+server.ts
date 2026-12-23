import type { RequestHandler } from './$types';
import { json } from '@sveltejs/kit';
import { withDevice } from '$lib/server/native-handler';
import { answerWithRead } from '$lib/server/native-health-reads';
import { isActivityId } from '$lib/server/native-trails';

/**
 * GET /api/native/health/activities/[id]/beside — one outing beside the ones
 * like it, the body either side of it, and what a run was worth at other
 * distances. The id is checked and re-encoded as it is for the outing itself.
 */
export const GET: RequestHandler = withDevice(({ params, url }) =>
  isActivityId(params.id)
    ? answerWithRead(`/api/trails/activities/${encodeURIComponent(params.id)}/beside`, url, 'No such activity.')
    : json({ error: 'No such activity.' }, { status: 404 }),
);
