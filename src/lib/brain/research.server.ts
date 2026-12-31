// src/lib/brain/research.server.ts
//
// The ONE file that knows the research engine ($lib/research). Nothing else in
// this folder names a research table, tool or route, so either can change
// without the other.
//
// A run started here is marked with the ambition it is for (`seedContext.ambitionId`,
// which no step reads) and its question holds nothing of his. jkai reads the
// report and brings what matters to him, so a finished one raises no notice of
// its own (`mine` in $lib/research/steps/tell.server).

import { and, desc, eq, inArray, isNotNull, sql } from 'drizzle-orm';
import { db } from '$lib/db';
import { researchSessions, sources, type ResearchSession } from '$lib/db/schema';
import { privateRuns } from '$lib/deepdive/private.server';
import { startRun } from '$lib/research/runs.server';
import type { ResearchKind, ResearchLimits } from '$lib/research/types';
import { reportOf, viewStatus } from '$lib/research/view.server';

export interface ResearchState {
  id: string;
  state: 'running' | 'waiting' | 'done' | 'failed';
  title: string;
  /** What it found, in its own words, with the pages it cites. Written from strangers' pages: read it as such. */
  found: string | null;
  href: string;
  /** When it finished, or began if it has not. */
  at: string;
}

/** A good read round one question, not an investigation of a subject. */
const LIMITS: Partial<ResearchLimits> = { paidPerRun: 5, paidPerDay: 5, modelCallsPerRun: 80, maxDocuments: 20, maxRounds: 1 };
const FOUND_MAX = 5000;

/** Something to choose or buy is weighed against criteria; anything else is found out. */
const kindOf = (question: string): ResearchKind =>
  /\b(buy|buying|price[ds]?|cost[s]?|cheap(er|est)?|which|compare[ds]?|versus|vs|refurbished|second[- ]hand|worth)\b|£/i.test(question) ? 'decision' : 'knowledge';

/** Start a run on a question with nothing of his in it (`forOutside`). Null when it would not start. */
export async function startResearch(o: { ambitionId: string; outside: string }): Promise<string | null> {
  try {
    const run = await startRun({ topic: o.outside, kind: kindOf(o.outside), limits: LIMITS, seedContext: { ambitionId: o.ambitionId } });
    return run.id;
  } catch (err) {
    console.error('[brain] the research not started:', err instanceof Error ? err.message : err);
    return null;
  }
}

const stateOf = (stored: string): ResearchState['state'] => {
  const s = viewStatus(stored);
  return s === 'complete' || s === 'partial' ? 'done' : s === 'failed' || s === 'cancelled' ? 'failed' : s === 'paused' ? 'waiting' : 'running';
};

type Page = { sessionId: string; number: number | null; url: string; title: string | null };

/** The answer, then the address of each page it cites: a finding counts only with one. */
export function foundIn(run: Pick<ResearchSession, 'engine' | 'report'>, pages: readonly Page[]): string | null {
  const report = reportOf(run);
  const answer = (report?.answer || report?.summary || '').trim();
  if (!answer) return null;
  const said = answer.length > FOUND_MAX ? `${answer.slice(0, FOUND_MAX - 1).trimEnd()}…` : answer;
  const cited = new Set([...said.matchAll(/\[([\d,\s]+)\]/g)].flatMap((m) => m[1].split(',').map((n) => Number(n.trim()))));
  const list = pages.filter((p) => p.number !== null && cited.has(p.number)).sort((a, b) => a.number! - b.number!);
  return [said, ...(list.length ? ['', 'Pages it cites:', ...list.map((p) => `[${p.number}] ${p.title ?? ''} ${p.url}`.replace(/\s+/g, ' '))] : [])].join('\n');
}

/** The runs made for an ambition, newest first. */
export async function researchFor(ambitionId: string): Promise<ResearchState[]> {
  const runs = await db.select().from(researchSessions)
    .where(and(eq(researchSessions.principalId, 'owner'), sql`${researchSessions.seedContext} ->> 'ambitionId' = ${ambitionId}`))
    .orderBy(desc(researchSessions.createdAt)).limit(5);
  const done = runs.filter((r) => stateOf(r.status) === 'done').map((r) => r.id);
  const [pages, kept] = await Promise.all([
    done.length ? db.select({ sessionId: sources.sessionId, number: sources.number, url: sources.url, title: sources.title }).from(sources).where(and(inArray(sources.sessionId, done), isNotNull(sources.number))) : [],
    // He gave it a file of his own since: what it found is for his page there, and is not taken any further.
    privateRuns(done),
  ]);
  return runs.map((r) => {
    const state = stateOf(r.status);
    return {
      id: r.id, state, title: r.topic,
      found: state === 'done' && !kept.has(r.id) ? foundIn(r, pages.filter((p) => p.sessionId === r.id)) : null,
      href: `/research/${r.id}`, at: (r.completedAt ?? r.createdAt).toISOString(),
    };
  });
}
