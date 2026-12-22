import { SOURCE_FOOTPRINT } from 'virtual:sr-source-footprint';
import { getReleaseShowcase } from '$lib/releases/public';
import { loadShowcase } from '$lib/landing/showcase.server';
import { ramblerDay } from '$lib/landing/ramblers/day.server';
import { NO_DAY } from '$lib/landing/ramblers/day';
import { stepsToday } from '$lib/landing/steps-today.server';
import { getAllPosts } from '$lib/blog';
import { isOwnerRequest } from '$lib/server/owner';
import { getLandingTagline } from '$lib/server/landing-tagline';
import { fillDays, type NowFigures } from '$lib/now/now';
import { loadNow } from '$lib/now/now.server';
import { nowVitals, type NowVitals } from '$lib/now/vitals';
import { localToday } from '$lib/constants/health-day';
import type { WildmindShowcase } from '$lib/landing/wildmind';
import { DESK_COOKIE, deskInTime } from '$lib/today/desk';
import type { PageServerLoad } from './$types';

const HEAD_START_MS = 400;
/**
 * Every source of the figures has a shorter limit of its own, so this only runs
 * out when something is stuck. The browser then asks for them (+page.svelte).
 */
const GIVE_UP_MS = 2000;

const after = <T>(ms: number, v: T) => new Promise<T>((done) => setTimeout(done, ms, v).unref?.());
const noFigures = (): NowFigures => ({ at: new Date().toISOString(), site: { here: null, day: null, month: null, daily: [], top: [] }, machines: null, news: null, built: null });

/** Never the whole of it: the rest is a map of the valley and everybody in it. */
function valley(w: WildmindShowcase | null | undefined) {
  if (!w || w.state === 'offline' || w.day === null) return null;
  return { day: w.day, generation: w.generation, invented: w.invented, places: w.placesFound };
}

/** What only the owner is sent. Nothing in here is imported, let alone read, for anybody else. */
async function forOwner(desk: Parameters<typeof deskInTime>[0], folded: boolean) {
  const [syncAttention, mergeablePrs] = await Promise.all([
    // Stored state only: five indexed local reads, and nobody else's server is asked.
    import('$lib/connectors/summary').then((m) => m.syncAttentionSummary()).catch(() => null),
    // From its cache. Only a cold one waits, and only for about 900ms.
    import('$lib/github/open-prs').then((m) => m.mergeablePrSummary()).catch(() => null),
  ]);
  // The desk has had as long as the rest of the page to read. If it is still not
  // ready the page goes without it and it streams in behind.
  return { syncAttention, mergeablePrs, desk: { ...(await deskInTime(desk)), folded } };
}
async function readDesk() {
  const [m, cards] = await Promise.all([import('$lib/today/desk.server'), import('$lib/projects/owner-cards.server')]);
  return m.loadDesk({ cards: cards.OWNER_ONLY_CARDS });
}

// Public. Every read is memoised and timeboxed in its own module, and each can
// fail on its own: the page prints a dash for that figure and carries on.
export const load: PageServerLoad = async ({ fetch, locals, getClientAddress, cookies, setHeaders }) => {
  // His notes and what his workflows did. Asked for here so it reads alongside
  // the page, but only once the request is known to be his.
  const ownerCheck = isOwnerRequest({ locals, getClientAddress }).catch(() => false);
  const desk = ownerCheck
    .then((owner) => (owner ? readDesk() : null))
    .catch((err) => {
      console.error('[desk] not read', err);
      return null;
    });
  // An outside weather service: streamed, so it never holds up the page. It gets
  // a short head start, so a quick answer is in the HTML for a reader without
  // JavaScript; `vitalsNow` is undefined when it was not that quick.
  const vitals: Promise<NowVitals | null> = fetch('/api/vitals/state').then(async (r) => (r.ok ? nowVitals(await r.json()) : null)).catch(() => null);

  // `private` keeps the page out of every shared cache and `no-cache` makes the
  // browser ask again, without costing a visitor the quick Back that `no-store`
  // would. The owner's copy carries his notes, so it is not kept at all: Back
  // after signing out must ask the server, not redraw the desk. A header can be
  // set only once, so this waits for the owner check (a session read).
  const isOwner = await ownerCheck;
  setHeaders({ 'cache-control': isOwner ? 'private, no-store' : 'private, no-cache' });

  // One reading for the rambler's mood and the showcase, which would otherwise read it again.
  const dayReading = ramblerDay().catch(() => NO_DAY);

  const [vitalsNow, figures, showcase, day, releases, steps, posts, tagline] = await Promise.all([
    Promise.race([vitals, after(HEAD_START_MS, undefined)]),
    Promise.race([loadNow().catch(() => null), after(GIVE_UP_MS, null)]),
    loadShowcase(new Date(), { day: dayReading }).catch(() => null),
    dayReading,
    getReleaseShowcase(90).catch(() => null),
    stepsToday().catch(() => null),
    // The two newest, for the way on. Fewer, or none, and the door says less.
    getAllPosts()
      .then((all) => all.slice(0, 2).map((p) => ({ slug: p.slug, title: p.title, publishedAt: p.publishedAt })))
      .catch(() => []),
    // The owner's line, from /admin/content/hero. Never throws: a database that cannot be read shows the default.
    getLandingTagline(),
  ]);
  const today = localToday();
  const dream = showcase?.daydream;
  // Everything returned here is public, printed or not: only what the page says goes in.
  return {
    ...(isOwner ? await forOwner(desk, cookies.get(DESK_COOKIE) === 'folded') : {}),
    tagline,
    figures: figures ?? noFigures(),
    // Not sent twice: only the one that is still on its way.
    vitals: vitalsNow === undefined ? vitals : null,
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
    posts,
    // Coarse flags for the rambler, never a total, a time or a place.
    day,
  };
};
