// src/lib/today/desk.ts
//
// The owner's desk on the home page, in words. PURE: `desk.server.ts` reads,
// `$lib/components/desk` draws. Everything here is his alone; the home page
// asks for it only once the request is known to be the owner's.

import { daySentence, troubleSentence, wentWrong, whenSentence, workflowHref, rowSentence, type WorkflowDay } from '$lib/workflows-client/day';
import type { WaitingDelivery } from './today';

/** Set to `folded` when he has put the desk away; anything else is open. */
export const DESK_COOKIE = 'sr_desk';

export interface DeskNeed {
  key: string;
  title: string;
  why: string;
  href: string;
  tone: 'fault' | 'ask';
}

export interface DeskNote {
  id: string;
  title: string;
  /** One or two lines of the note, without its suggested step. */
  line: string;
  area: string | null;
  areaLabel: string;
  href: string;
  /** A change suggested for the site: answered with Build it. Null on a note about his life. */
  idea: { repo: string } | null;
}

export interface DeskRan {
  sentence: string;
  /** Null when the schedule holds nothing ahead. */
  next: { title: string; when: string; href: string } | null;
  rows: { key: string; title: string; how: string; href: string }[];
}

export interface DeskPlace {
  label: string;
  href: string;
  context: string;
  external: boolean;
}

export interface DeskOutcome {
  key: string;
  kind: string;
  what: string;
  href: string;
}

export interface DeskData {
  title: string;
  date: string;
  /** Null when the read failed: "nothing needs you" is a claim, and it is only made when it is known. */
  needs: DeskNeed[] | null;
  /** The best waiting notes, a few more than are shown, so an answer brings up the next. Null when unread. */
  notes: DeskNote[] | null;
  /** Every note waiting for an answer, these included. */
  unanswered: number;
  /** Filled in only when there is no note to show. */
  outcomes: DeskOutcome[];
  ran: DeskRan | null;
  briefing: { headline: string; href: string } | null;
  places: DeskPlace[];
}

/** The newest site idea goes first, for a week: one a day at most, and it is the one that needs a decision. */
export function leadWithIdea<N extends { channel: string | null; createdAt: string }>(notes: readonly N[], now: Date): N[] {
  const idea = notes.filter((n) => n.channel === 'site' && now.getTime() - Date.parse(n.createdAt) < 7 * 86_400_000).sort((a, b) => b.createdAt.localeCompare(a.createdAt))[0];
  return idea ? [idea, ...notes.filter((n) => n !== idea)] : [...notes];
}

const WORDS = ['no', 'one', 'two', 'three', 'four', 'five', 'six', 'seven', 'eight', 'nine'];
const count = (n: number): string => WORDS[n] ?? String(n);
const capital = (s: string): string => s.charAt(0).toUpperCase() + s.slice(1);

/** "One thing needs you, and daydream left three notes today." */
export function deskTitle(needs: number | null, newNotes: number): string {
  const left = newNotes ? `daydream left ${count(newNotes)} ${newNotes === 1 ? 'note' : 'notes'} today` : '';
  if (needs === null) return left ? `${capital(left)}.` : 'Your desk';
  if (needs === 0) return left ? `Nothing needs you. ${capital(left)}.` : 'Nothing needs you.';
  const lead = `${capital(count(needs))} ${needs === 1 ? 'thing needs' : 'things need'} you`;
  return left ? `${lead}, and ${left}.` : `${lead}.`;
}

interface WaitingSource {
  daydream: { waiting: { id: string; title: string; reasonLabel: string; href: string }[] };
  deliveries: WaitingDelivery[];
}

/**
 * What wants a decision: questions first, because work has stopped for them,
 * then what broke, then daydream's reports. A plain unanswered note is never
 * here (`relevance.ts` says why); it has the column beside this one.
 */
export function deskNeeds(needsYou: WaitingSource | null, day: WorkflowDay | null): DeskNeed[] {
  const out: DeskNeed[] = [];
  for (const d of needsYou?.deliveries ?? []) out.push({ key: `d:${d.id}`, title: d.title, why: d.detail, href: d.href, tone: 'ask' });
  for (const w of day?.waiting ?? []) out.push({ key: `w:${w.slug}:${w.at}`, title: w.title, why: 'Stopped until you answer', href: workflowHref(w.slug), tone: 'ask' });
  for (const r of day?.rows ?? []) {
    if (!wentWrong(r)) continue;
    out.push({ key: `f:${r.workflowId}`, title: r.title, why: `${troubleSentence(r)}${r.error ? `: ${r.error}` : ''}`, href: workflowHref(r.slug), tone: 'fault' });
  }
  for (const n of needsYou?.daydream.waiting ?? []) out.push({ key: `n:${n.id}`, title: n.title, why: n.reasonLabel, href: n.href, tone: 'ask' });
  return out;
}

/** What ran, less anything already listed as needing him. */
export function deskRan(day: WorkflowDay, now: Date, limit = 3): DeskRan {
  return {
    // `next` has a line of its own, so the sentence stops at what has happened.
    sentence: daySentence({ ...day, next: null, waiting: [] }, now),
    next: day.next ? { title: day.next.title, when: whenSentence(day.next.at, now), href: workflowHref(day.next.slug) } : null,
    rows: day.rows
      .filter((r) => !wentWrong(r))
      .slice(0, limit)
      .map((r) => ({ key: r.workflowId, title: r.title, how: rowSentence(r), href: workflowHref(r.slug) })),
  };
}

/** The note's first paragraph on one line; the column clips it to two. */
export function oneLine(summary: string, max = 220): string {
  const first = summary.split(/\n{2,}/)[0].replace(/\s+/g, ' ').trim();
  return first.length > max ? `${first.slice(0, max - 1).trimEnd()}…` : first;
}

export function deskCookie(folded: boolean, secure = true): string {
  return `${DESK_COOKIE}=${folded ? 'folded' : ''}; Path=/; Max-Age=${folded ? 31_536_000 : 0}; SameSite=Lax${secure ? '; Secure' : ''}`;
}

/**
 * The desk if it is ready in time, otherwise a promise of it to stream in
 * behind the page. The promise has a limit too, and never rejects: null says
 * the desk could not be read.
 */
export async function deskInTime(read: Promise<DeskData | null>, waitMs = 150, giveUpMs = 6000): Promise<{ first: DeskData | null; late: Promise<DeskData | null> | null }> {
  const LATE = Symbol('late');
  const after = <T>(ms: number, v: T) => new Promise<T>((resolve) => setTimeout(resolve, ms, v).unref?.());
  const safe = read.catch((err) => {
    console.error('[desk] not read', err);
    return null;
  });
  const first = await Promise.race([safe, after(waitMs, LATE)]);
  if (first !== LATE) return first ? { first: first as DeskData, late: null } : { first: null, late: Promise.resolve(null) };
  return { first: null, late: Promise.race([safe, after(giveUpMs, null)]) };
}
