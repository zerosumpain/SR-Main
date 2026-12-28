// src/lib/today/today.ts
//
// The pure half of Today: which finished work is waiting for the owner to test
// it, and the shapes the loader returns. `today.server.ts` fetches.

import type { Handoff } from '$lib/selfimprove/handoff';

/** Every section `loadToday` can answer. Each fails on its own to null. */
export const TODAY_SECTIONS = ['health', 'alerts', 'news', 'connections', 'daydream', 'lastThread', 'needsYou', 'briefing', 'workflows', 'waiting', 'standing'] as const;
export type TodaySection = (typeof TODAY_SECTIONS)[number];

/** What the phone's first screen (`/api/native/today`) has always carried, in its order. */
export const NATIVE_TODAY_SECTIONS = ['health', 'alerts', 'news', 'connections', 'daydream', 'lastThread'] as const satisfies readonly TodaySection[];

/**
 * What the jkai desk and the chat tools read (`/api/platform/jkai/today`,
 * `today_overview`). News is left out on purpose: reading it stamps the
 * owner's "new since you looked" visit, and the desk is not a visit to news.
 * `workflows` is what ran, failed and is next; the phone's contract does not
 * carry it. `waiting` is the one list of what needs him (`waiting.ts`),
 * without what can wait: asked for by name, since it is the longest read.
 * `standing` is what jkai is keeping an eye on (`standing.ts`).
 */
export const DESK_TODAY_SECTIONS = ['needsYou', 'briefing', 'connections', 'lastThread', 'workflows', 'standing'] as const satisfies readonly TodaySection[];

export function parseSections(raw: string | null | undefined, fallback: readonly TodaySection[]): TodaySection[] {
  if (!raw) return [...fallback];
  const asked = raw.split(',').map((s) => s.trim()).filter((s): s is TodaySection => (TODAY_SECTIONS as readonly string[]).includes(s));
  return asked.length ? [...new Set(asked)] : [...fallback];
}

/** The page everything between a yes and live is on. */
export const DESK_HREF = '/releases/work';

/** `reason` and `detail` are what the jkai desk (SR-Jkai-Core) reads beside the title. */
export interface WaitingDelivery {
  id: string;
  title: string;
  reason: 'release';
  detail: string;
  href: string;
  prUrl: string | null;
}

const clip = (s: string, n: number) => (s.length > n ? `${s.slice(0, n - 1).trimEnd()}…` : s);

/** Something Claude Code has finished and he has not answered yet, or null. */
export function toWaitingDelivery(i: { slug: string; title: string; handoff: Handoff }): WaitingDelivery | null {
  const h = i.handoff;
  if (h.state !== 'ready' || h.approvedAt) return null;
  return { id: i.slug, title: clip(i.title, 160), reason: 'release', detail: clip(h.note?.trim() || 'Ready for you to test', 300), href: DESK_HREF, prUrl: h.prUrl };
}
