// src/lib/daydream/hub.ts
//
// The daydream hub's rooms and rail — PURE. No database, no `$lib/server`,
// because `+layout.svelte` imports this into the browser and a page module
// that reaches `$lib/db` fails the BUILD, not the type-check. The counts that
// feed the rail live next door in `hub-counts.server.ts`.

import { IDEAS } from './idea-href';

export const HUB_BASE = '/jkai/daydreams';

/** One tab in the rail. Structurally the shell's `ShellTab`, declared here so
 *  the domain layer never imports a UI module (the boundary gate). */
export interface HubTab {
  id: RoomId;
  label: string;
  href: string;
  count?: number;
  tone?: 'action' | 'watch' | 'quiet';
}

/** The rooms, in rail order (the menu's order too), each a real route. The feed is the hub's own
 *  page; the rest are not daydream at all and are only housed here. The old
 *  engine rooms (memory, places, money, engine, discoveries, calendar, feed)
 *  are 308 stubs to the feed since P4 of the 2026-09-25 simplification; the
 *  backlog, improvement and the doctor moved out, and what is suggested for the
 *  site is on /releases/ideas.
 *  Solutions joined Impact on 2026-12-21: "what did it lead to" and "is it worth
 *  having" were one question on two pages. */
export const ROOMS = ['feed', 'working', 'schedule', 'mail', 'watches', 'briefing', 'impact'] as const;
export type RoomId = (typeof ROOMS)[number];

export function isRoom(s: string | null | undefined): s is RoomId {
  return !!s && (ROOMS as readonly string[]).includes(s);
}

/** PURE. The rail, with its badges. Tested so a badge can never count the
 *  wrong population without a test saying so. */
export interface BadgeCounts {
  activeWatches: number;
  /** Think notes on the feed he has not rated yet. */
  notesToRate: number;
  /** Fact checks waiting for his OK — they are his to decide too. */
  checksWaiting?: number;
}

/** PURE. The rail: the ONE feed of think notes plus the rooms housed here
 *  that are not daydream at all. */
export function hubTabs(c: BadgeCounts): HubTab[] {
  const room = (id: RoomId, label: string, extra: Partial<HubTab> = {}): HubTab => ({
    id,
    label,
    href: `${HUB_BASE}/${id}`,
    ...extra,
  });
  return [
    // The feed is the hub's own page now, not a room beneath it.
    // "Inbox": everything waiting on him — unrated notes and checks to sign off.
    { id: 'feed', label: 'Inbox', href: HUB_BASE, count: c.notesToRate + (c.checksWaiting ?? 0), tone: 'action' },
    // What is being looked at, ranked against what, and what came of it.
    room('working', 'Engine'),
    // When it looks, what sets a look off, and the switches for both.
    room('schedule', 'Schedule'),
    // What his mail, calendar and documents say (`mail-room.ts`). No badge:
    // what cannot wait is already in the Inbox count.
    room('mail', 'Mail room'),
    room('watches', 'Watches', { count: c.activeWatches, tone: 'quiet' }),
    // The 07:00 digest's room. Without a tab of its own the rail fell back to
    // lighting Noticed while you read it.
    room('briefing', 'Briefing'),
    // Everything a note led to, then whether it is worth having.
    room('impact', 'What came of it'),
  ];
}

/** Each room's own headline and one line under it. The feed's line is live (`feedSentence`). */
export const ROOM_HEAD: Record<RoomId, { title: string; line: string }> = {
  feed: { title: 'Daydreams', line: '' },
  working: { title: 'The engine', line: 'What is being weighed, what it is up against, and why each thing was kept or passed over.' },
  schedule: { title: 'Schedule', line: 'When daydream looks, and the moments that set a look off. Both are yours to change.' },
  mail: { title: 'Mail room', line: 'What your mail, calendar and documents say, read so you do not have to.' },
  watches: { title: 'Watches', line: 'Name one thing to look out for. jkai checks it on a schedule and tells you only when something new turns up.' },
  briefing: { title: 'Briefing', line: 'The morning read, ready at 07:00.' },
  impact: { title: 'What came of it', line: 'Everything a note led to, and whether daydream is worth having.' },
};

export interface FeedCounts {
  notesToRate: number;
  checks: { waiting: number; running: number };
  think: { useful30d: number; rated30d: number };
}

/** PURE. The feed's one live line. A part that is nought is left out. */
export function feedSentence(c: FeedCounts): string {
  const parts: string[] = [];
  if (c.notesToRate) parts.push(`${c.notesToRate} ${c.notesToRate === 1 ? 'note' : 'notes'} to answer.`);
  if (c.checks.waiting) parts.push(`${c.checks.waiting} double-${c.checks.waiting === 1 ? 'check needs' : 'checks need'} your OK.`);
  if (!parts.length) parts.push('Nothing is waiting for you.');
  if (c.checks.running) parts.push(`${c.checks.running} double-${c.checks.running === 1 ? 'check is' : 'checks are'} running.`);
  if (c.think.rated30d) parts.push(`You kept ${c.think.useful30d || 'none'} of the ${c.think.rated30d} you answered this month.`);
  return parts.join(' ');
}

/**
 * Does this arrival at the bare path carry an OLD link? A `?tab=` link, or a
 * notification's `?rate=` / `?open=` deep link into the retired feed room.
 * Everything else at the bare path — including `?note=` — is the feed.
 */
export function isLegacyLink(url: { searchParams: URLSearchParams }): boolean {
  const q = url.searchParams;
  return q.has('tab') || q.has('rate') || q.has('open');
}

/** Where an old link lands. A `?tab=` naming a room still housed here goes to
 *  it; everything else — a retired room, `?rate=` / `?open=` on a thought the
 *  feed no longer shows — lands on the bare feed. The legacy keys are always
 *  stripped, so the target can never be a legacy link itself (no loop); any
 *  other query rides along. */
export function legacyTabTarget(url: { searchParams: URLSearchParams }): string {
  const tab = url.searchParams.get('tab');
  const q = new URLSearchParams(url.searchParams);
  for (const k of ['tab', 'rate', 'open']) q.delete(k);
  const qs = q.toString();
  // No fragment: a server `load` may not read `url.hash` (SvelteKit throws),
  // and it does not need to — the browser carries it across a 3xx.
  // The backlog and improvement left the hub; old tabs follow.
  const path =
    tab === 'backlog'
      ? IDEAS
      : tab === 'improvement'
        ? '/jkai/develop/improvement'
      : tab === 'solutions'
        ? `${HUB_BASE}/impact`
        : isRoom(tab) && tab !== 'feed'
          ? `${HUB_BASE}/${tab}`
          : HUB_BASE;
  return `${path}${qs ? `?${qs}` : ''}`;
}
