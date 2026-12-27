import { describe, it, expect, vi, beforeEach } from 'vitest';
import { readFileSync, readdirSync } from 'node:fs';
import { join } from 'node:path';

// Only the quotaGuard cases reach these; the pure-function cases never do.
const q = vi.hoisted(() => ({
  usage: null as unknown,
  /** Weights since each moment asked about, by how the guard asks: week, today, five hours; or run, week, five hours. */
  ours: [0, 0, 0],
  all: [0, 0, 0],
  asked: [] as Date[][],
  broken: false,
}));
vi.mock('$lib/server/models/codex-usage', () => ({ getCodexUsage: async () => q.usage }));
vi.mock('./usage.server', () => ({
  weightsSince: async (moments: Date[]) => {
    if (q.broken) throw new Error('db down');
    q.asked.push(moments);
    return { ours: q.ours, all: q.all };
  },
}));

import {
  aheadOfTheDay,
  dayProgress,
  DAILY_WEEKLY_CAP_PCT,
  DEPTH_PLANS,
  FIVE_HOUR_SECONDS,
  localDayStart,
  pickWindows,
  hasThinkingHeadroom,
  planDepth,
  quotaGuard,
  SPENDING_ACTIONS,
  windowStart,
  type BudgetStatus,
} from './budget';

describe('dayProgress', () => {
  // Pacing is against the owner's waking hours. Against the full 24h the
  // allowance would sit unspent until bedtime and then burn overnight, which
  // is both useless and the opposite of "run close to the limit".
  it('is zero before the day opens', () => {
    expect(dayProgress(new Date('2026-08-26T03:00:00Z'))).toBe(0);
  });

  it('is one after it closes', () => {
    // 22:30 UTC is 23:30 BST — past the 23:00 close, same local day.
    expect(dayProgress(new Date('2026-08-26T22:30:00Z'))).toBe(1);
  });

  it('resets after local midnight rather than carrying the evening over', () => {
    // 23:30 UTC is 00:30 BST the NEXT day: a new day, nothing spent yet.
    expect(dayProgress(new Date('2026-08-26T23:30:00Z'))).toBe(0);
  });

  it('rises across the day', () => {
    // 11:00 UTC is 12:00 BST — roughly a third through a 07:00–23:00 window.
    const p = dayProgress(new Date('2026-08-26T11:00:00Z'));
    expect(p).toBeGreaterThan(0.25);
    expect(p).toBeLessThan(0.45);
  });
});

describe('localDayStart', () => {
  it('uses local midnight, not UTC midnight', () => {
    // Under BST, 00:30 local on the 26th is 23:30 UTC on the 25th.
    const start = localDayStart(new Date('2026-08-26T12:00:00Z'));
    expect(start.toISOString()).toBe('2026-08-25T23:00:00.000Z');
  });
});

describe('pickWindows', () => {
  it('identifies the 5-hour and weekly windows by length', () => {
    const { fiveHour, weekly } = pickWindows([
      { usedPercent: 12, windowSeconds: 18000, resetAt: null },
      { usedPercent: 40, windowSeconds: 604800, resetAt: null },
    ]);
    expect(fiveHour?.usedPercent).toBe(12);
    expect(weekly?.usedPercent).toBe(40);
  });

  it('returns nulls rather than guessing when a window is absent', () => {
    const { fiveHour, weekly } = pickWindows([]);
    expect(fiveHour).toBeNull();
    expect(weekly).toBeNull();
  });
});

describe('windowStart', () => {
  const now = new Date('2026-08-26T12:00:00Z');

  it('derives the start from the reported reset', () => {
    const resetAt = now.getTime() + 3_600_000; // an hour from now
    const start = windowStart(resetAt, now);
    expect(start.getTime()).toBe(resetAt - FIVE_HOUR_SECONDS * 1000);
  });

  it('falls back to a full window back when no reset is reported', () => {
    // Over-counts our own spend, which errs toward backing off — the safe way
    // to be wrong about a shared quota.
    const start = windowStart(null, now);
    expect(start.getTime()).toBe(now.getTime() - FIVE_HOUR_SECONDS * 1000);
  });
});

describe('planDepth — spend the headroom on precision, not volume', () => {
  it('goes deep when well behind the paced target', () => {
    const plan = planDepth(9, 45, 0.5, 5);
    expect(plan.depth).toBe('deep');
    expect(plan.verify).toBe(true);
    expect(plan.composeSilent).toBe(true);
  });

  it('works at standard depth when slightly behind', () => {
    const plan = planDepth(6, 30, 4.2, 5);
    expect(plan.depth).toBe('standard');
  });

  it('drops to minimal once at or past the paced target', () => {
    expect(planDepth(5, 30, 6, 5).depth).toBe('minimal');
    expect(planDepth(5, 30, 5, 5).depth).toBe('minimal');
  });

  it('drops to minimal when almost nothing is left, however far behind', () => {
    expect(planDepth(0.1, 40, 0, 8).depth).toBe('minimal');
    expect(planDepth(9, 0.1, 0, 8).depth).toBe('minimal');
  });

  it('never lets depth raise how many thoughts are DELIVERED', () => {
    // Depth buys candidates considered and verification passes. Delivery
    // limits live in deliver.ts and no plan here can widen them.
    for (const plan of Object.values(DEPTH_PLANS)) {
      expect(Object.keys(plan)).not.toContain('maxDeliveries');
      expect(plan.maxCandidates).toBeLessThanOrEqual(3);
    }
  });

  it('keeps the caps at what the owner asked for', () => {
    expect(DAILY_WEEKLY_CAP_PCT).toBe(10);
  });
});

describe('aheadOfTheDay', () => {
  const at = (spent: number, target: number, over = {}) => aheadOfTheDay({ applies: true, reachable: true, spentTodayWeeklyPct: spent, pacedTargetPct: target, ...over });
  it('is so only when more has gone than the time of day has earned', () => {
    expect([at(6, 5), at(5, 5), at(4, 5)]).toEqual([true, false, false]);
  });
  it('is never so when there is nothing to measure', () => {
    expect([at(6, 5, { applies: false }), at(6, 5, { reachable: false })]).toEqual([false, false]);
  });
});

describe('hasThinkingHeadroom', () => {
  const full = (over: Partial<BudgetStatus> = {}): BudgetStatus => ({
    applies: true,
    reachable: true,
    spentTodayWeeklyPct: 0,
    spentThisWindowPct: 0,
    dailyCapPct: 10,
    fiveHourCapPct: 50,
    remainingTodayPct: 10,
    remainingWindowPct: 50,
    pacedTargetPct: 0.4,
    blocked: false,
    blockedReason: null,
    plan: DEPTH_PLANS.minimal,
    meter: null,
    ...over,
  });

  it('affords an extra pass when both caps are largely unspent', () => {
    expect(hasThinkingHeadroom(full())).toBe(true);
  });

  it('affords one at breakfast, when the day is "ahead of pace" but nothing is spent', () => {
    // The bug this replaced: overnight jobs spend from 02:30 against a paced
    // target that only starts accruing at 07:00, so `plan.depth` resolved to
    // `minimal` every morning and the second pass never ran before evening.
    const morning = full({ plan: DEPTH_PLANS.minimal, pacedTargetPct: 0.4, spentTodayWeeklyPct: 0.9 });
    expect(morning.plan.depth).toBe('minimal');
    expect(hasThinkingHeadroom(morning)).toBe(true);
  });

  it('refuses once the day is mostly spent', () => {
    expect(hasThinkingHeadroom(full({ remainingTodayPct: 2 }))).toBe(false);
  });

  it('refuses once the five-hour window is mostly spent', () => {
    expect(hasThinkingHeadroom(full({ remainingWindowPct: 10 }))).toBe(false);
  });

  it('sits exactly on the share boundary', () => {
    expect(hasThinkingHeadroom(full({ remainingTodayPct: 2.5, remainingWindowPct: 12.5 }))).toBe(true);
    expect(hasThinkingHeadroom(full({ remainingTodayPct: 2.49 }))).toBe(false);
  });

  it('refuses on a non-Codex model — the spend is cash, not slack', () => {
    expect(hasThinkingHeadroom(full({ applies: false }))).toBe(false);
  });

  it('refuses when the meter cannot be read — minimum, never a guess', () => {
    expect(hasThinkingHeadroom(full({ reachable: false }))).toBe(false);
  });

  it('refuses when the budget is blocked', () => {
    expect(hasThinkingHeadroom(full({ blocked: true, blockedReason: 'daily cap reached' }))).toBe(false);
  });

  it('refuses rather than dividing by a zero cap', () => {
    expect(hasThinkingHeadroom(full({ dailyCapPct: 0 }))).toBe(false);
    expect(hasThinkingHeadroom(full({ fiveHourCapPct: 0 }))).toBe(false);
  });
});

function usage(fiveHour: number, weekly: number, extra: Record<string, unknown> = {}) {
  return {
    limitReached: false,
    windows: [
      { usedPercent: fiveHour, windowSeconds: 18_000, resetAt: null },
      { usedPercent: weekly, windowSeconds: 604_800, resetAt: null },
    ],
    ...extra,
  };
}

describe('quotaGuard', () => {
  const now = new Date('2026-08-26T12:00:00Z');
  beforeEach(() => {
    Object.assign(q, { usage: null, ours: [0, 0, 0], all: [0, 0, 0], asked: [], broken: false });
  });

  it('never blocks a non-Codex model and attributes it no quota', async () => {
    const g = quotaGuard({ action: 'daydream-think', isCodexModel: false });
    const v = await g.check();
    expect(v.allowed).toBe(true);
    expect(v.status.applies).toBe(false);
    await g.begin();
    expect(await g.end()).toEqual({ weeklyPct: 0, fiveHourPct: 0 });
    expect(q.asked).toEqual([]);
  });

  it('fails SOFT on an unreadable meter: allowed, at minimal depth, and says it has no figure', async () => {
    const v = await quotaGuard({ action: 'daydream-think', isCodexModel: true }).check();
    expect(v.allowed).toBe(true);
    expect(v.status).toMatchObject({ reachable: false, meter: null });
    expect(v.status.plan.depth).toBe('minimal');
  });

  it('fails soft too when its own part cannot be counted', async () => {
    vi.spyOn(console, 'error').mockImplementation(() => {});
    q.usage = usage(10, 10);
    q.broken = true;
    const v = await quotaGuard({ action: 'daydream-think', isCodexModel: true }).check();
    expect(v.allowed).toBe(true);
    expect(v.status.reachable).toBe(false);
  });

  it('blocks, non-terminally, when the subscription window is exhausted', async () => {
    q.usage = usage(10, 10, { limitReached: true });
    const v = await quotaGuard({ action: 'daydream-memory', isCodexModel: true }).check();
    expect(v.allowed).toBe(false);
    expect(v.terminal).toBe(false);
    expect(v.reason).toMatch(/exhausted/);
  });

  it('blocks on the daily cap from what its calls have used', async () => {
    // 40% of the week gone, and a quarter of all of that was daydream, today.
    q.usage = usage(10, 40);
    q.ours = [30, 25, 0];
    q.all = [100, 50, 10];
    const v = await quotaGuard({ action: 'daydream-notebook', isCodexModel: true, now }).check();
    expect(v.allowed).toBe(false);
    expect(v.reason).toMatch(/daily cap/);
    expect(v.remaining.todayPct).toBe(0);
    expect(v.status.meter?.week).toMatchObject({ usedPercent: 40, ours: 12 });
  });

  it('blocks on the five-hour cap', async () => {
    q.usage = usage(80, 5);
    q.ours = [1, 1, 7];
    q.all = [100, 100, 10];
    const v = await quotaGuard({ action: 'daydream-mail', isCodexModel: true, now }).check();
    expect(v.allowed).toBe(false);
    expect(v.status.spentThisWindowPct).toBe(56);
  });

  it('counts today from local midnight, or from when the week began if that was later', async () => {
    const reset = now.getTime() + 7 * 86_400_000 - 3_600_000; // the week began at 11:00
    q.usage = { limitReached: false, windows: [{ usedPercent: 1, windowSeconds: 604_800, resetAt: reset }] };
    await quotaGuard({ action: 'daydream-mail', isCodexModel: true, now }).check();
    expect(q.asked[0][1].toISOString()).toBe('2026-08-26T11:00:00.000Z');
    q.usage = usage(1, 1);
    await quotaGuard({ action: 'daydream-mail', isCodexModel: true, now }).check();
    expect(q.asked[1][1].toISOString()).toBe('2026-08-25T23:00:00.000Z');
  });

  it('says what one run used, however small', async () => {
    q.usage = usage(20, 30);
    q.ours = [2, 0, 0];
    q.all = [2, 1000, 100];
    const g = quotaGuard({ action: 'daydream-think', isCodexModel: true });
    await g.begin();
    const spend = await g.end();
    expect(spend).toEqual({ weeklyPct: 0.06, fiveHourPct: 0.4 });
    expect(g.spent).toEqual(spend);
  });
});

describe('SPENDING_ACTIONS covers every activity that has a guard', () => {
  // The omission has happened three times (hypothesise + spend, then memory +
  // notebook) and the symptom is silence: nothing ever stops the activity. So the list is checked against the code, not memory.
  const dir = join(process.cwd(), 'src/lib/heartbeat/activities');
  const files = readdirSync(dir).filter((f) => f.endsWith('.ts') && !f.endsWith('.test.ts'));
  const spenders = files
    .map((f) => ({ f, src: readFileSync(join(dir, f), 'utf8') }))
    .filter(({ src }) => /\b(quotaGuard)\b/.test(src));

  it('finds the spenders it is guarding (the scan is not vacuous)', () => {
    expect(spenders.map((s) => s.f)).toEqual(
      expect.arrayContaining(['daydream-memory.ts', 'daydream-notebook.ts', 'daydream-think.ts']),
    );
  });

  it.each(spenders.map((s) => [s.f, s.src] as const))('%s is named in SPENDING_ACTIONS', (_f, src) => {
    const name =
      src.match(/const NAME = '([^']+)'/)?.[1] ?? src.match(/\bname:\s*'([^']+)'/)?.[1] ?? null;
    expect(name).not.toBeNull();
    expect(SPENDING_ACTIONS as readonly string[]).toContain(name);
  });
});
