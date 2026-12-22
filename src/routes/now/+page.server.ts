import { SOURCE_FOOTPRINT } from 'virtual:sr-source-footprint';
import { getReleaseShowcase } from '$lib/releases/public';
import { loadShowcase } from '$lib/landing/showcase.server';
import { stepsToday } from '$lib/landing/steps-today.server';
import { fillDays } from '$lib/now/now';
import { loadNow } from '$lib/now/now.server';
import { localToday } from '$lib/constants/health-day';
import type { WildmindShowcase } from '$lib/landing/wildmind';
import { nowVitals, type NowVitals } from '$lib/now/vitals';
import type { PageServerLoad } from './$types';

const HEAD_START_MS = 400;

function valley(w: WildmindShowcase | null | undefined) {
  if (!w || w.state === 'offline' || w.day === null) return null;
  return { day: w.day, generation: w.generation, invented: w.invented, places: w.placesFound };
}

// Public. Every read is memoised and timeboxed in its own module, and each
// can fail on its own: the page prints a dash for that figure and carries on.
export const load: PageServerLoad = async ({ fetch, setHeaders }) => {
  setHeaders({ 'cache-control': 'private, no-cache' });
  // An outside weather service: streamed, so it never holds up the page.
  // It gets a short head start, so a quick answer is in the HTML for a reader
  // without JavaScript; `vitalsNow` is undefined when it was not that quick.
  const vitals: Promise<NowVitals | null> = fetch('/api/vitals/state').then(async (r) => (r.ok ? nowVitals(await r.json()) : null)).catch(() => null);
  const [vitalsNow, figures, showcase, releases, steps] = await Promise.all([
    Promise.race([vitals, new Promise<undefined>((done) => setTimeout(done, HEAD_START_MS))]),
    loadNow(),
    loadShowcase().catch(() => null),
    getReleaseShowcase(90).catch(() => null),
    stepsToday().catch(() => null),
  ]);
  const today = localToday();
  const dream = showcase?.daydream;
  // Everything returned here is public, printed or not: only what a poster says goes in.
  return {
    figures,
    vitals,
    vitalsNow,
    steps: steps?.total ?? null,
    health: showcase && { km: showcase.health.kmYear, steps: showcase.health.stepsYear },
    daydream: dream ? { questions: dream.week?.questions ?? null, worth: dream.impact?.hitRate ?? null, rated: dream.impact?.rated ?? 0, cadence: dream.rules.cadenceMinutes, window: dream.rules.windowDays } : null,
    // The valley's own days, never a clock time; nothing at all while it is quiet.
    valley: valley(showcase?.wildmind),
    testLines: SOURCE_FOOTPRINT.categories.tests.lines || null,
    // No releases on record means the record isn't answering, not that there were none.
    releases: releases?.totals.releases ? {
      total: releases.totals.releases,
      lines: releases.totals.insertions,
      days: fillDays(releases.localCadence, today, 28),
    } : null,
  };
};
