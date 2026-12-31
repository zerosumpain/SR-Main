import type { RequestHandler } from './$types';
import { withDevice } from '$lib/server/native-handler';
import { answerWithWrite } from '$lib/server/native-health-coach';

/** POST /api/native/health/coach/profile — what there is to lift, what to leave out, and a doctor's word. */
export const POST: RequestHandler = withDevice(({ request }) => answerWithWrite(request, 'POST', '/api/health/coach/profile'));
