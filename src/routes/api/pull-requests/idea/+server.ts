// POST /api/pull-requests/idea — his answer to something suggested for the site,
// from /releases/ideas.
//
//   { id, answer: 'yes' | 'no' | 'later', why? }
//   { id: 'item:<slug>', note: '…' }     a word for whoever builds it
//
// `id` is `item:<slug>` for one on the backlog, `note:<id>` for one from the daily
// review. Owner only, by the hook and again here, and deliberately NOT under
// /api/site-queue: Claude Code's door has no way to say yes for him.
import { json } from '@sveltejs/kit';
import { requireOwnerAction } from '$lib/server/owner-action';
import { addBacklogNote } from '$lib/selfimprove/backlog';
import { lineBehind } from '$lib/site-review/ask';
import { acceptIdea } from '$lib/site-review/queue.server';
import type { RequestHandler } from './$types';

type Said = { ok: true; message: string } | { ok: false; reason: string };
const ANSWERS = ['yes', 'no', 'later'] as const;
type Answer = (typeof ANSWERS)[number];

async function answerItem(slug: string, answer: Answer, why: string): Promise<Said> {
  if (answer === 'yes') {
    const res = await acceptIdea(slug);
    if (!res.ok) return res;
    return { ok: true, message: res.repo ? `In line for ${res.repo}, ${lineBehind(res.ahead)}. It is under On the way.` : 'Accepted. It is set up overnight.' };
  }
  // The same no and not now his phone gives.
  const { answerWaiting } = await import('$lib/today/waiting.server');
  const { status, body } = await answerWaiting({ id: `idea:${slug}`, op: answer, text: '', version: null });
  if (status !== 200) return { ok: false, reason: 'error' in body ? body.error : 'It could not be saved.' };
  if (answer === 'no' && why) await addBacklogNote(slug, why, 'owner');
  return { ok: true, message: answer === 'no' ? 'Turned down. It is not suggested again.' : 'Moved down the list.' };
}

async function answerNote(id: string, answer: Answer, why: string): Promise<Said> {
  if (answer === 'yes') {
    const [{ runSolution }, { backlogPorts }] = await Promise.all([import('$lib/daydream/act/solution.server'), import('$lib/site-review/backlog-ports.server')]);
    const res = await runSolution(id, backlogPorts);
    return res.ok ? { ok: true, message: `${res.message} It is under On the way.` } : res;
  }
  if (answer === 'later') {
    await (await import('$lib/daydream/reasons.server')).recordReason(id, 'not_now');
    return { ok: true, message: 'Put aside.' };
  }
  await (await import('$lib/daydream/thought-store')).recordFeedback(id, 'not_useful', why || undefined);
  return { ok: true, message: 'Turned down. The next review reads that.' };
}

export const POST: RequestHandler = async (event) => {
  await requireOwnerAction(event);
  const body = (await event.request.json().catch(() => null)) as Record<string, unknown> | null;
  const text = (k: string): string => (typeof body?.[k] === 'string' ? (body[k] as string).trim() : '');
  const [, kind, key] = /^(item|note):(.+)$/.exec(text('id')) ?? [];
  const answer = ANSWERS.find((a) => a === text('answer'));
  const note = text('note');
  if (!kind || (!answer && !(note && kind === 'item'))) return json({ ok: false, error: 'id, and an answer or a note, are required' }, { status: 400 });
  try {
    if (!answer) {
      await addBacklogNote(key, note, 'owner');
      return json({ ok: true, message: 'Saved. Whoever builds it reads that first.' });
    }
    const said = await (kind === 'item' ? answerItem : answerNote)(key, answer, text('why').slice(0, 300));
    return said.ok ? json(said) : json({ ok: false, error: said.reason }, { status: 409 });
  } catch (err) {
    console.error('[ideas] answer:', err instanceof Error ? err.message : err);
    return json({ ok: false, error: 'It could not be saved.' }, { status: 500 });
  }
};
