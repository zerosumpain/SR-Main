import type { RequestHandler } from './$types';
import { withDevice } from '$lib/server/native-handler';
import { answerWithRead } from '$lib/server/native-health-reads';

/**
 * GET /api/native/health/measures — where every measure stands and is heading,
 * and the web of what goes with what: the phone's Insights.
 */
export const GET: RequestHandler = withDevice(({ url }) => answerWithRead('/api/health/measures', url, 'No measures.'));
