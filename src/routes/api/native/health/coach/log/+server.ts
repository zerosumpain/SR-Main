import type { RequestHandler } from './$types';
import { withDevice } from '$lib/server/native-handler';
import { answerWithWrite } from '$lib/server/native-health-coach';

/**
 * POST /api/native/health/coach/log — how he feels, how an outing went, or strength done.
 * Safe to send twice: a day, a kind and an outing are one row in Health.
 */
export const POST: RequestHandler = withDevice(({ request }) => answerWithWrite(request, 'POST', '/api/health/coach/log'));
