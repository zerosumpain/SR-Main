// src/lib/site-review/ideas.ts
//
// What an idea has to have before he sees it. PURE.
//
// The nightly engine filed 1,066 ideas and he accepted five. Most were a title
// and a wish. An idea here states a problem with evidence CODE put in front of
// the model, what changes and where, the smallest version worth having, and one
// number that will show whether it worked. Anything missing one of those is
// dropped and the reason kept: nothing is repaired.

import type { Measure } from '$lib/selfimprove/handoff';

export const PATTERNS = {
  by_hand: 'You do this by hand',
  keeps_failing: 'It keeps failing',
  unused: 'It shipped and went unused',
  join: 'Two places hold halves of one answer',
  unread: 'It is collected and nothing uses it',
  cost: 'It costs more than it gives',
} as const;
export type Pattern = keyof typeof PATTERNS;

export const SIZES = ['small', 'medium', 'large'] as const;
export type Size = (typeof SIZES)[number];

export const MAX_IDEAS = 3;

export interface SiteIdea {
  title: string;
  pattern: Pattern;
  problem: string;
  /** Ids of the facts it rests on, all of them issued by code. */
  facts: string[];
  change: string;
  page: string;
  repo: string;
  size: Size;
  smallest: string;
  measure: Measure;
}

const text = (raw: unknown, min: number, max: number): string | null => {
  // Asked for a number, a model answers 5 as readily as "5 a month".
  const v = typeof raw === 'number' && Number.isFinite(raw) ? String(raw) : raw;
  if (typeof v !== 'string') return null;
  const t = v.replace(/\s+/g, ' ').trim();
  return t.length >= min ? t.slice(0, max) : null;
};

export interface IdeaChecks {
  /** Fact ids the review was shown (`S1`…) and those its tools issued (`F1`…). */
  issued: ReadonlySet<string>;
  repos: ReadonlySet<string>;
}

export function parseIdeas(raw: unknown, checks: IdeaChecks): { ideas: SiteIdea[]; dropped: string[] } {
  const list = (raw as { ideas?: unknown } | null)?.ideas;
  const ideas: SiteIdea[] = [];
  const dropped: string[] = [];
  for (const r of Array.isArray(list) ? list.slice(0, MAX_IDEAS) : []) {
    const o = (r ?? {}) as Record<string, unknown>;
    const title = text(o.title, 8, 90);
    const label = title ?? 'untitled';
    const no = (why: string): void => void dropped.push(`“${label.slice(0, 60)}”: ${why}`);
    if (!title) { no('no title'); continue; }
    const problem = text(o.problem, 30, 600);
    if (!problem) { no('no problem stated'); continue; }
    const pattern = typeof o.pattern === 'string' && o.pattern in PATTERNS ? (o.pattern as Pattern) : null;
    if (!pattern) { no('fits none of the six patterns'); continue; }
    const cited = Array.isArray(o.facts) ? [...new Set(o.facts.filter((f): f is string => typeof f === 'string'))] : [];
    const made = cited.filter((f) => !checks.issued.has(f));
    if (made.length) { no(`cites ${made.join(', ')}, which it was never shown`); continue; }
    if (!cited.some((f) => f.startsWith('S'))) { no('rests on no signal'); continue; }
    const change = text(o.change, 30, 800);
    const smallest = text(o.smallest, 15, 400);
    if (!change || !smallest) { no(change ? 'no smallest version' : 'does not say what changes'); continue; }
    const page = text(o.page, 1, 120);
    if (!page) { no('no page'); continue; }
    // "SR-Main and SR-AppleApp": the first one named is where it starts.
    const named = String(o.repo ?? '').toLowerCase().split(/[\s,/]+/);
    const repo = [...checks.repos].map((x) => ({ x, at: named.indexOf(x.toLowerCase()) })).filter((r) => r.at >= 0).sort((a, b) => a.at - b.at)[0]?.x;
    if (!repo) { no(`names no repository of the site (${String(o.repo ?? 'none').slice(0, 40)})`); continue; }
    const size = SIZES.find((s) => s === o.size);
    if (!size) { no('no size'); continue; }
    const m = (o.measure ?? {}) as Record<string, unknown>;
    const measure = { what: text(m.what, 8, 160), now: text(m.now, 1, 80), target: text(m.target, 1, 80) };
    if (!measure.what || !measure.now || !measure.target || !/\d|\b(?:none|zero|never|no|one|two|three|four|five|half|all|every)\b/i.test(measure.target)) { no(`no number that would show it worked (${JSON.stringify(o.measure ?? null).slice(0, 200)})`); continue; }
    ideas.push({ title, pattern, problem, facts: cited, change, page, repo, size, smallest, measure: measure as Measure });
  }
  return { ideas, dropped };
}

export interface Verdict {
  keep: boolean;
  /** 1 to 5: would he have used it last month? */
  worth: number;
  why: string;
}

/** The least the critic must think of an idea for him to see it. */
export const MIN_WORTH = 4;

/**
 * The critic's reply, one verdict per idea in order. An idea with no readable
 * verdict is killed: silence from the critic is not approval.
 */
export function parseVerdicts(raw: unknown, count: number): Verdict[] {
  const list = (raw as { verdicts?: unknown } | null)?.verdicts;
  const rows = Array.isArray(list) ? (list as Array<Record<string, unknown>>) : [];
  return Array.from({ length: count }, (_, i) => {
    const r = rows.find((x) => x?.idea === i + 1);
    const worth = Number(r?.worth);
    if (!r || !Number.isFinite(worth)) return { keep: false, worth: 0, why: 'The critic gave no verdict.' };
    return { keep: r.verdict === 'keep' && worth >= MIN_WORTH, worth: Math.max(1, Math.min(5, Math.round(worth))), why: text(r.why, 1, 400) ?? 'No reason given.' };
  });
}

// ── The words he reads, and the brief Claude Code gets ─────────────────────

const SIZE_WORDS: Record<Size, string> = { small: 'Small: an hour or two of Claude Code.', medium: 'Medium: a day of Claude Code.', large: 'Large: several sessions.' };

export function ideaNarrative(i: SiteIdea): string {
  return `${i.problem}\n\n${i.change}\n\nStart with: ${i.smallest}\n\nIt worked if: ${i.measure.what}, from ${i.measure.now} to ${i.measure.target}, thirty days after it ships.`;
}

export function ideaBrief(i: SiteIdea, facts: ReadonlyMap<string, string>): string {
  return [
    `Problem. ${i.problem}`,
    `Change. ${i.change}`,
    `Where. ${i.page}, in ${i.repo}.`,
    `Smallest version worth having. ${i.smallest}`,
    `Size. ${SIZE_WORDS[i.size]}`,
    `Measure. ${i.measure.what}: ${i.measure.now} now, ${i.measure.target} thirty days after release.`,
    // Last, because the backlog cuts a long brief at 2,000 characters.
    `Evidence.\n${i.facts.map((f) => `- ${facts.get(f) ?? f}`).join('\n')}`,
  ].join('\n\n');
}
