import type { RequestHandler } from './$types';
import { withDevice } from '$lib/server/native-handler';
import { answerWithWrite } from '$lib/server/native-health-coach';
import { answerWithRead } from '$lib/server/native-health-reads';

/** GET /api/native/health/goals — each goal, what could be raced today and what is within reach. */
export const GET: RequestHandler = withDevice(({ url }) => answerWithRead('/api/health/goals/summary', url, 'No goals yet.'));

/** POST — set one. Health turns it down when there is not time for it, and says what would do. */
export const POST: RequestHandler = withDevice(({ request }) => answerWithWrite(request, 'POST', '/api/health/goals'));
