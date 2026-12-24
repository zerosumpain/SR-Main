/**
 * Reads the places /releases/work joins. Each is read on its own, so GitHub being
 * away still leaves the queue on the page, and says so. OWNER DATA throughout.
 *
 * It sits with its route because $lib/site-review already reads $lib/releases.
 */
import { desc, gte } from 'drizzle-orm';
import { db } from '$lib/db';
import { releases } from '$lib/db/schema';
import { loadPullDesk, mergeVerdict } from '$lib/github/pull-desk.server';
import { loadQueue } from '$lib/site-review/queue.server';
import { buildDesk, type LoadedDesk, type ReleasedPull } from '$lib/releases/desk';

/** Which pull requests the release log has seen go out lately. */
async function loadReleased(now: number): Promise<ReleasedPull[]> {
  const rows = await db
    .select({ repo: releases.repo, version: releases.version, at: releases.deployedAt, stats: releases.stats })
    .from(releases)
    .where(gte(releases.deployedAt, new Date(now - 30 * 86_400_000)))
    .orderBy(desc(releases.deployedAt));
  return rows.flatMap((r) => ((r.stats as { prs?: unknown[] } | null)?.prs ?? []).map((n) => ({ repo: r.repo, number: Number(n), version: r.version, at: r.at.toISOString() })));
}

export async function loadDesk(): Promise<LoadedDesk> {
  const now = Date.now();
  const missing: LoadedDesk['missing'] = [];
  const read = async <T>(what: string, load: () => Promise<T>): Promise<T | null> => {
    try {
      return await load();
    } catch (err) {
      const error = err instanceof Error ? err.message : 'It could not be reached';
      console.error(`[desk] ${what} not read:`, error);
      missing.push({ what, error });
      return null;
    }
  };
  const [pulls, queue, released] = await Promise.all([
    read('Pull requests', () => loadPullDesk()),
    read('The queue', () => loadQueue({ live: true })),
    read('The release log', () => loadReleased(now)),
  ]);
  const desk = buildDesk({
    open: (pulls?.open ?? []).map((p) => ({ ...p, verdict: mergeVerdict(p, now) })),
    merged: pulls?.merged ?? [],
    queue: queue ?? [],
    released: released ?? [],
  }, now);
  return { ...desk, missing, github: !!pulls, now: new Date(now).toISOString() };
}
