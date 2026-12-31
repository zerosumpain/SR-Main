import type { RequestHandler } from './$types';
import { withDevice } from '$lib/server/native-handler';
import { answerWithWrite } from '$lib/server/native-health-coach';

/** POST /api/native/health/goals/try — whether a goal would work. Nothing is saved. */
export const POST: RequestHandler = withDevice(({ request }) => answerWithWrite(request, 'POST', '/api/health/goals/try'));
