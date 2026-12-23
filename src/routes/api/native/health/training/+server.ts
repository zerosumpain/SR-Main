import type { RequestHandler } from './$types';
import { withDevice } from '$lib/server/native-handler';
import { answerWithRead } from '$lib/server/native-health-reads';

/**
 * GET /api/native/health/training — the year's outings taken together: this
 * year beside last, the sports, what goes with a quick one and where the year
 * is on course to end. The outings themselves are `…/activities`.
 */
export const GET: RequestHandler = withDevice(({ url }) => answerWithRead('/api/trails/training', url, 'No training.'));
