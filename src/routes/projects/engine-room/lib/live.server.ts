// live.server.ts — the study's live numbers. Counts only.
//
// This is a public page, so the rule is narrow and absolute: a count, a stage name or a
// weekly total may leave the server; a note's words, a title, a link, a path or a person
// may not. Breakdowns by life area are left out too, because "how many health notes this
// week" says something about a person that "how many notes" doesn't.
//
// Each block is fetched on its own and fails on its own: a missing table or a cold database
// renders as a dash on that one figure, never as an error page. Results are memoised for
// five minutes per process, behind the layout's ten-minute edge cache.

import { isNull, sql } from 'drizzle-orm';
import { db } from '$lib/db';
import { codegraphLessons } from '$lib/db/schema';
import { loadImpact } from '$lib/daydream/impact.server';
import { loadRegister } from '$lib/daydream/register.server';
import { trackerViews } from '$lib/daydream/act/track.server';
import type { HandoffState } from '$lib/selfimprove/handoff';
import { loadQueue } from '$lib/site-review/queue.server';

export interface LiveDaydream {
  windowDays: number;
  noticed: number;
  rated: number;
  hitRate: number | null;
  funnel: { spotted: number; decided: number; useful: number; actedOn: number; result: number };
  weeks: Array<{ start: string; useful: number; notUseful: number; undecided: number }>;
  checks: { awaiting: number; running: number; completed: number };
  /** Solutions, steps and follow-ups carried out, and trackers still running. Null when unreadable. */
  solutions: { carriedOut: number; trackersRunning: number } | null;
}

export interface LiveBuild {
  lanes: Partial<Record<HandoffState, number>>;
  /** Ideas said yes to, wherever each has got to. */
  accepted: number;
  /** Live ones whose month is up, and how many of those did what they were for. */
  checked: { of: number; worked: number };
  lessons: number | null;
}

export interface Live {
  at: string;
  daydream: LiveDaydream | null;
  build: LiveBuild | null;
}

const TTL_MS = 5 * 60_000;
let memo: { at: number; value: Live } | null = null;

async function daydream(now: Date): Promise<LiveDaydream | null> {
  try {
    const { impact } = await loadImpact(now);
    return {
      windowDays: impact.windowDays,
      noticed: impact.current.noticed,
      rated: impact.current.rated,
      hitRate: impact.current.hitRate,
      funnel: { ...impact.funnel },
      weeks: impact.weeks.map((w) => ({ start: w.start, useful: w.useful, notUseful: w.notUseful, undecided: w.undecided })),
      checks: { ...impact.checks },
      solutions: await solutions(now),
    };
  } catch (err) {
    console.error('[engine-room] live daydream counts unavailable:', err instanceof Error ? err.message : err);
    return null;
  }
}

async function solutions(now: Date): Promise<LiveDaydream['solutions']> {
  try {
    // loadRegisterRoom() reads a page of the register for the room; a count must not stop at a page.
    const [entries, trackers] = await Promise.all([loadRegister(100_000), trackerViews(now)]);
    const running = trackers.filter((t) => !t.stoppedAt && t.progress.status === 'running').length;
    return { carriedOut: entries.length, trackersRunning: running };
  } catch (err) {
    console.error('[engine-room] live solution counts unavailable:', err instanceof Error ? err.message : err);
    return null;
  }
}

async function build(): Promise<LiveBuild | null> {
  try {
    const items = await loadQueue({ live: true });
    const lanes: LiveBuild['lanes'] = {};
    const checked = { of: 0, worked: 0 };
    for (const { handoff } of items) {
      lanes[handoff.state] = (lanes[handoff.state] ?? 0) + 1;
      if (!handoff.worked) continue;
      checked.of += 1;
      if (handoff.worked.result === 'worked') checked.worked += 1;
    }
    let lessons: number | null = null;
    try {
      const [r] = await db.select({ n: sql<number>`count(*)::int` }).from(codegraphLessons).where(isNull(codegraphLessons.retiredAt));
      lessons = r?.n ?? 0;
    } catch {
      lessons = null;
    }
    return { lanes, accepted: items.length, checked, lessons };
  } catch (err) {
    console.error('[engine-room] live build counts unavailable:', err instanceof Error ? err.message : err);
    return null;
  }
}

export async function loadLive(now = new Date()): Promise<Live> {
  if (memo && now.getTime() - memo.at < TTL_MS) return memo.value;
  const [d, b] = await Promise.all([daydream(now), build()]);
  const value: Live = { at: now.toISOString(), daydream: d, build: b };
  memo = { at: now.getTime(), value };
  return value;
}
