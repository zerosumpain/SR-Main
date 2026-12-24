/**
 * Reads the three places /releases/pulls joins. Each is read on its own, so
 * GitHub being away still leaves the queue and the builds on the page, and says
 * so. OWNER DATA throughout.
 */
import { desc, eq, gte } from 'drizzle-orm';
import { developRow } from '$lib/builds/develop-rows';
import { db } from '$lib/db';
import { jkaiBuildDeliveries, jkaiBuilds, releases } from '$lib/db/schema';
import { loadPullDesk, mergeVerdict } from '$lib/github/pull-desk.server';
import { isCommissioned } from '$lib/jkai/development';
import { loadQueue } from '$lib/site-review/queue.server';
import { buildDesk, type Desk, type DevelopWork, type ReleasedPull } from './desk';

async function loadBuilds(): Promise<DevelopWork[]> {
  const rows = await db
    .select({ buildId: jkaiBuilds.id, title: jkaiBuilds.title, status: jkaiBuilds.status, outcome: jkaiBuilds.outcome, target: jkaiBuilds.gitTargetConfig, state: jkaiBuildDeliveries.state, updatedAt: jkaiBuildDeliveries.updatedAt })
    .from(jkaiBuildDeliveries)
    .innerJoin(jkaiBuilds, eq(jkaiBuilds.id, jkaiBuildDeliveries.buildId))
    .orderBy(desc(jkaiBuildDeliveries.updatedAt));
  return rows.filter((r) => isCommissioned(r.state)).map((r) => {
    const slug = (r.target as { backlogSlug?: unknown } | null)?.backlogSlug;
    return { ...developRow(r), prUrl: r.state.release?.prUrl ?? null, backlogSlug: typeof slug === 'string' ? slug : null };
  });
}

/** Which pull requests the release log has seen go out lately. */
async function loadReleased(now: number): Promise<ReleasedPull[]> {
  const rows = await db
    .select({ repo: releases.repo, version: releases.version, at: releases.deployedAt, stats: releases.stats })
    .from(releases)
    .where(gte(releases.deployedAt, new Date(now - 30 * 86_400_000)))
    .orderBy(desc(releases.deployedAt));
  return rows.flatMap((r) => ((r.stats as { prs?: unknown[] } | null)?.prs ?? []).map((n) => ({ repo: r.repo, number: Number(n), version: r.version, at: r.at.toISOString() })));
}

export interface LoadedDesk extends Desk {
  /** What could not be read, in words, and why. */
  missing: { what: string; error: string }[];
  github: boolean;
  now: string;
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
  const [pulls, queue, builds, released] = await Promise.all([
    read('Pull requests', () => loadPullDesk()),
    read('Accepted ideas', () => loadQueue({ live: true })),
    read('Builds', loadBuilds),
    read('The release log', () => loadReleased(now)),
  ]);
  const desk = buildDesk({
    open: (pulls?.open ?? []).map((p) => ({ ...p, verdict: mergeVerdict(p, now) })),
    merged: pulls?.merged ?? [],
    queue: queue ?? [],
    builds: builds ?? [],
    released: released ?? [],
  }, now);
  return { ...desk, missing, github: !!pulls, now: new Date(now).toISOString() };
}
