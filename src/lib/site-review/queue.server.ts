// src/lib/site-review/queue.server.ts
//
// The Claude Code queue's reads and writes. It is a view of the improvement
// backlog, not a second list: an item is in the queue when he accepted it, it is
// open, and it needs code. OWNER DATA.

import { createHash } from 'node:crypto';
import { gte } from 'drizzle-orm';
import { db } from '$lib/db';
import { releases } from '$lib/db/schema';
import { repositoryOnGitHub } from '$lib/github/pull-desk.server';
import { repositoryNames } from '$lib/releases/private-footprint.server';
import { routeOwner } from '$lib/jkai/development-brief';
import { createBacklogItem, getBacklogItem, isOwnerAccepted, listBacklog, removeBacklogItem, setHandoff, updateBacklogItem } from '$lib/selfimprove/backlog';
import { slugifyIdea, type BacklogItemData } from '$lib/selfimprove/types';
import { askProblem, askTitle } from './ask';
import { namedRepository, placeText } from './asks';
import { STATE_LABEL, answerHandoff, canStart, changeHandoff, shippedAt, startNow, startHandoff, weekOf, type ChangeResult, type Handoff, type HandoffChange, type ShippedPr } from '$lib/selfimprove/handoff';
import { surfaces } from './surfaces.server';

/** Kinds that need somebody to write code. A watch is set up by itself. */
const CODE_KINDS: ReadonlyArray<BacklogItemData['kind']> = ['feature', 'tool', 'source'];

export interface QueueItem {
  slug: string;
  title: string;
  detail: string;
  acceptedAt: string;
  handoff: Handoff;
  /** What a build must have to be right, from the accepted brief. */
  criteria: string[];
  notes: string[];
}

/** Where an item accepted before the queue belongs, from its own words. */
export function guessHandoff(item: Pick<BacklogItemData, 'title' | 'detail' | 'grooming' | 'createdAt'>): Handoff {
  const g = (item.grooming ?? {}) as { lane?: { repo?: string }; acceptedAt?: string; targetRoutes?: string[] };
  const route = (g.targetRoutes ?? [])[0] ?? /(^|\s)(\/[a-z][\w/-]+)/.exec(item.detail ?? '')?.[2] ?? null;
  const said = `${item.title}. ${item.detail ?? ''}`;
  const place = placeText(said, surfaces());
  const repo = g.lane?.repo?.split('/').pop() ?? namedRepository(said, repositoryNames()) ?? (route ? routeOwner(route)?.repo.split('/').pop() : undefined) ?? place?.repo ?? 'SR-Main';
  return startHandoff({ repo, at: g.acceptedAt ?? item.createdAt, page: route, surfaceId: place?.id ?? null, note: 'Accepted before the queue existed. The repository is a guess: check it first.' });
}

/** Removing, parking or folding an item takes it out of the queue, wherever it had got to. */
const inQueue = (i: BacklogItemData): boolean => isOwnerAccepted(i) && !i.commissionId && CODE_KINDS.includes(i.kind) && !i.removedAt && (i.status === 'open' || i.handoff?.state === 'live');

function toItem(i: BacklogItemData): QueueItem {
  const g = (i.grooming ?? {}) as { acceptedAt?: string; acceptanceCriteria?: string[] };
  return { slug: i.slug, title: i.title, detail: i.detail ?? '', acceptedAt: g.acceptedAt ?? i.createdAt, handoff: i.handoff ?? guessHandoff(i), criteria: g.acceptanceCriteria ?? [], notes: (i.notes ?? []).map((n) => n.text).slice(-5) };
}

const ORDER: Record<Handoff['state'], number> = { ready: 0, building: 1, queued: 2, live: 3 };

/** The queue, furthest on first, then oldest yes first. */
export async function loadQueue(opts: { live?: boolean } = {}): Promise<QueueItem[]> {
  const items = (await listBacklog(undefined, { strict: true })).filter(inQueue).map(toItem);
  return items.filter((i) => opts.live || i.handoff.state !== 'live').sort((a, b) => ORDER[a.handoff.state] - ORDER[b.handoff.state] || a.acceptedAt.localeCompare(b.acceptedAt));
}

export async function queueItem(slug: string): Promise<QueueItem | null> {
  return (await loadQueue({ live: true })).find((i) => i.slug === slug) ?? null;
}

export async function moveItem(slug: string, change: HandoffChange, now = new Date()): Promise<ChangeResult> {
  const item = await queueItem(slug);
  if (!item) return { ok: false, reason: 'There is no accepted item by that name.' };
  // Any repository of his will do, with a page on the site or without: GitHub is the list.
  if (change.repo && !surfaces().some((s) => s.repo === change.repo)) {
    const repo = await repositoryOnGitHub(change.repo);
    if (!repo) return { ok: false, reason: `GitHub has no open repository of yours called ${change.repo}.` };
    change = { ...change, repo };
  }
  const res = changeHandoff(item.handoff, change, now);
  if (res.ok) await setHandoff(slug, res.handoff);
  return res;
}

/** His answer to something ready to test, from /releases/work or his phone. */
export async function answerItem(slug: string, answer: Parameters<typeof answerHandoff>[1], now = new Date()): Promise<ChangeResult> {
  const item = await queueItem(slug);
  if (!item) return { ok: false, reason: 'There is no accepted item by that name.' };
  const res = answerHandoff(item.handoff, answer, now);
  if (res.ok) await setHandoff(slug, res.handoff);
  return res;
}

/** Start one now: the worker on the home server looks every minute. */
export async function startItem(slug: string, now = new Date()): Promise<ChangeResult> {
  const item = await queueItem(slug);
  if (!item) return { ok: false, reason: 'It is no longer in the queue.' };
  const res = startNow(item.handoff, now);
  if (res.ok) await setHandoff(slug, res.handoff);
  return res;
}

/** He changed his mind before anybody took it. Once it is being built, sending it back is the way. */
export async function dropItem(slug: string): Promise<{ ok: true } | { ok: false; reason: string }> {
  const item = await queueItem(slug);
  if (!item) return { ok: false, reason: 'It is no longer in the queue.' };
  if (item.handoff.state !== 'queued') return { ok: false, reason: `It is ${STATE_LABEL[item.handoff.state].toLowerCase()}, so it cannot be taken out of line.` };
  await removeBacklogItem(slug);
  return { ok: true };
}

export interface SiteBuild {
  repo: string;
  page: string;
  surfaceId: string | null;
  size: string;
  brief: string;
  measure: Handoff['measure'];
  smallest: string;
}

/** His yes to a site idea. The idea is a whole brief already, so nothing is drafted again. */
export async function queueIdea(input: { title: string; site: SiteBuild; noteId: string }, now = new Date()): Promise<{ slug: string } | { reason: string }> {
  const { title, site } = input;
  try {
    const item = await createBacklogItem({
      title,
      detail: site.brief,
      kind: 'feature',
      priority: 2,
      grooming: { problem: site.brief, outcome: title, acceptanceCriteria: [site.smallest], effort: site.size, lane: { lane: site.repo === 'SR-Main' ? 'site' : 'other-repo', reason: 'From the site review.', repo: `zerosumpain/${site.repo}` } },
      handoff: startHandoff({ repo: site.repo, at: now.toISOString(), page: site.page, surfaceId: site.surfaceId, size: site.size, measure: site.measure, noteId: input.noteId }),
    });
    return { slug: item.slug };
  } catch (err) {
    return { reason: err instanceof Error ? err.message : 'It could not be queued.' };
  }
}

/** His yes to something already on the backlog. Its own words are the brief, unless one was written. */
export async function acceptIdea(slug: string, now = new Date()): Promise<{ ok: true; repo: string | null; ahead: number } | { ok: false; reason: string }> {
  const item = await getBacklogItem(slug);
  if (!item || item.status !== 'open' || item.commissionId || item.removedAt) return { ok: false, reason: 'It is not waiting for an answer any more.' };
  if (isOwnerAccepted(item)) return { ok: false, reason: 'It is in the queue already.' };
  const ahead = (await loadQueue()).filter((i) => i.handoff.state === 'queued').length;
  const { title, detail, kind, priority } = item;
  const accepted = await updateBacklogItem(slug, { title, detail, kind, priority, grooming: item.grooming ?? { problem: detail || title, outcome: title, acceptanceCriteria: [] } });
  // A watch is set up by itself, so it never reaches Claude Code.
  if (!CODE_KINDS.includes(kind)) return { ok: true, repo: null, ahead };
  const handoff = { ...guessHandoff(accepted), at: now.toISOString(), note: 'The repository is a guess: check it first.' };
  await setHandoff(slug, handoff);
  return { ok: true, repo: handoff.repo, ahead };
}

/** Where his own ask would land, before it is filed: for the card, and for filing it. */
export async function placeAnAsk(text: string): Promise<{ handoff: Handoff; ahead: number }> {
  const handoff = guessHandoff({ title: askTitle(text), detail: text, createdAt: new Date().toISOString() });
  return { handoff, ahead: (await loadQueue()).filter((i) => i.handoff.state === 'queued').length };
}

/** `started`: he asked for it now, and the worker can build there. */
export type Asked = { ok: true; slug: string; title: string; repo: string; ahead: number; already: boolean; started: boolean } | { ok: false; reason: string };

/**
 * Something he asked for himself. Writing it down is the yes, so it goes
 * straight in line. The same ask twice is one item; one that is finished with
 * does not stop him asking again.
 */
export async function askFor(input: { text: string; from: string; criteria?: string[]; title?: string; at?: { repo: string; page: string }; start?: boolean }, now = new Date()): Promise<Asked> {
  const text = input.text.trim();
  const problem = askProblem(text);
  if (problem) return { ok: false, reason: problem };
  const title = askTitle(input.title ?? text);
  const placed = await placeAnAsk(text);
  const { ahead } = placed;
  const handoff = input.at ? { ...placed.handoff, ...input.at } : placed.handoff;
  const same = (await loadQueue()).find((i) => i.detail.trim() === text);
  if (same) {
    const started = !!same.handoff.startAt || (!!input.start && canStart(same.handoff) && (await startItem(same.slug, now)).ok);
    return { ok: true, slug: same.slug, title: same.title, repo: same.handoff.repo, ahead, already: true, started };
  }
  // Another idea may have the name: one that is live, one he turned down, or a different ask that begins the same way.
  const plain = slugifyIdea(title);
  const slug = (await getBacklogItem(plain)) ? `${plain.slice(0, 55)}-${createHash('sha256').update(`${text}\n${now.toISOString()}`).digest('hex').slice(0, 8)}` : plain;
  const { repo } = handoff;
  const started = !!input.start && canStart(handoff);
  const item = await createBacklogItem({
    slug,
    title,
    detail: text,
    kind: 'feature',
    priority: 2,
    grooming: { problem: text, outcome: title, acceptanceCriteria: input.criteria ?? [], lane: { lane: repo === 'SR-Main' ? 'site' : 'other-repo', reason: input.at ? 'Said by what asked.' : 'Going by the words he used.', repo: `zerosumpain/${repo}` } },
    handoff: { ...handoff, at: now.toISOString(), note: `Asked for ${input.from}.${input.at ? '' : ' The repository is a guess: check it first.'}`, startAt: started ? now.toISOString() : null },
  });
  return { ok: true, slug: item.slug, title, repo, ahead, already: false, started };
}

/** What became of earlier ideas since a date, a line each: for the Sunday summary. */
export async function siteNews(since: Date): Promise<string[]> {
  return weekOf(await loadQueue({ live: true }), since);
}

/** Mark live whatever the release log says has shipped. Code only; returns the titles. */
export async function noticeShipped(now = new Date()): Promise<string[]> {
  const waiting = (await loadQueue()).filter((i) => i.handoff.prUrl);
  if (!waiting.length) return [];
  const rows = await db.select({ repo: releases.repo, at: releases.deployedAt, stats: releases.stats }).from(releases).where(gte(releases.deployedAt, new Date(now.getTime() - 60 * 86_400_000)));
  const shipped: ShippedPr[] = rows.flatMap((r) => (((r.stats as { prs?: unknown[] } | null)?.prs ?? []) as unknown[]).map((n) => ({ repo: r.repo.split('/').pop()!, number: Number(n), at: r.at.toISOString() })));
  const out: string[] = [];
  for (const i of waiting) {
    const at = shippedAt(i.handoff, shipped);
    if (!at) continue;
    await setHandoff(i.slug, { ...i.handoff, state: 'live', at, liveAt: at });
    out.push(i.title);
  }
  return out;
}
