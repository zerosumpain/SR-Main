// src/lib/site-review/queue.server.ts
//
// The Claude Code queue's reads and writes. It is a view of the improvement
// backlog, not a second list: an item is in the queue when he accepted it, it is
// open, and it needs code. OWNER DATA.

import { gte } from 'drizzle-orm';
import { db } from '$lib/db';
import { releases } from '$lib/db/schema';
import { routeOwner } from '$lib/jkai/development-brief';
import { createBacklogItem, isOwnerAccepted, listBacklog, setHandoff } from '$lib/selfimprove/backlog';
import type { BacklogItemData } from '$lib/selfimprove/types';
import { placeText } from './asks';
import { answerHandoff, changeHandoff, shippedAt, startHandoff, weekOf, type ChangeResult, type Handoff, type HandoffChange, type ShippedPr } from '$lib/selfimprove/handoff';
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
  const place = placeText(`${item.title}. ${item.detail ?? ''}`, surfaces());
  const repo = g.lane?.repo?.split('/').pop() ?? (route ? routeOwner(route)?.repo.split('/').pop() : undefined) ?? place?.repo ?? 'SR-Main';
  return startHandoff({ repo, at: g.acceptedAt ?? item.createdAt, page: route, surfaceId: place?.id ?? null, note: 'Accepted before the queue existed. The repository is a guess: check it first.' });
}

const inQueue = (i: BacklogItemData): boolean => isOwnerAccepted(i) && !i.commissionId && CODE_KINDS.includes(i.kind) && (i.status === 'open' || !!i.handoff);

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
  if (change.repo && !surfaces().some((s) => s.repo === change.repo)) return { ok: false, reason: `${change.repo} is not one of the site’s repositories.` };
  const res = changeHandoff(item.handoff, change, now);
  if (res.ok) await setHandoff(slug, res.handoff);
  return res;
}

/** His answer to something ready to test, from /releases/pulls. */
export async function answerItem(slug: string, answer: Parameters<typeof answerHandoff>[1], now = new Date()): Promise<ChangeResult> {
  const item = await queueItem(slug);
  if (!item) return { ok: false, reason: 'There is no accepted item by that name.' };
  const res = answerHandoff(item.handoff, answer, now);
  if (res.ok) await setHandoff(slug, res.handoff);
  return res;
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
    });
    await setHandoff(item.slug, startHandoff({ repo: site.repo, at: now.toISOString(), page: site.page, surfaceId: site.surfaceId, size: site.size, measure: site.measure, noteId: input.noteId }));
    return { slug: item.slug };
  } catch (err) {
    return { reason: err instanceof Error ? err.message : 'It could not be queued.' };
  }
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
