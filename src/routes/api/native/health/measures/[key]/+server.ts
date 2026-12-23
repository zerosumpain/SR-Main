import type { RequestHandler } from './$types';
import { json } from '@sveltejs/kit';
import { withDevice } from '$lib/server/native-handler';
import { answerWithRead, isMeasure } from '$lib/server/native-health-reads';

/**
 * GET /api/native/health/measures/[key] — one measure all the way through
 * (`recovery`, `hrv`, `sleep`, …): lately, the long view, what goes with it and
 * what is ahead.
 */
export const GET: RequestHandler = withDevice(({ params, url }) =>
  isMeasure(params.key)
    ? answerWithRead(`/api/health/measures/${params.key}`, url, 'No such measure.')
    : json({ error: 'No such measure.' }, { status: 404 }),
);
