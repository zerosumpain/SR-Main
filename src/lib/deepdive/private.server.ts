/**
 * Research that read the owner's own files.
 *
 * What such a run found may say what is in them, so none of it may reach a
 * search, or anyone holding a link.
 */
import { and, eq, like } from 'drizzle-orm';
import { db } from '$lib/db';
import { sources } from '$lib/db/schema';

export async function usesPrivate(sessionId: string): Promise<boolean> {
  const [r] = await db
    .select({ id: sources.id })
    .from(sources)
    .where(and(eq(sources.sessionId, sessionId), like(sources.url, 'drive:%')))
    .limit(1);
  return !!r;
}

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
