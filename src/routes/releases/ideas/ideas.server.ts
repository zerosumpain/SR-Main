/**
 * Every idea waiting for his answer, wherever it came from, as the rows the desk
 * draws. OWNER DATA. It sits with its route because it joins $lib/today's choice
 * of ideas with $lib/site-review's, and neither may read the other's.
 */
import { ideaHref } from '$lib/daydream/idea-href';
import { noteHref } from '$lib/daydream/think/notes';
import { suggestedWork, type Work } from '$lib/releases/desk';
import { MAX_ATTEMPTS, listBacklog } from '$lib/selfimprove/backlog';
import { SOURCE_LABEL } from '$lib/selfimprove/intake';
import type { BacklogItemData } from '$lib/selfimprove/types';
import { guessHandoff } from '$lib/site-review/queue.server';
import { openSiteIdeas } from '$lib/site-review/review.server';
import { bestIdeas } from '$lib/today/waiting';

const SHOWN = 20;

export const suggestedItem = (i: BacklogItemData): Work =>
  suggestedWork({
    id: `item:${i.slug}`, title: i.title, detail: i.detail ?? '', at: i.createdAt, home: ideaHref(i.slug),
    from: SOURCE_LABEL[i.source ?? 'unattributed'], repo: i.kind === 'watch' ? '' : guessHandoff(i).repo, mustHave: i.grooming?.acceptanceCriteria ?? [],
  });

/** `more`: how many weaker ones are behind these. */
export async function loadSuggested(): Promise<{ work: Work[]; more: number }> {
  const [review, backlog] = await Promise.all([openSiteIdeas(), listBacklog(undefined, { strict: true })]);
  const { ideas, more } = bestIdeas(backlog, MAX_ATTEMPTS, SHOWN);
  return {
    work: [
      ...review.map((r) => suggestedWork({ id: `note:${r.id}`, title: r.title, detail: r.detail, at: r.at, home: noteHref(r.id), from: 'From the daily review', repo: r.repo, measure: r.measure, mustHave: [r.change, `Start with this: ${r.smallest}`] })),
      ...ideas.map(suggestedItem),
    ],
    more,
  };
}
