/**
 * The yard: the drawing on the cover of /releases. A stack of containers for
 * every week, one container for so many changes, painted by what they were.
 * The drawing is the count, so a week's stack is always the whole of it: the
 * paints share out the containers, they never round it up twice.
 */
import { tally, whole } from '$lib/now/maths';
import type { PAINTS } from '$lib/now/palette';
import type { CadenceWeek } from './console';
import { weekDates } from './chart-links';

type Paint = (typeof PAINTS)[number];
export type YardView = 'changes' | 'deploys' | 'lines';

/** A kind's own paint, wherever it is shown. The three that happen behind the scenes share one. */
export const KIND_PAINT: Readonly<Record<string, Paint>> = {
  feature: 'orange',
  improvement: 'paper',
  fix: 'pale',
  content: 'ink',
  infra: 'ink',
  chore: 'ink',
};
export const paintOf = (kind: string): Paint => KIND_PAINT[kind] ?? 'ink';

/** From the ground up. */
const ORDER: readonly Paint[] = ['ink', 'pale', 'paper', 'orange'];
/** The kind a release is known by when it carried several. */
const RANK = ['feature', 'improvement', 'fix', 'content', 'infra', 'chore'];
export const leadKind = (kinds: readonly string[]): string | null => RANK.find((k) => kinds.includes(k)) ?? kinds[0] ?? null;

export interface Crates {
  paint: Paint;
  /** How many containers of this paint, one on another. */
  n: number;
}
export interface Stack {
  week: string;
  from: string;
  to: string;
  total: number;
  crates: Crates[];
  /** `2026-11` on the first week that starts in it. */
  month: string | null;
}

/** The most containers a stack may have. */
export const HIGHEST = 28;

function parts(w: CadenceWeek, view: YardView): Crates[] {
  if (view === 'deploys') return [{ paint: 'orange', n: w.deploys }];
  if (view === 'lines') return [{ paint: 'ink', n: w.deletions }, { paint: 'orange', n: w.insertions }];
  const by = new Map<Paint, number>();
  for (const [kind, n] of Object.entries(w.kinds ?? {})) by.set(paintOf(kind), (by.get(paintOf(kind)) ?? 0) + n);
  return ORDER.map((paint) => ({ paint, n: by.get(paint) ?? 0 }));
}

/** Share out a stack's containers between its paints: largest remainder, so they add up to it. */
export function share(amounts: readonly Crates[], per: number): Crates[] {
  const total = amounts.reduce((n, a) => n + whole(a.n), 0);
  const crates = Math.ceil(total / per);
  if (!crates) return [];
  const exact = amounts.map((a) => (whole(a.n) / total) * crates);
  const given = exact.map(Math.floor);
  const left = crates - given.reduce((n, g) => n + g, 0);
  exact
    .map((e, i) => ({ i, rest: e - given[i] }))
    .sort((a, b) => b.rest - a.rest)
    .slice(0, left)
    .forEach(({ i }) => (given[i] += 1));
  return amounts.map((a, i) => ({ paint: a.paint, n: given[i] })).filter((c) => c.n > 0);
}

/** Every week as a stack, what one container stands for, and how high the highest is. */
export function yard(weeks: readonly CadenceWeek[], view: YardView): { per: number; high: number; stacks: Stack[] } {
  const all = weeks.map((w) => ({ week: w.week, amounts: parts(w, view) }));
  const totals = all.map((w) => w.amounts.reduce((n, a) => n + a.n, 0));
  const per = tally(Math.max(0, ...totals), HIGHEST).per;
  let before = '';
  const stacks = all.map((w, i): Stack => {
    const dates = weekDates(w.week);
    const month = dates.from.slice(0, 7);
    const first = month !== before;
    before = month;
    return { week: w.week, ...dates, total: totals[i], crates: share(w.amounts, per), month: first ? month : null };
  });
  return { per, high: Math.max(1, ...stacks.map((s) => s.crates.reduce((n, c) => n + c.n, 0))), stacks };
}
