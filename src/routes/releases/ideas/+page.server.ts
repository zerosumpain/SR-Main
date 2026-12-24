import { error } from '@sveltejs/kit';
import { errMsg } from '$lib/daydream/types';
import { plainError } from '$lib/daydream/plain-error';
import { isOwnerRequest } from '$lib/server/owner';
import { ideaAnswers, loadReviewState } from '$lib/site-review/review.server';
import { nextUnit } from '$lib/site-review/signals';
import { loadSiteState } from '$lib/site-review/signals.server';
import { surfaces } from '$lib/site-review/surfaces.server';
import { findings, reviewDays, shortDay, streetOf, surfaceRows } from '$lib/site-review/view';
import { loadSuggested } from './ideas.server';
import type { PageServerLoad } from './$types';

/**
 * What might be done to the site: every idea waiting for his answer, then what
 * the daily review looked at. Owner only, locked twice like /releases/work.
 *
 * The counting takes a few seconds, so it streams: the ideas are there at once.
 */
export const load: PageServerLoad = async (event) => {
  if (!(await isOwnerRequest(event))) throw error(404, 'Not found');
  event.depends('releases:desk');
  const now = new Date();
  const read = async <T>(what: string, load: () => Promise<T>): Promise<{ value: T | null; error: string | null }> => {
    try {
      return { value: await load(), error: null };
    } catch (err) {
      console.error(`[ideas] ${what} not read:`, errMsg(err));
      return { value: null, error: plainError(err) };
    }
  };
  const [suggested, state, answers] = await Promise.all([read('ideas', loadSuggested), read('reviews', loadReviewState), read('answers', () => ideaAnswers(now))]);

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
    now: now.toISOString(),
    suggested: { work: suggested.value?.work ?? [], more: suggested.value?.more ?? 0, error: suggested.error },
    places: Object.fromEntries((['page', 'project', 'integration', 'phone'] as const).map((k) => [k, surfaces().filter((s) => s.kind === k).length])) as Record<'page' | 'project' | 'integration' | 'phone', number>,
    reviews: {
      error: state.error,
      ran: runs.length > 0,
      days: reviewDays(runs, now),
      log: runs.slice(0, 30).map((r) => ({ at: r.at, when: shortDay(r.at), title: r.title, nothing: r.nothing, error: r.error, ideas: r.ideas.map((i) => ({ title: i.title, shown: i.shown, why: i.why, answer: (i.noteId && answers.value?.by[i.noteId]) || null })) })),
    },
    answers: answers.value && { yes: answers.value.yes, no: answers.value.no },
    survey,
  };
};
