// src/lib/daydream/joined/judge.ts
//
// A note about a join, let through or turned back. PURE.
//
// The think loop has already checked its citations. This checks the join: that it
// rests on two streams of ONE group, that it says what it is worth without a
// figure nobody gave it, and that the worth clears the bar for that kind of stake.
// What does not clear it is kept as "looked at and left", for him to see if he asks.

import type { EvidenceRef } from '../snapshot-types';
import { groupTitle, type Group } from './join';
import { barFor, joinedBrief, madeUp, nextDay, promise, readWorth, rings, worthOf, type Votes } from './worth';
import { JOINED_EVIDENCE_KIND, WORTH_EVIDENCE_KIND, type Stake } from './shape';
import type { Trace } from './traces';

export const JOINED_TOOL = 'joined_item';
/** On the feed and the list, never a push. */
export const JOINED_REASON = 'feed_only: joined';

export interface Left {
  key: string;
  title: string;
  why: string;
  worth: number | null;
}

/** What one was judged to be worth, against what it had to reach. */
export interface Weighed {
  worth: number;
  bar: number;
  stake: Stake;
  why: string;
}

export type Judged =
  | { ok: true; key: string; stake: Stake; worth: number; weighed: Weighed; critical: boolean; evidence: EvidenceRef[] }
  | { ok: false; reason: string; left?: Left; weighed?: Weighed };

export interface JoinedRules {
  brief: string;
  /** One group can hold two findings, and none should cost another its place. */
  maxNotes: number;
  items: Array<{ id: string; ref: string; text: string }>;
  judge(note: { title: string; worth: unknown; citedItems: readonly string[]; citedText: string; /** The tool behind each card it cited. */ citedTools?: readonly string[] }): Judged;
  /** The pulse's words for it, when it is not a join. */
  focus?: string;
  /** About where he is (`here/visit.ts`): a critical one reaches him there, or not at all. */
  here?: true;
}

const partNote = (t: Trace): string => JSON.stringify({ title: t.title.slice(0, 120), href: t.href, ...(t.quiet ? { quiet: true } : {}) });

export function joinedRules(groups: readonly Group[], votes: Votes, today: string): JoinedRules {
  const items = groups.flatMap((g, n) =>
    g.traces.map((t, i) => ({ id: `${n}#${t.ref}`, ref: t.ref, text: `Group ${n + 1}${i === 0 ? ` (${g.why.join('; ')})` : ''}\n${t.text}` })),
  );
  return {
    brief: joinedBrief(groups.length),
    maxNotes: Math.min(6, groups.length + 2),
    items,
    judge({ title, worth: raw, citedItems, citedText }) {
      const by = new Map<number, Trace[]>();
      for (const id of new Set(citedItems)) {
        const n = Number(id.slice(0, id.indexOf('#')));
        const t = groups[n]?.traces.find((x) => x.ref === id.slice(id.indexOf('#') + 1));
        if (t) by.set(n, [...(by.get(n) ?? []), t]);
      }
      const best = [...by].map(([n, ts]) => ({ g: groups[n], ts, streams: new Set(ts.map((t) => t.stream)).size })).sort((a, b) => b.streams - a.streams)[0];
      if (!best || best.streams < 2) return { ok: false, reason: 'does not join two sources of one group' };
      const said = readWorth(raw);
      if (!said) return { ok: false, reason: 'does not say what it is worth' };
      const invented = madeUp(said.why, citedText);
      if (invented.length) return { ok: false, reason: `its worth gives ${invented.join(', ')}, which is on no card` };
      const worth = worthOf(said, promise(best.g, today));
      const bar = barFor(said.stake, votes);
      const weighed: Weighed = { worth, bar, stake: said.stake, why: said.why };
      if (worth < bar) return { ok: false, reason: `worth ${worth}, under ${bar} for ${said.stake}`, left: { key: best.g.key, title, why: said.why, worth }, weighed };
      return {
        ok: true, key: best.g.key, stake: said.stake, worth, weighed, critical: rings(worth, nextDay(best.g, today), today),
        evidence: [
          { kind: WORTH_EVIDENCE_KIND, id: `${said.stake}:${worth}`, note: said.why },
          ...best.ts.map((t) => ({ kind: JOINED_EVIDENCE_KIND, id: t.ref, note: partNote(t) })),
        ],
      };
    },
  };
}

// ── What has been looked at ─────────────────────────────────────────────────

export interface JoinedState {
  /** Group key → what its traces said when it was judged. */
  judged: Record<string, { sig: string; day: string; said: boolean }>;
  /** The last ones left out, newest first. */
  left: Array<Left & { day: string }>;
  /** When it last looked, and at how much. */
  last: { at: string; traces: number; groups: number; missing: string[] } | null;
}

const JUDGED_MAX = 600;
const LEFT_MAX = 30;

export function readJoinedState(raw: unknown): JoinedState {
  const o = (raw && typeof raw === 'object' ? raw : {}) as Partial<JoinedState>;
  return { judged: o.judged && typeof o.judged === 'object' ? o.judged : {}, left: Array.isArray(o.left) ? o.left.slice(0, LEFT_MAX) : [], last: o.last ?? null };
}

/** Changes when any of its traces says something new: a moved date is a new question. */
export function signature(g: Group): string {
  let h = 5381;
  for (const c of [...g.traces].sort((a, b) => a.ref.localeCompare(b.ref)).map((t) => `${t.ref}\n${t.text}`).join('\n')) h = ((h * 33) ^ c.codePointAt(0)!) >>> 0;
  return h.toString(36);
}

/** The groups worth a model's time: enough to lose, and not looked at as they stand. Best first. */
export function toJudge(groups: readonly Group[], state: JoinedState, today: string, opts: { limit: number; min: number }): Group[] {
  return groups
    .map((g) => ({ g, p: promise(g, today) }))
    .filter(({ g, p }) => p >= opts.min && state.judged[g.key]?.sig !== signature(g))
    .sort((a, b) => b.p - a.p || b.g.strength - a.g.strength)
    .slice(0, opts.limit)
    .map(({ g }) => g);
}

/** After a cycle that looked: every group is judged, and what was not said is written down as left. */
export function remember(state: JoinedState, groups: readonly Group[], said: ReadonlySet<string>, left: readonly Left[], day: string): JoinedState {
  const why = new Map(left.map((l) => [l.key, l]));
  const judged = { ...state.judged };
  for (const g of groups) {
    // Re-added at the end, so the oldest are what the cap drops.
    delete judged[g.key];
    judged[g.key] = { sig: signature(g), day, said: said.has(g.key) };
  }
  const now = groups
    .filter((g) => !said.has(g.key))
    .map((g) => ({ ...(why.get(g.key) ?? { key: g.key, title: groupTitle(g), why: 'Looked at together, and nothing came of it.', worth: null }), day }));
  const keys = new Set(groups.map((g) => g.key));
  return {
    ...state,
    judged: Object.fromEntries(Object.entries(judged).slice(-JUDGED_MAX)),
    left: [...now, ...state.left.filter((l) => !keys.has(l.key))].slice(0, LEFT_MAX),
  };
}
