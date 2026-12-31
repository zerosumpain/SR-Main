import { json } from '@sveltejs/kit';
import type { RequestHandler } from './$types';
import { withDevice } from '$lib/server/native-handler';
import { answerWithWrite, isGoalId } from '$lib/server/native-health-coach';

/** PATCH /api/native/health/goals/<id> — mark it done, drop it, pick it up again, or change it. */
export const PATCH: RequestHandler = withDevice(({ request, params }) =>
  isGoalId(params.id) ? answerWithWrite(request, 'PATCH', `/api/health/goals/${params.id}`) : json({ error: 'That goal isn’t there any more.' }, { status: 404 }),
);
