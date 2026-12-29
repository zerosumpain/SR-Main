// Keeping the wire, and keeping what was read.
//
// Every write here is best-effort and logged rather than thrown. Nothing on the
// request path reads any of it back synchronously, so a failure should cost a
// gap in the history and nothing else — see the `void recordStories(...)` call
// in `sources.ts`.

import { and, desc, eq, gte, inArray, or, sql } from 'drizzle-orm';
import { db } from '$lib/db';
import { newsReads, newsStories } from '$lib/db/schema';
import { getSetting, setSetting } from '$lib/server/models/settings';
import { isNewsSource, NEWS_SOURCE_LABELS } from '$lib/constants/news-sources';
import { dedupeStories } from './dedupe';
import type { NewsSource, NewsStory } from './types';
import { emit as emitPlatformEvent } from '$lib/events/platform-bus';
import { newsItemPayload } from './item-event';
import { minuteOf, readReadings, READING_GAP_MIN, READINGS_KEPT, type Reading } from './pulse';

/**
 * Upsert today's gather.
 *
 * `firstSeenAt` is never updated, which is the whole point of the table — it is
 * the only record of when a story appeared. `score` and `commentCount` take the
 * GREATEST of stored and incoming: a story polled after it slides off the front
 * page reports fewer comments than it had at its peak, and the peak is the
 * interesting number.
 */
export async function recordStories(stories: readonly NewsStory[]): Promise<void> {
  if (stories.length === 0) return;
  const minute = minuteOf(Date.now());
  // One row per key. A duplicate inside a single batch would make Postgres
  // reject the whole statement ("cannot affect row a second time"), and the
  // `best` view really can carry the same story twice before dedupe runs.
  const rows = [...new Map(stories.map((story) => [story.key, story])).values()].map((story) => ({
    newsKey: story.key,
    source: story.source,
    storyId: story.id,
    title: story.title,
    url: story.url,
    canonicalUrl: story.canonicalUrl,
    discussionUrl: story.discussionUrl,
    domain: story.domain,
    author: story.author,
    publishedAt: new Date(story.publishedAt),
    score: story.score,
    commentCount: story.commentCount,
    tags: story.tags,
    summary: story.summary,
    readings: [[minute, story.own?.score ?? story.score, story.own?.commentCount ?? story.commentCount]] as Reading[],
  }));

  try {
    const written = await db
      .insert(newsStories)
      .values(rows)
      .onConflictDoUpdate({
        target: newsStories.newsKey,
        set: {
          title: sql`excluded.title`,
          score: sql`greatest(${newsStories.score}, excluded.score)`,
          commentCount: sql`greatest(${newsStories.commentCount}, excluded.comment_count)`,
          summary: sql`excluded.summary`,
          // One more reading, unless there was one in the last few minutes: every
          // open of the desk comes through here, not only the timed gather.
          readings: sql`case
            when jsonb_array_length(${newsStories.readings}) > 0 and (${newsStories.readings}->-1->>0)::int > ${minute - READING_GAP_MIN}::int then ${newsStories.readings}
            when jsonb_array_length(${newsStories.readings}) >= ${READINGS_KEPT}::int then (${newsStories.readings} - 0) || excluded.readings
            else ${newsStories.readings} || excluded.readings
          end`,
          lastSeenAt: sql`now()`,
        },
      })
      // `xmax = 0` is Postgres's tell for a row this statement INSERTED rather
      // than updated through the conflict clause — i.e. a story never seen before.
      .returning({
        key: newsStories.newsKey,
        source: newsStories.source,
        title: newsStories.title,
        url: newsStories.url,
        domain: newsStories.domain,
        inserted: sql<boolean>`(xmax = 0)`,
      });
    const fresh = written.filter((r) => r.inserted);
    const payload = newsItemPayload(fresh.map((r) => ({ key: r.key, source: r.source, title: r.title, url: r.url, domain: r.domain })));
    if (payload) emitPlatformEvent('news.item', payload, { source: 'news-desk' });
  } catch (err) {
    console.error('[news] could not record the gather:', err instanceof Error ? err.message : err);
  }
}

/** Record that the owner opened a story in the reader. */
export async function recordRead(
  ownerKey: string,
  newsKey: string,
  source: NewsSource,
): Promise<void> {
  try {
    await db
      .insert(newsReads)
      .values({ ownerKey, newsKey, source })
      .onConflictDoUpdate({
        target: [newsReads.ownerKey, newsReads.newsKey],
        set: { readCount: sql`${newsReads.readCount} + 1`, readAt: sql`now()` },
      });
  } catch (err) {
    console.error('[news] could not record the read:', err instanceof Error ? err.message : err);
  }
}

/**
 * A visit closer together than this does not count as a new visit.
 *
 * Without it the tile is honest and useless: refresh twice in a minute and the
 * second load truthfully reports zero new stories, because you did in fact just
 * look. Holding the mark still for half an hour means the number stays stable
 * while you are actually reading, and resets when you come back later.
 */
const VISIT_GAP_MS = 30 * 60 * 1000;

/** One scalar per owner. `app_settings`, like the watchlist snapshot — a table
 *  for a single timestamp per person would be a table for nothing. */
function visitKey(ownerKey: string): string {
  return `news.lastVisit.${ownerKey}`;
}

export interface NewSinceVisit {
  count: number;
  /** When the owner previously looked. Null on a first-ever visit. */
  since: string | null;
}

/**
 * How many of the stories currently on the desk arrived since the owner last
 * looked — the thing the page has always claimed to show.
 *
 * **A story with no stored row counts as new.** That is not a fallback, it is
 * the correct answer twice over: a story the desk has never recorded has never
 * been seen, and it also makes this immune to the race with `recordStories`,
 * which is deliberately not awaited. Without that rule the first view of a
 * fresh gather would undercount to nearly zero.
 */
export async function newSinceLastVisit(
  ownerKey: string,
  stories: readonly NewsStory[],
  /** False for a page that shows a few stories in passing: that is not him looking at the news. */
  stamp = true,
): Promise<NewSinceVisit> {
  if (stories.length === 0) return { count: 0, since: null };
  try {
    const stored = await getSetting<string>(visitKey(ownerKey));
    const since = stored ? new Date(stored) : null;
    const sinceValid = since && Number.isFinite(since.getTime()) ? since : null;

    const rows = await db
      .select({ newsKey: newsStories.newsKey, firstSeenAt: newsStories.firstSeenAt })
      .from(newsStories)
      .where(inArray(newsStories.newsKey, stories.map((story) => story.key)));
    const firstSeen = new Map(rows.map((row) => [row.newsKey, row.firstSeenAt]));

    const count = stories.reduce((total, story) => {
      const seen = firstSeen.get(story.key);
      if (!seen) return total + 1;
      if (!sinceValid) return total + 1;
      return total + (seen > sinceValid ? 1 : 0);
    }, 0);

    if (stamp && (!sinceValid || Date.now() - sinceValid.getTime() > VISIT_GAP_MS)) {
      await setSetting(visitKey(ownerKey), new Date().toISOString());
    }
    return { count, since: sinceValid ? sinceValid.toISOString() : null };
  } catch (err) {
    console.error('[news] could not count new stories:', err instanceof Error ? err.message : err);
    return { count: 0, since: null };
  }
}

/** Story keys the owner has already opened, for the ones currently on the desk. */
export async function readKeysFor(
  ownerKey: string,
  newsKeys: readonly string[],
): Promise<Set<string>> {
  if (newsKeys.length === 0) return new Set();
  try {
    const rows = await db
      .select({ newsKey: newsReads.newsKey })
      .from(newsReads)
      .where(and(eq(newsReads.ownerKey, ownerKey), inArray(newsReads.newsKey, [...newsKeys])));
    return new Set(rows.map((row) => row.newsKey));
  } catch (err) {
    console.error('[news] could not load read state:', err instanceof Error ? err.message : err);
    return new Set();
  }
}

/** The readings taken of these stories, by key. */
export async function readingsFor(newsKeys: readonly string[]): Promise<Record<string, Reading[]>> {
  if (newsKeys.length === 0) return {};
  try {
    const rows = await db
      .select({ key: newsStories.newsKey, readings: newsStories.readings })
      .from(newsStories)
      .where(inArray(newsStories.newsKey, [...newsKeys]));
    return Object.fromEntries(rows.map((row) => [row.key, readReadings(row.readings)]));
  } catch (err) {
    console.error('[news] could not load the readings:', err instanceof Error ? err.message : err);
    return {};
  }
}

/** A gather runs every twenty minutes; a story missed by a few of them has left the wire. */
const ON_THE_WIRE_MS = 100 * 60_000;

/**
 * What is on the wires now, as last gathered, whatever view a page has open; and
 * any of `also` whether they still are or not. Duplicates are merged as on the desk.
 *
 * A stored row knows neither the second wire that carried it nor its own wire's
 * figures (what is kept is the pair's high-water mark). So the figures are read
 * off its last reading, and a story in `fresh`, just gathered, is taken as it is.
 */
export async function currentWire(also: readonly string[] = [], now = new Date(), fresh: readonly NewsStory[] = []): Promise<{ stories: NewsStory[]; readings: Record<string, Reading[]> }> {
  const rows = await db
    .select()
    .from(newsStories)
    .where(or(gte(newsStories.lastSeenAt, new Date(+now - ON_THE_WIRE_MS)), also.length ? inArray(newsStories.newsKey, [...also]) : undefined))
    .orderBy(desc(newsStories.lastSeenAt))
    .limit(600);
  // The ones asked for first, so that a duplicate is merged into them.
  const asked = new Set(also);
  rows.sort((a, b) => Number(asked.has(b.newsKey)) - Number(asked.has(a.newsKey)));
  const readings = Object.fromEntries(rows.map((r) => [r.newsKey, readReadings(r.readings)]));
  const gathered = new Map(fresh.map((s) => [s.key, s]));
  const stories = rows.flatMap((r): NewsStory[] => {
    const last = readings[r.newsKey].at(-1);
    return isNewsSource(r.source)
      ? [{
          key: r.newsKey, source: r.source, sourceLabel: NEWS_SOURCE_LABELS[r.source], id: r.storyId, title: r.title, url: r.url, canonicalUrl: r.canonicalUrl,
          discussionUrl: r.discussionUrl, domain: r.domain, author: r.author, publishedAt: r.publishedAt.toISOString(), score: last?.[1] ?? r.score, commentCount: last?.[2] ?? r.commentCount,
          tags: Array.isArray(r.tags) ? r.tags : [], summary: r.summary, rank: 0, heat: 0, alsoOn: [],
        }]
      : [];
  });
  return { stories: dedupeStories(stories).map((s) => gathered.get(s.key) ?? s), readings };
}
