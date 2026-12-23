import type { RequestHandler } from './$types';
import { withDevice } from '$lib/server/native-handler';
import { answerWithRead } from '$lib/server/native-health-reads';

/**
 * GET /api/native/health/segments/overview — what all the segments come to:
 * which way they are going, and when the bests were set.
 */
export const GET: RequestHandler = withDevice(({ url }) => answerWithRead('/api/trails/segments/overview', url, 'No segments.'));
