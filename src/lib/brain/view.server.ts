// src/lib/brain/view.server.ts
//
// jkai's mind as one view: what the Studio and the Factory are drawn from, for
// the owner's browser and for SR-Jkai-Core. A section that cannot be read is
// null and the rest still come. The headline and lines are words and counts
// only: no subjects, amounts or places. No model call.

import { and, asc, eq, gte, sql } from 'drizzle-orm';
import { db } from '$lib/db';
import { heartbeatActions, jkaiRun } from '$lib/db/schema';
import { listAmbitions, viewsOf } from './ambitions.server';
import { headline } from './headline';
import { openPlans, planSteps } from './plans.server';
import { loadFactory, startOfDay } from './factory.server';
import { readHold } from './hold.server';
import { noticed } from './noticed.server';
import { JOBS, PLAN_WORK, processOf, runsWhenHeld } from './processes';
import { sinceLines } from './roundup.server';
import { loadRuns } from './runs.server';
import type { BrainSection, BrainView, NextView } from './types';

const NEXT_SHOWN = 6;
const RUN_DAYS = 3;
/** A met one stays on show this long. */
const MET_DAYS = 30;

/**
 * The two answers that come from elsewhere on the site, handed in by the routes
 * (`$lib/today/brain-outside.server`): the list and the allowance both read this
 * folder's work, so it cannot read them without a circle. Unhanded, unknown.
 */
export interface Outside {
  /** How many things are on the one list. */
  needs: () => Promise<number | null>;
  /** Percent of the week's allowance not yet used. */
  left: () => Promise<number | null>;
}

const UNKNOWN: Outside = { needs: async () => null, left: async () => null };

/** Each active ambition's next look. None while everything is on hold. */
async function nextLooks(held: boolean): Promise<NextView[]> {
  if (held) return [];
  return (await listAmbitions({ states: ['active'] })).map((a) => ({
    id: `look:${a.id}`,
    ambitionId: a.id,
    title: a.words,
    detail: 'A look at this',
    at: a.nextLookAt?.toISOString() ?? null,
    waits: 'time' as const,
    planId: null,
  }));
}

async function loadNext(): Promise<NextView[]> {
  const [rows, hold] = await Promise.all([
    db
      .select({ name: heartbeatActions.name, nextRunAt: heartbeatActions.nextRunAt })
      .from(heartbeatActions)
      .where(eq(heartbeatActions.status, 'active'))
      .orderBy(asc(heartbeatActions.nextRunAt)),
    readHold(),
  ]);
  const jobs = rows
    .filter((r) => JOBS[r.name]?.next && !(hold.on && !runsWhenHeld(r.name)))
    .slice(0, NEXT_SHOWN)
    .map((r) => ({
      id: r.name,
      ambitionId: null,
      title: JOBS[r.name].title,
      detail: processOf(r.name)?.label ?? null,
      at: r.nextRunAt?.toISOString() ?? null,
      waits: 'time' as const,
      planId: null,
    }));
  return [...jobs, ...(await nextLooks(hold.on))].sort((a, b) => (a.at ?? '').localeCompare(b.at ?? ''));
}

async function loadAmbitions(now: Date): Promise<BrainView['ambitions']> {
  const since = now.getTime() - MET_DAYS * 86_400_000;
  const all = await listAmbitions({ states: ['active', 'resting', 'met'] });
  return viewsOf(all.filter((a) => a.state !== 'met' || (a.endedAt?.getTime() ?? 0) >= since), now);
}

/** Those that want him: offered, or stopped for his answer. */
async function loadOfferedPlans(): Promise<BrainView['plans']> {
  return (await openPlans()).filter((p) => p.state !== 'running');
}

const SECTIONS: { [K in BrainSection]: (now: Date, outside: Outside) => Promise<BrainView[K]> } = {
  hold: () => readHold(),
  left: (_now, outside) => outside.left(),
  ambitions: loadAmbitions,
  plans: loadOfferedPlans,
  runs: (now) => loadRuns(new Date(now.getTime() - RUN_DAYS * 86_400_000), now),
  next: async () => [...(await loadNext()), ...(await planSteps())].sort((a, b) => (a.at ?? '').localeCompare(b.at ?? '')),
  factory: (now) => loadFactory(now),
  noticed: (now) => noticed(now),
};

/** What is on now and what today has made, for the sentence and the lines under it. */
async function loadToday(now: Date): Promise<{ on: string[]; made: number }> {
  const [on, [done]] = await Promise.all([
    db
      .select({ title: jkaiRun.title, planId: jkaiRun.planId })
      .from(jkaiRun)
      .where(and(eq(jkaiRun.state, 'running'), gte(jkaiRun.aliveUntil, now))),
    db
      .select({ made: sql<number>`coalesce(sum(jsonb_array_length(${jkaiRun.made})), 0)::int` })
      .from(jkaiRun)
      .where(gte(jkaiRun.startedAt, startOfDay(now))),
  ]);
  // A plan's run is called what the plan is called, which says what it is about.
  return { on: on.map((r) => (r.planId ? PLAN_WORK : r.title)), made: done?.made ?? 0 };
}

export async function loadBrain(sections: readonly BrainSection[], outside: Outside = UNKNOWN, now = new Date()): Promise<Partial<BrainView>> {
  const soft = async <T>(what: string, read: () => Promise<T>): Promise<T | null> => {
    try {
      return await read();
    } catch (err) {
      console.error(`[brain] ${what} not read:`, err instanceof Error ? err.message : err);
      return null;
    }
  };
  const [today, since, hold, needs, ...read] = await Promise.all([
    soft('today', () => loadToday(now)),
    // Only with an ambition on: with none, the lines are as they were.
    soft('since you looked', async () => ((await listAmbitions({ states: ['active'] })).length ? sinceLines(now) : [])),
    soft('hold', readHold),
    soft('the one list', outside.needs),
    ...sections.map((s) => soft(s, () => SECTIONS[s](now, outside) as Promise<unknown>)),
  ]);

  const lines = [
    ...(today?.on.length ? [{ label: 'On now', text: today.on.slice(0, 3).join(', ') }] : []),
    ...(today?.made ? [{ label: 'Done today', text: `${today.made} ${today.made === 1 ? 'thing' : 'things'} made` }] : []),
    ...(since ?? []),
  ];
  return {
    at: now.toISOString(),
    headline: hold && today ? headline({ needs, running: today.on.length, held: hold.on }) : 'This could not be read just now.',
    lines,
    ...Object.fromEntries(sections.map((s, i) => [s, read[i]])),
  };
}

/** `?sections=a,b`: the known ones asked for, or all of them. */
export function sectionsFrom(url: URL, all: readonly BrainSection[]): BrainSection[] {
  const asked = url.searchParams.get('sections');
  if (!asked) return [...all];
  const want = new Set(asked.split(','));
  return all.filter((s) => want.has(s));
}
