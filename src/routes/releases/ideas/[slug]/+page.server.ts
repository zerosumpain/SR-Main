import { error, redirect } from '@sveltejs/kit';
import { ideaHref } from '$lib/daydream/idea-href';
import { noteHref } from '$lib/daydream/think/notes';
import { isOwnerRequest } from '$lib/server/owner';
import { MAX_ATTEMPTS, getBacklogItem, isOwnerAccepted } from '$lib/selfimprove/backlog';
import { SOURCE_LABEL } from '$lib/selfimprove/intake';
import { queueItem } from '$lib/site-review/queue.server';
import { lineItem, shortDay } from '$lib/site-review/view';
import { loadDesk } from '../../work/desk.server';
import { suggestedItem } from '../ideas.server';
import type { PageServerLoad } from './$types';

/** One idea, from whoever suggested it to whether it worked. Owner only, locked twice like /releases/work. */
export const load: PageServerLoad = async (event) => {
  if (!(await isOwnerRequest(event))) throw error(404, 'Not found');
  event.depends('releases:desk');
  const { slug } = event.params;
  const item = await getBacklogItem(slug);
  if (!item) {
    // A double-check has a name like an idea's and no idea behind it: the phone links to it here.
    const note = /^daydream-([0-9a-f-]{36})-[0-9a-f]{12}$/.exec(slug)?.[1];
    if (note) throw redirect(307, noteHref(note));
    throw error(404, 'There is no idea by that name.');
  }
  if (item.commissionId) throw redirect(307, `/jkai/daydreams?commission=${encodeURIComponent(item.commissionId)}`);
  if (item.foldedInto && item.foldedInto !== slug) throw redirect(307, ideaHref(item.foldedInto));

  const queued = await queueItem(slug);
  const desk = queued && queued.handoff.state !== 'live' ? await loadDesk() : null;
  const home = ideaHref(slug);
  const line = queued && lineItem(queued);
  const waiting = !queued && item.status === 'open' && !isOwnerAccepted(item) && !item.buildRef && item.attempts < MAX_ATTEMPTS && item.kind !== 'engine';
  const gone = desk?.gone.find((g) => g.home === home);
  const [first, ...again] = item.citations ?? [];
  return {
    now: new Date().toISOString(),
    slug,
    title: item.title,
    detail: item.detail ?? '',
    mustHave: item.grooming?.acceptanceCriteria ?? [],
    line,
    where:
      gone ? 'Merged, and not seen live yet.'
      : line ? line.where
      : waiting ? 'Waiting for your answer.'
      : item.status === 'shipped' ? `Live since ${shortDay(item.settledAt ?? item.updatedAt)}.`
      : item.status === 'open' ? 'Accepted. It is set up overnight, not built.'
      : `You said no${item.settledAt ? ` on ${shortDay(item.settledAt)}` : ''}.`,
    work: waiting ? suggestedItem(item) : (desk?.work.find((w) => w.home === home) ?? null),
    pr: queued?.handoff.prUrl ?? item.prUrl ?? null,
    from: [`${SOURCE_LABEL[item.source ?? 'unattributed']}, ${shortDay(item.createdAt)}.`, ...(first && again.length ? [`It has come up ${again.length + 1} times.`] : [])].join(' '),
    note: queued?.handoff.noteId ? noteHref(queued.handoff.noteId) : null,
    notes: (item.notes ?? []).map((n) => ({ id: n.id, text: n.text, when: shortDay(n.at), mine: n.author === 'owner' })),
    /** Nothing more is coming, so a word to the builder would go nowhere. */
    open: item.status === 'open' && queued?.handoff.state !== 'live',
    missing: desk?.missing ?? [],
  };
};
