import type { PageServerLoad } from './$types';
import { errMsg } from '$lib/daydream/types';
import { loadBriefingDashboard } from '$lib/briefing/dashboard.server';
import { dayBrief } from '$lib/today/brief.server';
import { londonDay } from '$lib/today/needs-state';

// The briefing is an independently useful surface: its profile and source
// configuration must render even when the daydream ledger cannot be read.
export const load: PageServerLoad = async () => {
  const now = new Date();
  const [briefing, today] = await Promise.all([
    loadBriefingDashboard().catch((err) => {
      console.error('[daydream] briefing load failed:', errMsg(err));
      return null;
    }),
    dayBrief(londonDay(now), now).catch((err) => {
      console.error('[daydream] today’s brief not read:', errMsg(err));
      return null;
    }),
  ]);
  return { briefing, today };
};
