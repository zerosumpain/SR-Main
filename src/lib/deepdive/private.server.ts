/**
 * Research that read the owner's own files.
 *
 * What such a run found may say what is in them, so none of it may reach a
 * search, or anyone holding a link.
 */
import { and, inArray, sql } from 'drizzle-orm';
import { db } from '$lib/db';
import { researchSessions, sources } from '$lib/db/schema';

/**
 * Every run that may say what is in the owner's files: it read one, or any run
 * it follows, however far back, did and handed on what it found. A subquery of
 * ids, so a search can leave them out before its limit.
 */
// UNION, not UNION ALL: a loop of parents ends instead of running for ever.
export const PRIVATE_RUN_IDS = sql`(
  with recursive kept(id) as (
    select ${sources.sessionId} from ${sources} where ${sources.url} like 'drive:%'
    union
    select ${researchSessions.id} from ${researchSessions} join kept on ${researchSessions.parentSessionId} = kept.id
  )
  select id from kept)`;

/** Which of these runs are among them. */
export async function privateRuns(sessionIds: string[]): Promise<Set<string>> {
  if (!sessionIds.length) return new Set();
  const rows = await db
    .select({ id: researchSessions.id })
    .from(researchSessions)
    .where(and(inArray(researchSessions.id, sessionIds), sql`${researchSessions.id} in ${PRIVATE_RUN_IDS}`));
  return new Set(rows.map((r) => r.id));
}

export const usesPrivate = async (sessionId: string): Promise<boolean> => (await privateRuns([sessionId])).has(sessionId);

/** Said when somebody asks to follow up a part of a run that may say what is in those files. */
export const RESTS_ON_PRIVATE = 'This rests on files of your own, so it cannot be looked up on the web from here. Ask it as a new question in your own words.';

/** Taken from what the parent run found, and not from what somebody typed. */
const FROM_PARENT = [
  'parentFindings', 'factContents', 'entityNames', 'clusterTitle', 'clusterSummary', 'gapDescription', 'hypothesisText', 'suggestedQueries',
];

/**
 * A run's background as any step that writes searches may see it. Asked each time
 * it is read, not when it is stored: the parent may be given a file later.
 */
export async function openSeed(run: { seedContext: unknown; parentSessionId: string | null }): Promise<Record<string, unknown>> {
  const seed = run.seedContext && typeof run.seedContext === 'object' ? (run.seedContext as Record<string, unknown>) : {};
  // What intel commissions may hold anything it knows; the question itself says what to look for.
  if (seed.fromIntel) return {};
  if (!run.parentSessionId || !(await usesPrivate(run.parentSessionId))) return seed;
  return Object.fromEntries(Object.entries(seed).filter(([key]) => !FROM_PARENT.includes(key)));
}
