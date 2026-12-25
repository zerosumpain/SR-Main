import type { PageServerLoad } from './$types';
import { errMsg } from '$lib/daydream/types';
import { plainError } from '$lib/daydream/plain-error';
import { loadWorking } from '$lib/daydream/looks.server';

// Owner-gated by hooks (the whole /jkai area is owner-only). Only reads.
export const load: PageServerLoad = async () => {
  try {
    return { working: await loadWorking(), error: null as string | null };
  } catch (err) {
    console.error('[daydream] at work not loaded:', errMsg(err));
    return { working: null, error: plainError(err) };
  }
};
