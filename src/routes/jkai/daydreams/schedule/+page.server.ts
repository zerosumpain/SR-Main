import type { PageServerLoad } from './$types';
import { errMsg } from '$lib/daydream/types';
import { plainError } from '$lib/daydream/plain-error';
import { loadSchedule } from '$lib/daydream/schedule.server';

// Owner-gated by hooks (the whole /jkai area is owner-only). Only reads.
export const load: PageServerLoad = async () => {
  try {
    return { schedule: await loadSchedule(), error: null as string | null };
  } catch (err) {
    console.error('[daydream] schedule not loaded:', errMsg(err));
    return { schedule: null, error: plainError(err) };
  }
};
