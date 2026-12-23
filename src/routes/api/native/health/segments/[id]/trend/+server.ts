import type { RequestHandler } from './$types';
import { json } from '@sveltejs/kit';
import { withDevice } from '$lib/server/native-handler';
import { answerWithRead } from '$lib/server/native-health-reads';
import { parseSegmentId } from '$lib/server/native-trails';

/**
 * GET /api/native/health/segments/[id]/trend — one segment over time: how the
 * goes at it have gone, what goes with a quick one, and a likely time next.
 */
export const GET: RequestHandler = withDevice(({ params, url }) => {
  const id = parseSegmentId(params.id);
  return id === null
    ? json({ error: 'No such segment.' }, { status: 404 })
    : answerWithRead(`/api/trails/segments/${id}/trend`, url, 'No such segment.');
});
