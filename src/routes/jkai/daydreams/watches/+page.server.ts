import type { PageServerLoad } from './$types';
import { plainError } from '$lib/daydream/plain-error';
import { errMsg } from '$lib/daydream/types';
import { listMonitors, type MonitorStatus } from '$lib/monitors/monitors.server';

// Owner-gated by hooks (the whole /jkai area is owner-only).
export const load: PageServerLoad = async () => {
  try {
    return { monitors: await listMonitors(), loadError: null as string | null };
  } catch (err) {
    console.error('[daydream] monitors load failed:', errMsg(err));
    return { monitors: [] as MonitorStatus[], loadError: plainError(err) };
  }
};
