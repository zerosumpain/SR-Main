// src/lib/daydream/budget.ts
//
// How much of the Codex subscription daydreaming is allowed to spend, and how
// hard it should be working right now.
//
// Two caps, both set by the owner (2026-08-26):
//
//   • no more than 10% of the WEEKLY allowance in any one day
//   • no more than 50% of the current 5-HOUR window
//
// and a standing instruction to run CLOSE to those limits rather than far
// under them. So this module does two jobs: it refuses work that would breach a
// cap, and it tells the composer how deeply to work when there is headroom
// going spare.
//
// ── The thing to be clear about ──────────────────────────────────────────────
//
// Spare budget buys more THINKING, never more TALKING. Delivery rate limits
// live in deliver.ts and are not affected by any of this. A proactive assistant
// that fires thirty times a day gets muted forever, and "we had quota left" is
// not a reason to interrupt someone. What extra budget actually buys:
// verification passes that drop candidates whose evidence does not check out,
// scoring more candidates so the best one is chosen rather than the first one
// over the line, and phrasing thoughts that will only ever appear on the page.
// All of that raises precision. None of it raises volume.
//
// ── How spend is attributed ──────────────────────────────────────────────────
//
// The subscription reports rate-limit WINDOWS, each as one percentage for the
// whole account. Daydreaming's own share is its part of the tokens the account
// spent in that window, off the site's ledger (`usage.ts`).
//
// Until 2026-12-27 it was the DIFFERENCE in that percentage across each run. The
// percentage comes in whole numbers and a run is a few hundredths of one; worse,
// after the site moved to its own user it could not read the meter at all. Every
// run was recorded as nought, and neither cap could ever be reached.

import type { GuardVerdict, SpendGuard } from '$lib/costs/guard';
import { LOCAL_TZ, localDayStart } from './types';
import { partOf } from './usage';

/** Owner's caps. Percentage POINTS of each window, not of what remains. */
export const DAILY_WEEKLY_CAP_PCT = 10;
export const FIVE_HOUR_CAP_PCT = 50;

/** Window lengths as ChatGPT reports them. */
export const FIVE_HOUR_SECONDS = 18_000;
export const WEEKLY_SECONDS = 604_800;

/**
 * Every daydream action that can spend, and so has to ask before it does.
 *
 * `quotaGuard` takes one of these names and no other. What was spent is counted
 * from the calls themselves, by their tag (`usage.server.ts`), so an action
 * missing here is still counted; what it would miss is being stopped.
 *
 * The retired actions (P4 of the 2026-09-25 simplification) stay listed for the
 * pages that read their pulses.
 */
export const SPENDING_ACTIONS = [
  'daydream-compose',
  // The appetite scan, retired by D3 (2026-09-26) along with the rest of the
  // retired actions above: kept for its pulses still inside the window.
  'daydream-appetite',
  'daydream-offers',
  'daydream-rulesmith',
  'daydream-hypothesise',
  'daydream-spend',
  'daydream-ponder',
  // The think loop (spec 2026-09-25): a tool loop of up to six model calls a
  // cycle, every 45 minutes. In this list from its first commit — the
  // omission has happened twice before and the symptom is silence.
  'daydream-think',
  // The mail backlog drain (spec 2026-11-15): a think cycle over backlog items,
  // every 30 minutes while there is a queue.
  'daydream-mail',
  // What goes together across streams (2026-12-25): hourly, only when there is a new group.
  'daydream-joined',
  // The home screens' check and the diary's reading (2026-12-27): hourly, and only what has changed.
  'home-check',
  // A voucher for a shop he is standing in (2026-12-25): only when an email matches the place.
  'daydream-here',
  // Looks set off by a moment (2026-12-27): only when one has come and something bears on it.
  'daydream-habits',
  // What today comes down to, once before the morning message (2026-12-27): one call.
  'daydream-brief',
  // The news read for him, twice a day: one call to pick, then one a note and its second look.
  'daydream-news',
  // The best leads, thought through in SR-Jkai-Core (2026-12-27). Its calls are made there, tagged `daydream-proposal`.
  'daydream-propose',
  // Another look at a question from his chats, thought through in SR-Jkai-Core (2026-12-27). Its calls are made there under this name.
  'daydream-mull',
  // A look at one of his ambitions: three calls, tagged with this name (`brain/look.server`).
  'daydream-ambition',
  // One surface of the site a day, two models (2026-12-23).
  'daydream-site-review',
  'daydream-weekly',
  // Memory consolidation and the notebook reader both called budgetStatus and
  // wrote `details.quota` from their first commits, and neither was listed
  // here until 2026-09-26 — the third time an omission hid spend from the caps.
  // A structural test (budget.test.ts) now fails the build when an activity
  // reads the quota meter without being named in this list.
  'daydream-memory',
  'daydream-notebook',
  // NOT here, deliberately: daydream-improve and daydream-doctor. Both carry a
  // per-run CASH cap (createRunBudget in $lib/costs), run overnight, and
  // counting them against these percentage caps would starve the day loop of
  // the allowance they spent at 03:00. Reversible by adding them (2026-09-26).
  // The reviewer is xhigh reasoning with a tool loop, on every thought — the
  // most expensive thing on this list by some distance. Omitting an action here
  // has happened twice before (hypothesise and spend both ran outside the caps
  // until 2026-08-27) and the symptom is silence: the quota drains and nothing
  // reports why.
  'daydream-review',
] as const;

export type SpendingAction = (typeof SPENDING_ACTIONS)[number];

/**
 * Hours the owner is plausibly awake, used to pace the daily allowance.
 *
 * Pacing against the full 24 hours would leave most of the budget unspent by
 * bedtime and then burn it overnight, which is both useless and the opposite of
 * what "close to the limit" is asking for.
 */
export const ACTIVE_HOURS = { start: 7, end: 23 };

export type Depth = 'minimal' | 'standard' | 'deep';

export interface DepthPlan {
  depth: Depth;
  /** How many candidates may be composed this run. */
  maxCandidates: number;
  /** Whether to run a second call that checks the phrasing against the
   *  evidence and drops it if it does not hold up. */
  verify: boolean;
  /** Whether to compose thoughts that will only ever reach the page. */
  composeSilent: boolean;
}

export const DEPTH_PLANS: Record<Depth, DepthPlan> = {
  minimal: { depth: 'minimal', maxCandidates: 1, verify: false, composeSilent: false },
  standard: { depth: 'standard', maxCandidates: 2, verify: true, composeSilent: false },
  deep: { depth: 'deep', maxCandidates: 3, verify: true, composeSilent: true },
};

export interface QuotaSpend {
  weeklyPct: number;
  fiveHourPct: number;
}

export const ZERO_SPEND: QuotaSpend = { weeklyPct: 0, fiveHourPct: 0 };

export interface BudgetStatus {
  /** False when the resolved model is not a Codex one — there is no
   *  subscription window to protect and these caps do not apply. */
  applies: boolean;
  /** Null when the usage endpoint could not be read. */
  reachable: boolean;
  spentTodayWeeklyPct: number;
  spentThisWindowPct: number;
  dailyCapPct: number;
  fiveHourCapPct: number;
  remainingTodayPct: number;
  remainingWindowPct: number;
  /** Where the day's burn SHOULD be by now if it is to finish near the cap. */
  pacedTargetPct: number;
  /** True when a cap is already reached and nothing may run. */
  blocked: boolean;
  blockedReason: string | null;
  plan: DepthPlan;
  /** The account's own figures, and daydream's part of the week. Null when they could not be read. */
  meter: { week: Window & { ours: number } | null; fiveHour: Window | null } | null;
}

type Window = { usedPercent: number; windowSeconds: number; resetAt: number | null };

/** Local hour, for pacing against the owner's day rather than UTC's. */
export function localHourOf(now: Date, tz = LOCAL_TZ): number {
  const hh = new Intl.DateTimeFormat('en-GB', {
    timeZone: tz,
    hour: '2-digit',
    hour12: false,
  }).format(now);
  return Number(hh) % 24;
}

// Moved to $lib/home/presence/types (location left daydream); re-exported so
// existing importers keep working.
export { localDayStart };

/**
 * How far through the paced day we are, 0..1.
 *
 * Before the active window opens this is 0, after it closes it is 1, so the
 * whole allowance is notionally available by the end of the evening and none of
 * it is expected to be spent at 4am.
 */
export function dayProgress(now: Date, hours = ACTIVE_HOURS): number {
  const h = localHourOf(now);
  if (h < hours.start) return 0;
  if (h >= hours.end) return 1;
  return (h - hours.start) / (hours.end - hours.start);
}

/** Pull the two windows out of whatever the usage endpoint reported. */
export function pickWindows(windows: Array<{ usedPercent: number; windowSeconds: number; resetAt: number | null }>) {
  const near = (target: number) =>
    windows.find((w) => Math.abs(w.windowSeconds - target) < target * 0.2) ?? null;
  return { fiveHour: near(FIVE_HOUR_SECONDS), weekly: near(WEEKLY_SECONDS) };
}

/**
 * When did the current window start?
 *
 * Derived from the window's own `resetAt` where it reports one; otherwise
 * assumed to have started a whole window ago, which over-counts our spend (it may
 * sweep in a previous window's) and so errs toward backing off.
 */
export function windowStart(resetAt: number | null, now: Date, seconds = FIVE_HOUR_SECONDS): Date {
  if (resetAt && Number.isFinite(resetAt) && resetAt > now.getTime()) {
    return new Date(resetAt - seconds * 1000);
  }
  return new Date(now.getTime() - seconds * 1000);
}

/**
 * Choose how hard to work.
 *
 * Behind the paced target → go deeper, because the allowance is there to be
 * used and unspent quota buys nothing. At or past it → minimal. Past a cap →
 * blocked entirely.
 */
export function planDepth(
  remainingTodayPct: number,
  remainingWindowPct: number,
  spentTodayPct: number,
  pacedTargetPct: number,
): DepthPlan {
  // Never start work that could not finish inside what is left.
  if (remainingTodayPct <= 0.15 || remainingWindowPct <= 0.15) return DEPTH_PLANS.minimal;

  const behind = pacedTargetPct - spentTodayPct;
  if (behind > pacedTargetPct * 0.5 && remainingTodayPct > 2) return DEPTH_PLANS.deep;
  if (behind > 0 && remainingTodayPct > 1) return DEPTH_PLANS.standard;
  return DEPTH_PLANS.minimal;
}

/**
 * How much of each cap has to be LEFT before an optional extra model call —
 * thinking rather than talking — is affordable. A share of the cap, not an
 * absolute percentage, so it still means the same thing if the caps move.
 */
export const THINKING_HEADROOM_SHARE = 0.25;

/**
 * Is there genuinely room to spend an extra call on thinking harder?
 *
 * ── Why this is not `plan.depth === 'deep'` ────────────────────────────────
 *
 * That was the first gate on the ponder adversary pass, and it was wrong.
 * `pickDepth` asks a PACING question — "are we behind where the day's burn
 * should be by now?" — and pacing runs against waking hours, 07:00 to 23:00.
 * The overnight jobs (improve at 02:30, rulesmith at 04:00, doctor at 05:00,
 * bank at 05:00) all spend BEFORE that window opens, against a paced target of
 * approximately zero. So at 07:00 the day is always "ahead of pace", every
 * morning cycle resolved to `minimal`, and the second pass only ever ran in
 * the evening. Measured 2026-09-17: ponder `deep` at 20:01, `minimal` at 06:00
 * and 06:39.
 *
 * Headroom is a different question from pace, and it is the right one here. An
 * extra call is affordable when a real slice of both caps is still unspent,
 * whatever time of day it is and whatever the overnight jobs did.
 *
 * Conservative in all three of the ways this file is conservative elsewhere:
 * a non-Codex model means the spend is cash rather than slack, so the answer
 * is no; an unreadable meter means minimum, never a guess; and a blocked
 * budget is obviously no.
 */
export function hasThinkingHeadroom(s: BudgetStatus): boolean {
  if (!s.applies || !s.reachable || s.blocked) return false;
  if (s.dailyCapPct <= 0 || s.fiveHourCapPct <= 0) return false;
  return (
    s.remainingTodayPct >= s.dailyCapPct * THINKING_HEADROOM_SHARE &&
    s.remainingWindowPct >= s.fiveHourCapPct * THINKING_HEADROOM_SHARE
  );
}

/**
 * The whole picture, ready for the composer and for the ledger page.
 *
 * `applies: false` when the daydream workload resolves to a non-Codex model —
 * there is no subscription window to protect, the spend is cash instead, and
 * these particular caps would be measuring nothing.
 */
export async function budgetStatus(opts: {
  now?: Date;
  isCodexModel: boolean;
}): Promise<BudgetStatus> {
  const now = opts.now ?? new Date();
  const base = {
    dailyCapPct: DAILY_WEEKLY_CAP_PCT,
    fiveHourCapPct: FIVE_HOUR_CAP_PCT,
    spentTodayWeeklyPct: 0,
    spentThisWindowPct: 0,
    remainingTodayPct: DAILY_WEEKLY_CAP_PCT,
    remainingWindowPct: FIVE_HOUR_CAP_PCT,
    pacedTargetPct: 0,
    meter: null,
  };

  if (!opts.isCodexModel) {
    return {
      ...base,
      applies: false,
      reachable: false,
      blocked: false,
      blockedReason: null,
      plan: DEPTH_PLANS.standard,
    };
  }

  const { getCodexUsage } = await import('$lib/server/models/codex-usage');
  const usage = await getCodexUsage();
  const spend = usage && (await spendOf(usage.windows, now).catch((err: unknown) => {
    console.error('[daydream] its part of the allowance not counted:', err instanceof Error ? err.message : err);
    return null;
  }));

  if (!usage || !spend) {
    // Cannot see the meter. Work at minimum depth rather than stopping: the
    // caps exist to protect a shared quota, and refusing to run at all because
    // a status endpoint blipped would make an unreachable page into an outage.
    return {
      ...base,
      applies: true,
      reachable: false,
      blocked: false,
      blockedReason: null,
      plan: DEPTH_PLANS.minimal,
    };
  }

  const { fiveHour, weekly } = spend;
  const remainingTodayPct = Math.max(0, DAILY_WEEKLY_CAP_PCT - spend.today);
  const remainingWindowPct = Math.max(0, FIVE_HOUR_CAP_PCT - spend.window);
  const pacedTargetPct = DAILY_WEEKLY_CAP_PCT * dayProgress(now);

  let blockedReason: string | null = null;
  if (usage.limitReached) {
    blockedReason = 'the subscription window is exhausted';
  } else if (remainingTodayPct <= 0) {
    blockedReason = `daily cap reached (${DAILY_WEEKLY_CAP_PCT}% of the weekly allowance)`;
  } else if (remainingWindowPct <= 0) {
    blockedReason = `5-hour cap reached (${FIVE_HOUR_CAP_PCT}% of this window)`;
  } else if (weekly && weekly.usedPercent >= 98) {
    // Nothing to do with our share — the account itself is nearly out, and a
    // background job should be the first thing to stand down, not the last.
    blockedReason = 'the weekly subscription allowance is nearly gone';
  }

  return {
    applies: true,
    reachable: true,
    spentTodayWeeklyPct: round3(spend.today),
    spentThisWindowPct: round3(spend.window),
    dailyCapPct: DAILY_WEEKLY_CAP_PCT,
    fiveHourCapPct: FIVE_HOUR_CAP_PCT,
    remainingTodayPct: round3(remainingTodayPct),
    remainingWindowPct: round3(remainingWindowPct),
    pacedTargetPct: round3(pacedTargetPct),
    blocked: blockedReason != null,
    blockedReason,
    plan: blockedReason
      ? DEPTH_PLANS.minimal
      : planDepth(remainingTodayPct, remainingWindowPct, spend.today, pacedTargetPct),
    meter: { week: weekly && { ...weekly, ours: round3(spend.week) }, fiveHour },
  };
}

/** Has it used more of today's allowance than the time of day has earned? Never so when there is nothing to measure. */
export const aheadOfTheDay = (s: Pick<BudgetStatus, 'applies' | 'reachable' | 'spentTodayWeeklyPct' | 'pacedTargetPct'>): boolean =>
  s.applies && s.reachable && s.spentTodayWeeklyPct > s.pacedTargetPct;

function round3(n: number): number {
  return Math.round(n * 1000) / 1000;
}

/** Daydream's part of each window, in percentage points of it. */
export async function spendOf(windows: Window[], now: Date): Promise<{ week: number; today: number; window: number; weekly: Window | null; fiveHour: Window | null }> {
  const { fiveHour, weekly } = pickWindows(windows);
  const weekFrom = windowStart(weekly?.resetAt ?? null, now, WEEKLY_SECONDS);
  // A week that began this morning has no yesterday in it.
  const todayFrom = new Date(Math.max(weekFrom.getTime(), localDayStart(now).getTime()));
  const { weightsSince } = await import('./usage.server');
  const { ours, all } = await weightsSince([weekFrom, todayFrom, windowStart(fiveHour?.resetAt ?? null, now)]);
  return {
    week: partOf(weekly?.usedPercent ?? 0, ours[0], all[0]),
    today: partOf(weekly?.usedPercent ?? 0, ours[1], all[0]),
    window: partOf(fiveHour?.usedPercent ?? 0, ours[2], all[2]),
    weekly, fiveHour,
  };
}

/** The same sum for one run. */
async function runSpend(from: Date, now = new Date()): Promise<QuotaSpend> {
  const { getCodexUsage } = await import('$lib/server/models/codex-usage');
  const usage = await getCodexUsage();
  if (!usage) return { ...ZERO_SPEND };
  const { fiveHour, weekly } = pickWindows(usage.windows);
  const { weightsSince } = await import('./usage.server');
  const { ours, all } = await weightsSince([from, windowStart(weekly?.resetAt ?? null, now, WEEKLY_SECONDS), windowStart(fiveHour?.resetAt ?? null, now)]);
  return { weeklyPct: round3(partOf(weekly?.usedPercent ?? 0, ours[0], all[1])), fiveHourPct: round3(partOf(fiveHour?.usedPercent ?? 0, ours[0], all[2])) };
}

// ── The activity-facing guard ────────────────────────────────────────────────

export interface QuotaVerdict extends GuardVerdict {
  /** The full picture, for `details.budget` and the depth plan. */
  status: BudgetStatus;
}

export interface QuotaGuard extends SpendGuard<QuotaSpend> {
  readonly action: SpendingAction;
  check(): Promise<QuotaVerdict>;
  /** Mark the time before the work. A no-op on a non-Codex model. */
  begin(): Promise<void>;
  /** What daydream has spent since `begin`, for the pulse's `details.quota`: for reading later. The caps count the calls. */
  end(): Promise<QuotaSpend>;
  /** Everything recorded on this guard so far. */
  readonly spent: QuotaSpend;
}

/**
 * Asking before, and saying what it cost after, in one place. `action` is typed to
 * SPENDING_ACTIONS, so an activity that is not in the list cannot have a guard.
 */
export function quotaGuard(opts: {
  action: SpendingAction;
  isCodexModel: boolean;
  now?: Date;
}): QuotaGuard {
  let from: Date | null = null;
  const spent: QuotaSpend = { ...ZERO_SPEND };

  const guard: QuotaGuard = {
    action: opts.action,
    spent,
    async check() {
      const status = await budgetStatus({ now: opts.now, isCodexModel: opts.isCodexModel });
      return {
        allowed: !status.blocked,
        reason: status.blockedReason,
        remaining: {
          todayPct: status.remainingTodayPct,
          windowPct: status.remainingWindowPct,
        },
        // The windows roll: a blocked tick is retried on the next one.
        terminal: false,
        status,
      };
    },
    record(u) {
      spent.weeklyPct = round3(spent.weeklyPct + u.weeklyPct);
      spent.fiveHourPct = round3(spent.fiveHourPct + u.fiveHourPct);
    },
    async begin() {
      from = opts.isCodexModel ? new Date() : null;
    },
    async end() {
      if (!from) return { ...ZERO_SPEND };
      const spend = await runSpend(from).catch(() => ({ ...ZERO_SPEND }));
      guard.record(spend);
      return spend;
    },
  };
  return guard;
}
