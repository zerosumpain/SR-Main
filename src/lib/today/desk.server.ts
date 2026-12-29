// src/lib/today/desk.server.ts
//
// The reads behind the owner's desk. OWNER ONLY: note text and workflow errors
// are in here. The home page imports this module only after `isOwnerRequest`
// has said yes, so a visitor's request never loads it, let alone runs it.
//
// Local tables and settings, but for the papers in the one list, which SR-Drive
// answers for. Each part has a limit, and no model is asked.

import { HEALTH_TIMEZONE, localToday } from '$lib/constants/health-day';
import { londonDay } from '$lib/daydream/format';
import { isLeft } from '$lib/daydream/proposals/proposal';
import { feedWaiting, rankWaiting } from '$lib/daydream/think/lead';
import { loadFeedNotes } from '$lib/daydream/think/notes.server';
import { mostUsed } from '$lib/nav/usage.server';
import { ownerPlaces } from '$lib/nav/owner-places';
import type { ProjectCard } from '$lib/projects/views';
import type { WorkflowDay } from '$lib/workflows-client/day';
import { deskNeeds, deskRan, deskTitle, leadWithIdea, oneLine, type DeskData, type DeskNote, type DeskOutcome, type DeskPlace } from './desk';
import { loadToday, type TodayBriefing } from './today.server';
import { loadWaiting } from './waiting.server';

/** Notes sent: two are drawn, the rest come up as he answers. */
const NOTES_SENT = 8;
const PLACES = 6;

async function places(cards: readonly ProjectCard[]): Promise<DeskPlace[]> {
  const known = ownerPlaces(cards);
  return (await mostUsed([...known.keys()], PLACES)).map((k) => known.get(k)!);
}

async function latest(): Promise<DeskOutcome[]> {
  const { latestOutcomes } = await import('$lib/daydream/outcomes.server');
  return (await latestOutcomes(2)).map((o) => ({ key: o.key, kind: o.kind, what: o.what === o.kind && o.note ? o.note.title : o.what, href: o.href ?? '/jkai/daydreams/impact' }));
}

export async function loadDesk(opts: { cards: readonly ProjectCard[]; now?: Date }): Promise<DeskData> {
  const now = opts.now ?? new Date();
  const [today, list, feed, top] = await Promise.all([
    loadToday({ ownerKey: 'owner', sections: ['briefing', 'workflows'] }),
    loadWaiting({ held: true, now }).catch((err) => {
      console.error('[desk] what needs him unavailable', err);
      return null;
    }),
    loadFeedNotes({ days: 30, now }).catch((err) => {
      console.error('[desk] notes unavailable', err);
      return null;
    }),
    places(opts.cards).catch(() => [] as DeskPlace[]),
  ]);
  const day = today.workflows as WorkflowDay | null;
  const briefing = today.briefing as TodayBriefing | null;

  const needs = list ? deskNeeds(list) : [];
  // A note that is already in "Needs you" is not offered twice.
  const waiting = feed ? leadWithIdea(rankWaiting(feed, now).filter((n) => !feedWaiting(n) && !n.stale && !isLeft(n.thinking)), now) : null;
  const notes: DeskNote[] | null = waiting
    ? waiting.slice(0, NOTES_SENT).map((n) => ({ id: n.id, title: n.title, line: oneLine(n.summary || n.next || ''), area: n.channel, areaLabel: n.channelLabel, href: n.url, idea: n.channel === 'site' && n.solution?.state === 'ready' ? { repo: n.solution.repo ?? '' } : null }))
    : null;
  const dayKey = localToday(now);
  const newToday = (waiting ?? []).filter((n) => londonDay(n.createdAt) === dayKey).length;
  // Only a full answer may say that nothing needs him.
  const known = !!list && !list.missing.length;

  return {
    title: deskTitle(known || needs.length ? needs.length : null, newToday),
    date: now.toLocaleDateString('en-GB', { weekday: 'long', day: 'numeric', month: 'long', timeZone: HEALTH_TIMEZONE }),
    needs: known || needs.length ? needs : null,
    notes,
    unanswered: waiting?.length ?? 0,
    outcomes: notes && !notes.length ? await latest().catch(() => []) : [],
    ran: day ? deskRan(day, now) : null,
    briefing: briefing ? { headline: briefing.headline || briefing.title, href: briefing.href } : null,
    places: top,
  };
}
