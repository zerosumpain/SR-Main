// src/lib/daydream/outcomes.ts
//
// What came of the notes, as one list. PURE.
//
// The proof that daydream is worth having was in two places: the register
// (what a note set going: a tracker, a diary entry, a build brief) and the
// results (a double-check that reported back, a build that shipped). To him
// they are one thing, so this folds them together, newest first.

import type { RegisterEntry } from './register';
import type { RecentResult } from './impact.server';

export interface Outcome {
  key: string;
  at: string;
  /** Short kind, in words: "Tracker", "Diary entry", "Double-check", "Build shipped". */
  kind: string;
  what: string;
  result: string | null;
  state: RegisterEntry['state'];
  href: string | null;
  /** The note it came from; null for a check or build known only by its own title. */
  note: { id: string; title: string } | null;
  /** Only a beginning: a draft, a brief, a page opened. Listed, but not counted as having led to anything. */
  start: boolean;
}

/** `register.ts` kinds that begin something and settle nothing. */
const STARTS = new Set(['Message drafted', 'Email draft', 'Build brief', 'On the build list', 'Opened a page', 'Home Assistant refresh']);

export const OUTCOME_STATE: Record<Outcome['state'], string> = { done: 'Done', running: 'Running', stopped: 'Stopped', undone: 'Taken back' };

/** Where `/jkai/develop/backlog?item=<slug>` points, or null for any other address. */
export function backlogSlug(href: string | null): string | null {
  const m = /^\/jkai\/develop\/backlog\?item=([^&#]+)/.exec(href ?? '');
  return m ? decodeURIComponent(m[1]) : null;
}

export function outcomes(entries: readonly RegisterEntry[], results: readonly RecentResult[]): Outcome[] {
  const shipped = new Map(results.filter((r) => r.kind === 'build').map((r) => [backlogSlug(r.href), r]));
  const told = new Set<string>();
  const out: Outcome[] = [];
  entries.forEach((e, i) => {
    // A build that shipped is one line, told from the note that asked for it.
    const slug = backlogSlug(e.href);
    const ship = slug ? shipped.get(slug) : undefined;
    if (ship && slug) {
      if (told.has(slug)) return;
      told.add(slug);
    }
    out.push({
      key: `${e.thoughtId}:${e.kind}:${i}`,
      at: ship?.at ?? e.at,
      kind: ship ? 'Build shipped' : e.kind,
      what: ship?.title ?? e.what,
      result: ship ? 'It is live on the site.' : e.result,
      state: e.state,
      href: e.href,
      note: { id: e.thoughtId, title: e.noteTitle },
      start: !ship && STARTS.has(e.kind),
    });
  });
  for (const r of results) {
    const slug = backlogSlug(r.href);
    if (r.kind === 'build' && slug && told.has(slug)) continue;
    out.push({
      key: `result:${r.href}`,
      at: r.at,
      kind: r.kind === 'check' ? 'Double-check' : 'Build shipped',
      what: r.title,
      result: r.kind === 'check' ? 'The report is back.' : 'It is live on the site.',
      state: 'done',
      href: r.href,
      note: null,
      start: false,
    });
  }
  return out.sort((a, b) => b.at.localeCompare(a.at));
}

/** How many separate notes, checks and builds led to something in the last `days`. Beginnings, and things he took back, do not count. */
export function ledToSomething(list: readonly Outcome[], now: Date, days: number): number {
  const floor = now.getTime() - days * 86_400_000;
  return new Set(list.filter((o) => o.state !== 'undone' && !o.start && Date.parse(o.at) >= floor).map((o) => o.note?.id ?? o.key)).size;
}

/** "In the last 28 days it spotted 41 things. You answered 18 and kept 12. 5 led to something." */
export function impactSentence(i: { windowDays: number; noticed: number; rated: number; useful: number; led: number }): string {
  if (!i.noticed) return `It has not left you a note in the last ${i.windowDays} days.`;
  const parts = [`In the last ${i.windowDays} days it spotted ${i.noticed} ${i.noticed === 1 ? 'thing' : 'things'}.`];
  if (!i.rated) parts.push('You have not answered any yet.');
  else parts.push(i.useful ? `You answered ${i.rated} and kept ${i.useful}.` : `You answered ${i.rated} and kept none.`);
  if (i.led) parts.push(`${i.led} led to something.`);
  return parts.join(' ');
}
