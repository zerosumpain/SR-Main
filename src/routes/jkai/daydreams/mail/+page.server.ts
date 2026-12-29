import { fail } from '@sveltejs/kit';
import type { Actions, PageServerLoad } from './$types';
import { errMsg } from '$lib/daydream/types';
import { plainError } from '$lib/daydream/plain-error';
import { mailRoomData, travelRoomData } from '$lib/daydream/mail-room.server';
import { mailInsights } from '$lib/daydream/mail-insights.server';
import { setSetting } from '$lib/server/models/settings';

// Owner-gated by hooks (the whole /jkai area is owner-only).
export const load: PageServerLoad = async ({ url }) => {
  // Three views of one room. Only the one asked for is queried.
  const asked = url.searchParams.get('view');
  const view = asked === 'insights' || asked === 'travel' ? asked : ('room' as const);
  const none = { view, room: null, insights: null, travel: null, error: null as string | null };
  try {
    const now = new Date();
    if (view === 'insights') return { ...none, insights: await mailInsights(now) };
    if (view === 'travel') return { ...none, travel: await travelRoomData(now) };
    return { ...none, room: await mailRoomData(now) };
  } catch (err) {
    console.error('[daydream] mail room load failed:', errMsg(err));
    return { ...none, error: plainError(err) };
  }
};

export const actions: Actions = {
  // SR-Jkai-Core's maintenance process polls this key and runs an intake and
  // reading pass when it is newer than its last run (`intel/source-backlog.ts`).
  run: async () => {
    try {
      await setSetting('backlog.run_requested', { at: new Date().toISOString() });
      return { requested: true };
    } catch (err) {
      console.error('[daydream] mail read not requested:', errMsg(err));
      return fail(500, { error: plainError(err) });
    }
  },
};
