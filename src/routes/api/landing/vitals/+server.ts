import { json } from '@sveltejs/kit';
import type { RequestHandler } from './$types';
import { db } from '$lib/db';
import { jkaiBuilds, projectVisibility, heartbeatActions } from '$lib/db/schema';
import { and, desc, eq, inArray, isNull, or, sql } from 'drizzle-orm';
import { STATIC_PROJECT_KEYS } from '$lib/projects/visibility';
import { publishedLink } from '$lib/builds/published-link';

/**
 * Public, read-only aggregator for the landing-page "Vital Signs" tiles.
 *
 * Whitelisted in src/lib/auth.ts PUBLIC_PATHS so anonymous visitors can read it
 * (the rest of /api/* returns 401 without a session). It exposes ONLY safe
 * aggregate values — a count of shipped builds, and the title/link of a build
 * that is ALREADY published at a public /projects/<slug> URL. It deliberately
 * never leaks in-progress build prompts/titles, conversation ids, or canvas
 * slugs/titles.
 *
 * Nothing about jkai's chats or the workflows either, not even a count or a
 * time, nor what the builder is doing: this is polled, so a chat running now, a
 * workflow he has just started by hand, or a feature going from waiting to
 * working as he answers it, says when he is at the keyboard. The weekly totals
 * on /api/now are the public version (server.test.ts holds this line).
 *
 * Daydream is two timestamps and a state off its heartbeat row: when the think
 * loop last ran and when it is next due. Never a note, a question or a cost.
 *
 * Health/BPM is NOT here — the Health tile reads the shared vitals store
 * (already public via /api/vitals/state) client-side, with its 5s lerp.
 */

const SUMMARY_CACHE_MS = 60_000;
const PROJECT_SLUG_PATTERN = '^[a-z0-9][a-z0-9-]*$';
/** The think loop's heartbeat row — `NAME` in $lib/heartbeat/activities/daydream-think. */
const DAYDREAM_ACTION = 'daydream-think';

interface VitalsPayload {
  builder: {
    shippedCount: number;
    lastShippedTitle: string | null;
    lastShippedHref: string | null;
  };
  daydream: { lastRunAt: string | null; nextRunAt: string | null; paused: boolean };
  generatedAt: string;
}

type PublicSummary = {
  shippedCount: number;
  latestPublished: { title: string | null; publishedSlug: string | null } | undefined;
  daydream: VitalsPayload['daydream'];
};

let summaryCache: { at: number; data: PublicSummary } | null = null;
let summaryPending: Promise<PublicSummary> | null = null;

function deriveBuilder(latestPublished: PublicSummary['latestPublished'], shippedCount: number): VitalsPayload['builder'] {
  const rawTitle = latestPublished?.title ?? null;
  // Public surface: only ever link to a page on this site. A git-target build
  // stores a PR url here, which is neither a project nor ours to advertise.
  const shippedLink = publishedLink(latestPublished?.publishedSlug);
  return {
    shippedCount,
    lastShippedTitle: rawTitle ? rawTitle.slice(0, 48) : null,
    lastShippedHref: shippedLink && !shippedLink.external ? shippedLink.href : null,
  };
}

async function publicSummary(): Promise<PublicSummary> {
  if (summaryCache && Date.now() - summaryCache.at < SUMMARY_CACHE_MS) return summaryCache.data;
  summaryPending ??= Promise.all([
    // Count only values that can form a real /projects/<slug> URL. Git URLs and
    // branch refs share this column, so `is not null` alone is not sufficient.
    db
      .select({ n: sql<number>`count(*)::int` })
      .from(jkaiBuilds)
      .where(sql`${jkaiBuilds.publishedSlug} ~ ${PROJECT_SLUG_PATTERN}`),
    // A generated build is private unless project_visibility explicitly makes
    // it public. The static project keys retain their documented public default.
    // Do this in SQL with LIMIT 1 instead of loading every historic publish and
    // filtering it in the Node process on every poll.
    db
      .select({ title: jkaiBuilds.title, publishedSlug: jkaiBuilds.publishedSlug })
      .from(jkaiBuilds)
      .leftJoin(projectVisibility, eq(projectVisibility.projectKey, jkaiBuilds.publishedSlug))
      .where(
        and(
          sql`${jkaiBuilds.publishedSlug} ~ ${PROJECT_SLUG_PATTERN}`,
          or(
            eq(projectVisibility.isPublic, true),
            and(
              isNull(projectVisibility.projectKey),
              inArray(jkaiBuilds.publishedSlug, [...STATIC_PROJECT_KEYS]),
            ),
          ),
        ),
      )
      .orderBy(desc(jkaiBuilds.createdAt))
      .limit(1),
    db
      .select({
        lastRunAt: heartbeatActions.lastRunAt,
        nextRunAt: heartbeatActions.nextRunAt,
        status: heartbeatActions.status,
      })
      .from(heartbeatActions)
      .where(eq(heartbeatActions.name, DAYDREAM_ACTION))
      .limit(1),
  ]).then(([countRows, publishedRows, daydreamRows]) => {
    const dd = daydreamRows[0];
    const data: PublicSummary = {
      shippedCount: countRows[0]?.n ?? 0,
      latestPublished: publishedRows[0],
      daydream: {
        lastRunAt: dd?.lastRunAt ? dd.lastRunAt.toISOString() : null,
        nextRunAt: dd?.nextRunAt ? dd.nextRunAt.toISOString() : null,
        // No row at all reads as paused: the loop is not scheduled here.
        paused: !dd || dd.status !== 'active',
      },
    };
    summaryCache = { at: Date.now(), data };
    return data;
  }).finally(() => {
    summaryPending = null;
  });
  return summaryPending;
}

async function compute(): Promise<VitalsPayload> {
  const summary = await publicSummary();
  return {
    builder: deriveBuilder(summary.latestPublished, summary.shippedCount),
    daydream: summary.daydream,
    generatedAt: new Date().toISOString(),
  };
}

export const GET: RequestHandler = async () => {
  let data: VitalsPayload;
  try {
    data = await compute();
  } catch (err) {
    // Fail soft — the landing page must never 500 on a tile.
    console.error('[landing/vitals] compute failed:', err);
    data = {
      builder: { shippedCount: 0, lastShippedTitle: null, lastShippedHref: null },
      daydream: { lastRunAt: null, nextRunAt: null, paused: true },
      generatedAt: new Date().toISOString(),
    };
  }
  return json(data, {
    headers: {
      // The figures are already held a minute in process, so the edge may share
      // one answer between visitors instead of passing every poll through.
      'Cache-Control': 'public, max-age=30, s-maxage=30, stale-while-revalidate=60',
    },
  });
};
