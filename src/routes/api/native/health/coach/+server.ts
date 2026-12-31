import type { RequestHandler } from './$types';
import { withDevice } from '$lib/server/native-handler';
import { answerWithRead } from '$lib/server/native-health-reads';

/** GET /api/native/health/coach — what to do today, why, and the verdict on what was done. */
export const GET: RequestHandler = withDevice(({ url }) => answerWithRead('/api/health/coach', url, 'No coach yet.'));
