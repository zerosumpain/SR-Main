// src/lib/site-review/view.ts — what the site page draws, worked out before it draws it. PURE.
//
// Four posters: the street (every surface), the line (what he said yes to), the
// days (what the reviews thought of) and the month (what the counting found).

import { CHECK_AFTER_DAYS, STATE_LABEL, WORKED_LABEL, type Handoff } from '$lib/selfimprove/handoff';
import { full, plural, spread, tally } from '$lib/now/maths';
import { flags, notMeasured, WINDOW_DAYS, type SurfaceLike, type SurfaceState } from './signals';

const LONDON = 'Europe/London';
export const shortDay = (iso: string): string => new Date(iso).toLocaleDateString('en-GB', { day: 'numeric', month: 'short', timeZone: LONDON });

// ── Every surface, as a row ────────────────────────────────────────────────

export interface SurfaceRow {
  id: string;
  title: string;
  kind: string;
  href: string | null;
  repo: string;
  /** Null when nothing counts them. */
  mine: number | null;
  others: number | null;
  changes: number | null;
  asks: number;
  trouble: string[];
  notes: string[];
}

const KIND_ORDER: Record<string, number> = { page: 0, project: 0, phone: 1, integration: 2 };

/** An app that counts no visits is worth knowing about. A phone screen or a service never has. */
const unseen = (s: SurfaceLike, st: SurfaceState): boolean => notMeasured(s, st).includes('visits');

function rowOf(s: SurfaceLike, st: SurfaceState): SurfaceRow {
  return {
    id: s.id,
    title: s.title,
    kind: s.kind,
    href: s.paths[0] ?? null,
    repo: s.repo,
    mine: st.use?.mine ?? null,
    others: st.use?.others ?? null,
    changes: st.changes?.count ?? null,
    asks: st.asks.length,
    trouble: st.trouble.map((t) => t.what),
    notes: [...flags(s, st), ...(unseen(s, st) ? ['Does not count visits'] : [])],
  };
}

/** Worst first: trouble, then what he keeps asking about, then the busiest; the ones with nothing to report last. */
export function surfaceRows(list: readonly SurfaceLike[], states: ReadonlyMap<string, SurfaceState>): SurfaceRow[] {
  return list
    .map((s) => {
      const st = states.get(s.id)!;
      const row = rowOf(s, st);
      return { row, weight: st.trouble.length * 100 + st.asks.length * 10 + (unseen(s, st) ? 5 : 0), quiet: row.notes.length || st.asks.length ? 0 : 1, busy: (row.mine ?? 0) + (row.changes ?? 0) };
    })
    .sort((a, b) => a.quiet - b.quiet || b.weight - a.weight || (KIND_ORDER[a.row.kind] ?? 3) - (KIND_ORDER[b.row.kind] ?? 3) || b.busy - a.busy || a.row.title.localeCompare(b.row.title))
    .map((r) => r.row);
}

// ── The street ─────────────────────────────────────────────────────────────

export interface Plot {
  id: string;
  title: string;
  href: string | null;
  kind: 'page' | 'project' | 'phone' | 'service';
  /** Windows across and up, and how many are lit. */
  cols: number;
  floors: number;
  lit: number;
  /** False when nothing counts visits here: an outline, never a dark house. */
  counted: boolean;
  smoke: boolean;
  say: string;
}

export interface Street {
  /** How many of his visits one lit window stands for. */
  per: number;
  plots: Plot[];
  /** The whole street's width, in the drawing's own unit, so it can be made to fit. */
  units: number;
}

/** The most windows one building may have. */
export const WINDOWS = 45;
const across = (windows: number): number => (windows <= 1 ? 1 : windows <= 4 ? 2 : windows <= 12 ? 3 : windows <= 24 ? 4 : 5);

/** How wide a plot stands, gaps included. The CSS in Street.svelte draws to the same sizes. */
export const plotUnits = (p: Pick<Plot, 'kind' | 'cols' | 'counted'>): number => (p.kind === 'service' ? 1.5 : p.kind === 'phone' ? 1.7 : p.counted ? p.cols + 0.9 : 2.1);

const times = (n: number): string => (n === 1 ? 'once' : n === 2 ? 'twice' : `${full(n)} times`);

/** What is known about one place, in a sentence or three. */
export function sayOf(r: SurfaceRow, missing: readonly string[] = []): string {
  const out = r.trouble.slice(0, 2).map((t) => `${t}.`);
  if (r.kind === 'integration') return out.join(' ') || (missing.includes('failures') ? 'Its checks could not be read just now.' : 'Nothing failed this month.');
  if (r.kind === 'phone') out.push('Nothing counts how often you open it.');
  else if (r.mine === null) out.push(missing.includes('visits') ? 'Visits could not be read just now.' : 'Nothing counts visits here.');
  else if (r.mine + r.others! === 0) out.push('Nobody opened it.');
  else out.push(`${r.mine ? `You opened it ${times(r.mine)}` : 'You did not open it'}${r.others ? `, others ${times(r.others)}` : ''}.`);
  if (r.changes) out.push(`${full(r.changes)} ${plural(r.changes, 'change')} went live.`);
  if (r.asks) out.push(`You asked for ${r.asks === 1 ? 'one change' : `changes ${times(r.asks)}`}.`);
  return out.join(' ');
}

/** The register's own order, with the services and the phone's screens stood evenly among the buildings. */
export function streetOf(list: readonly SurfaceLike[], states: ReadonlyMap<string, SurfaceState>, missing: readonly string[] = []): Street {
  const rows = list.map((s) => rowOf(s, states.get(s.id)!));
  const per = tally(Math.max(0, ...rows.map((r) => r.mine ?? 0)), WINDOWS).per;
  const plots = rows.map((r): Plot => {
    const lit = Math.ceil((r.mine ?? 0) / per);
    const cols = across(lit);
    const kind = r.kind === 'integration' ? 'service' : r.kind === 'phone' ? 'phone' : r.kind === 'project' ? 'project' : 'page';
    return { id: r.id, title: r.title, href: r.href, kind, cols, floors: Math.max(1, Math.ceil(lit / cols)), lit, counted: r.mine !== null, smoke: r.trouble.length > 0, say: sayOf(r, missing) };
  });
  const houses = plots.filter((p) => p.kind === 'page' || p.kind === 'project');
  const [lamps, boxes] = [plots.filter((p) => p.kind === 'service'), plots.filter((p) => p.kind === 'phone')];
  // One of each in turn, or the lamps would all stand at one end.
  const furniture = Array.from({ length: Math.max(lamps.length, boxes.length) }, (_, i) => [lamps[i], boxes[i]]).flat().filter((p): p is Plot => !!p);
  const at = new Map(spread(houses.length, furniture.length).map((h, i) => [h, furniture[i]]));
  const placed = new Set(at.values());
  const stood = [...houses.flatMap((h, i) => (at.has(i) ? [h, at.get(i)!] : [h])), ...furniture.filter((f) => !placed.has(f))];
  return { per, plots: stood, units: Math.round(stood.reduce((n, p) => n + plotUnits(p), 0) * 10) / 10 };
}

// ── The line ───────────────────────────────────────────────────────────────

export const STOPS = ['Waiting', 'Being built', 'Your test', 'Live', 'Checked'] as const;

export interface LineItem {
  slug: string;
  title: string;
  /** Which of STOPS it has reached. */
  stop: number;
  worked: 'worked' | 'partly' | 'no' | 'cannot_tell' | null;
  where: string;
  promise: string | null;
  link: string | null;
}

const STOP_OF: Record<Handoff['state'], number> = { queued: 0, building: 1, ready: 2, live: 3 };

/** What needs him first, then what is moving, then what has landed. */
export function lineOf(items: ReadonlyArray<{ slug: string; title: string; handoff: Handoff }>): LineItem[] {
  const rank = (i: LineItem): number => [2, 1, 0, 3, 4][i.stop];
  return items
    .map(({ slug, title, handoff: h }): LineItem => {
      const checkOn = h.liveAt ? shortDay(new Date(Date.parse(h.liveAt) + CHECK_AFTER_DAYS * 86_400_000).toISOString()) : null;
      const where =
        h.worked ? `${WORKED_LABEL[h.worked.result]}. ${h.worked.why}`
        : h.state === 'live' ? `Live since ${shortDay(h.liveAt ?? h.at)}.${h.measure && checkOn ? ` It is checked on ${checkOn}.` : ''}`
        : `${STATE_LABEL[h.state]}, in ${h.repo}, since ${shortDay(h.at)}.`;
      return {
        slug,
        title,
        stop: h.worked ? 4 : STOP_OF[h.state],
        worked: h.worked?.result ?? null,
        where,
        promise: h.measure ? `${h.measure.what}: from ${h.measure.now} to ${h.measure.target}.` : null,
        link: h.state === 'ready' ? (h.link ?? h.prUrl) : null,
      };
    })
    .sort((a, b) => rank(a) - rank(b));
}

// ── The days ───────────────────────────────────────────────────────────────

export type Answer = 'yes' | 'no' | 'later' | null;

interface RunLike {
  at: string;
  title: string;
  ideas: ReadonlyArray<{ title: string; shown: boolean; why: string; noteId: string | null }>;
  nothing: string | null;
  error: string | null;
}

export interface ReviewDay {
  label: string;
  /** Null when no review ran. */
  looked: string | null;
  through: number;
  rejected: number;
  say: string;
}

const dayKey = (d: Date): string => d.toLocaleDateString('en-CA', { timeZone: LONDON });

/** Thirty days, oldest first, today last. */
export function reviewDays(runs: readonly RunLike[], now: Date): ReviewDay[] {
  const on = new Map<string, RunLike[]>();
  for (const r of runs) {
    const k = dayKey(new Date(r.at));
    on.set(k, [...(on.get(k) ?? []), r]);
  }
  // From midday, so an hour gained or lost to the clocks cannot skip a day.
  const noon = Date.parse(`${dayKey(now)}T12:00:00Z`);
  return Array.from({ length: WINDOW_DAYS }, (_, i) => {
    const at = new Date(noon - (WINDOW_DAYS - 1 - i) * 86_400_000);
    const label = i === WINDOW_DAYS - 1 ? 'Today' : shortDay(at.toISOString());
    const here = on.get(dayKey(at)) ?? [];
    if (!here.length) return { label, looked: null, through: 0, rejected: 0, say: 'No review ran.' };
    const ideas = here.flatMap((r) => r.ideas);
    const through = ideas.filter((x) => x.shown).length;
    const rejected = ideas.length - through;
    const failed = here.find((r) => r.error);
    const say = !ideas.length
      ? failed ? `It could not finish. ${failed.error}` : 'It put nothing forward.'
      : `${[through && `${through} reached you`, rejected && `${rejected} rejected`].filter(Boolean).join(', ')}.`;
    return { label, looked: here.map((r) => r.title).join(', '), through, rejected, say };
  });
}

export interface Suggestion {
  title: string;
  page: string;
  when: string;
  href: string | null;
  /** What the second model said for it. */
  why: string;
  answer: Answer;
}

/** The ideas that reached him, newest first. */
export function suggestions(runs: readonly RunLike[], answers: Readonly<Record<string, Answer>>, link: (noteId: string) => string): Suggestion[] {
  return runs.flatMap((r) => r.ideas.filter((i) => i.shown).map((i) => ({ title: i.title, page: r.title, when: shortDay(r.at), href: i.noteId ? link(i.noteId) : null, why: i.why, answer: (i.noteId && answers[i.noteId]) || null })));
}

export const ANSWER_LABEL = (a: Answer): string => (a === 'yes' ? 'You said yes' : a === 'no' ? 'You said no' : a === 'later' ? 'You said not now' : 'Waiting for your answer');

// ── The month ──────────────────────────────────────────────────────────────

export interface Bar {
  title: string;
  href: string | null;
  n: number;
}

export interface Findings {
  failing: Array<{ title: string; href: string | null; what: string }>;
  asked: Bar[];
  opened: Bar[];
  changed: Bar[];
  /** Counted, and not one visit from anybody. */
  unopened: Array<{ title: string; href: string | null }>;
  /** Pages and apps whose visits nothing counts. */
  blind: Array<{ title: string; href: string | null }>;
}

export function findings(rows: readonly SurfaceRow[]): Findings {
  const name = ({ title, href }: SurfaceRow) => ({ title, href });
  const top = (of: (r: SurfaceRow) => number | null): Bar[] => rows.filter((r) => (of(r) ?? 0) > 0).map((r) => ({ ...name(r), n: of(r)! })).sort((a, b) => b.n - a.n || a.title.localeCompare(b.title));
  const pages = rows.filter((r) => r.kind === 'page' || r.kind === 'project');
  return {
    failing: rows.flatMap((r) => r.trouble.map((what) => ({ ...name(r), what }))),
    asked: top((r) => r.asks),
    opened: top((r) => r.mine),
    changed: top((r) => r.changes),
    unopened: pages.filter((r) => r.mine !== null && r.mine + r.others! === 0).map(name),
    blind: pages.filter((r) => r.mine === null).map(name),
  };
}
