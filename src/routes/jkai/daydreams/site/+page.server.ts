import type { PageServerLoad } from './$types';
import { errMsg } from '$lib/daydream/types';
import { plainError } from '$lib/daydream/plain-error';
import { noteHref } from '$lib/daydream/think/notes';
import { loadQueue } from '$lib/site-review/queue.server';
import { ideaAnswers, loadReviewState } from '$lib/site-review/review.server';
import { nextUnit } from '$lib/site-review/signals';
import { loadSiteState } from '$lib/site-review/signals.server';
import { surfaces } from '$lib/site-review/surfaces.server';
import { findings, lineOf, reviewDays, shortDay, streetOf, suggestions, surfaceRows } from '$lib/site-review/view';

// Owner-gated by hooks (the whole /jkai area is owner-only).
//
// The counting takes a few seconds, so it streams: his ideas and what became of
// them are on the page at once.
export const load: PageServerLoad = async () => {
  const now = new Date();
  const read = async <T>(what: string, load: () => Promise<T>): Promise<{ value: T | null; error: string | null }> => {
    try {
      return { value: await load(), error: null };
    } catch (err) {
      console.error(`[site-review] ${what} not read:`, errMsg(err));
      return { value: null, error: plainError(err) };
    }
  };
  const [queue, state, answers] = await Promise.all([read('queue', () => loadQueue({ live: true })), read('reviews', loadReviewState), read('answers', () => ideaAnswers(now))]);

  const survey = read('survey', async () => {
    const site = await loadSiteState(now);
    const rows = surfaceRows(site.surfaces, site.states);
    return {
      street: streetOf(site.surfaces, site.states, site.missing),
      rows,
      found: findings(rows),
      asks: rows.reduce((n, r) => n + r.asks, 0) + site.unplaced.asks,
      missing: site.missing,
      next: nextUnit(site.units, state.value?.last ?? {}, now)?.title ?? null,
    };
  });

  const runs = state.value?.runs ?? [];
  return {
    counts: Object.fromEntries((['page', 'project', 'integration', 'phone'] as const).map((k) => [k, surfaces().filter((s) => s.kind === k).length])) as Record<'page' | 'project' | 'integration' | 'phone', number>,
    queue: { error: queue.error, items: lineOf(queue.value ?? []) },
    reviews: {
      error: state.error,
      ran: runs.length > 0,
      days: reviewDays(runs, now),
      through: suggestions(runs, answers.value?.by ?? {}, noteHref),
      log: runs.slice(0, 30).map((r) => ({ at: r.at, when: shortDay(r.at), title: r.title, nothing: r.nothing, error: r.error, ideas: r.ideas.map((i) => ({ title: i.title, shown: i.shown, why: i.why })) })),
    },
    answers: answers.value && { shown: answers.value.shown, yes: answers.value.yes, no: answers.value.no },
    survey,
  };
};
