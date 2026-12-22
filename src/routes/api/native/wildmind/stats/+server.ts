import type { RequestHandler } from './$types';
import { withDevice } from '$lib/server/native-handler';
import { StatsSchema } from '$lib/wildmind/owner';
import { readOwner } from '$lib/wildmind/owner.server';

/**
 * GET /api/native/wildmind/stats — how the two of them are: vitals and what
 * each is doing, days of food, water and firewood left with the last
 * fortnight, today and this life's totals, trends over the life, and every
 * life before it with how it ended. Owner only, and owner-only prose (see
 * $lib/wildmind/owner).
 *
 * `{ state: 'offline' }` (200) when the lane is closed, Wildmind does not
 * answer, or the valley is too old to have it.
 */
export const GET: RequestHandler = withDevice(async () => readOwner('stats', new URLSearchParams(), StatsSchema));
