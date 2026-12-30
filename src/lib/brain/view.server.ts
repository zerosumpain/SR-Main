// src/lib/brain/view.server.ts
//
// jkai's mind as one view: what the Studio and the Factory are drawn from, for
// the owner's browser and for SR-Jkai-Core. A section that cannot be read is
// null and the rest still come. Words and counts only: no subjects, amounts or
// places, and no model call.

import { and, asc, eq, gte, sql } from 'drizzle-orm';
import { db } from '$lib/db';
import { heartbeatActions, jkaiRun } from '$lib/db/schema';
import { headline } from './headline';
import { openPlans, planSteps } from './plans.server';
import { loadFactory, startOfDay } from './factory.server';
import { readHold } from './hold.server';
import { JOBS, processOf, runsWhenHeld } from './processes';
import { loadRuns } from './runs.server';
import type { BrainSection, BrainView, NextView } from './types';

const NEXT_SHOWN = 6;
const RUN_DAYS = 3;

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

async function loadNext(): Promise<NextView[]> {
  const [rows, hold] = await Promise.all([
    db
      .select({ name: heartbeatActions.name, nextRunAt: heartbeatActions.nextRunAt })
      .from(heartbeatActions)
      .where(eq(heartbeatActions.status, 'active'))
      .orderBy(asc(heartbeatActions.nextRunAt)),
    readHold(),
  ]);
  return rows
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
}

/** Filled by the next lane (ambitions). */
async function loadAmbitions(): Promise<BrainView['ambitions']> {
  return [];
}

/** Those that want him: offered, or stopped for his answer. */
async function loadOfferedPlans(): Promise<BrainView['plans']> {
  return (await openPlans()).filter((p) => p.state !== 'running');
}

/** Filled by the next lane (what he keeps asking about). */
async function loadNoticed(): Promise<BrainView['noticed']> {
  return [];
}

const SECTIONS: { [K in BrainSection]: (now: Date, outside: Outside) => Promise<BrainView[K]> } = {
  hold: () => readHold(),
  left: (_now, outside) => outside.left(),
  ambitions: loadAmbitions,
  plans: loadOfferedPlans,
  runs: (now) => loadRuns(new Date(now.getTime() - RUN_DAYS * 86_400_000), now),
  next: async () => [...(await loadNext()), ...(await planSteps())].sort((a, b) => (a.at ?? '').localeCompare(b.at ?? '')),
  factory: (now) => loadFactory(now),
  noticed: loadNoticed,
};

/** What is on now and what today has made, for the sentence and the lines under it. */
async function loadToday(now: Date): Promise<{ on: string[]; made: number }> {
  const [on, [done]] = await Promise.all([
    db
      .select({ title: jkaiRun.title })
      .from(jkaiRun)
      .where(and(eq(jkaiRun.state, 'running'), gte(jkaiRun.aliveUntil, now))),
    db
      .select({ made: sql<number>`coalesce(sum(jsonb_array_length(${jkaiRun.made})), 0)::int` })
      .from(jkaiRun)
      .where(gte(jkaiRun.startedAt, startOfDay(now))),
  ]);
  return { on: on.map((r) => r.title), made: done?.made ?? 0 };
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
  const [today, hold, needs, ...read] = await Promise.all([
    soft('today', () => loadToday(now)),
    soft('hold', readHold),
    soft('the one list', outside.needs),
    ...sections.map((s) => soft(s, () => SECTIONS[s](now, outside) as Promise<unknown>)),
  ]);

  const lines = [
    ...(today?.on.length ? [{ label: 'On now', text: today.on.slice(0, 3).join(', ') }] : []),
    ...(today?.made ? [{ label: 'Done today', text: `${today.made} ${today.made === 1 ? 'thing' : 'things'} made` }] : []),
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
