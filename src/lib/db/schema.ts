import {
  pgTable,
  pgSchema,
  serial,
  bigserial,
  text,
  timestamp,
  integer,
  bigint,
  check,
  date,
  doublePrecision,
  boolean,
  uniqueIndex,
  unique,
  index,
  jsonb,
  numeric,
  customType,
  primaryKey,
  uuid,
  type AnyPgColumn,
} from 'drizzle-orm/pg-core';
import { sql } from 'drizzle-orm';

// pgvector custom type for embedding columns
const vector = customType<{ data: number[]; driverParam: string }>({
  dataType() {
    return 'vector(1536)';
  },
  toDriver(value: number[]): string {
    return `[${value.join(',')}]`;
  },
  fromDriver(value: unknown): number[] {
    if (typeof value === 'string') return JSON.parse(value);
    return value as number[];
  },
});

export const blogPosts = pgTable('blog_posts', {
  id: serial('id').primaryKey(),
  slug: text('slug').notNull().unique(),
  title: text('title').notNull(),
  excerpt: text('excerpt').notNull(),
  content: text('content').notNull(),
  coverImageUrl: text('cover_image_url'),
  coverImageAlt: text('cover_image_alt'),
  contentFormat: text('content_format').default('html').notNull(),
  // Which reading face the post's body copy is set in. The vocabulary lives in
  // $lib/blog/fonts (NOT here — this file must have no $lib imports at all) and
  // resolves to a --font-* custom property, so a value that is not in the
  // vocabulary renders as the site default rather than as an arbitrary font.
  // Defaults to 'read', the self-hosted Selawik / Segoe UI stack jkai uses.
  bodyFont: text('body_font').notNull().default('read'),
  // Who actually wrote the prose. Load-bearing for the voice system: only
  // 'human' posts may seed the Voice Card or supply exemplars. Feeding
  // generated text back into the corpus is model collapse in miniature —
  // with a corpus this small a handful of generated posts would outweigh
  // the real ones inside a month. Default 'unknown' so untagged rows are
  // excluded rather than silently trusted.
  authorship: text('authorship').notNull().default('unknown'),
  previewToken: text('preview_token').$defaultFn(() => crypto.randomUUID()),
  status: text('status').notNull().default('draft'),
  publishedAt: timestamp('published_at'),
  createdAt: timestamp('created_at'),
  updatedAt: timestamp('updated_at'),
});

// The authorship vocabulary lives in $lib/blog/authorship — both so the admin UI
// can import it without pulling this file into the client bundle, and because
// THIS FILE MUST HAVE NO $lib IMPORTS AT ALL. ci-release.sh rsyncs schema.ts to
// the VPS on its own and runs drizzle-kit push against it; any $lib import it
// carries resolves to nothing there and fails the schema push with
// MODULE_NOT_FOUND, silently leaving production a column behind. (Seen for real
// on 2026-08-19 — this file briefly re-exported the vocabulary as a
// convenience and the `authorship` column never reached prod.)

export const blogPostTags = pgTable('blog_post_tags', {
  id: serial('id').primaryKey(),
  postId: integer('post_id')
    .notNull()
    .references(() => blogPosts.id, { onDelete: 'cascade' }),
  tag: text('tag').notNull(),
});

// A lightweight, durable News reading list. This deliberately stores a story
// snapshot instead of creating an Intel note: favouriting is a reversible
// reading-list decision, while "keep in knowledge graph" is the explicit act
// that creates a lasting knowledge footprint.
export const newsFavourites = pgTable(
  'news_favourites',
  {
    ownerKey: text('owner_key').notNull(),
    newsKey: text('news_key').notNull(),
    source: text('source').notNull(),
    storyId: text('story_id').notNull(),
    title: text('title').notNull(),
    url: text('url').notNull(),
    discussionUrl: text('discussion_url').notNull(),
    domain: text('domain').notNull(),
    author: text('author'),
    publishedAt: timestamp('published_at', { withTimezone: true }).notNull(),
    score: integer('score').notNull().default(0),
    commentCount: integer('comment_count').notNull().default(0),
    tags: jsonb('tags').$type<string[]>().notNull().default([]),
    summary: text('summary').notNull().default(''),
    createdAt: timestamp('created_at', { withTimezone: true }).notNull().defaultNow(),
  },
  (t) => [
    primaryKey({ columns: [t.ownerKey, t.newsKey] }),
    index('news_favourites_owner_created_idx').on(t.ownerKey, t.createdAt),
  ],
);

// The wire itself, kept. `news_favourites` above records an owner's opinion of
// a story; this records that the story was ever on the desk at all.
//
// Without it the desk has no yesterday, and everything that needs one is
// impossible: "new since you last looked" (which the page claimed to show while
// actually diffing two cache fetches three minutes apart), whether a story is
// climbing, and any measurement of whether a ranking change helped.
//
// `firstSeenAt` never moves. `score` and `commentCount` are HIGH-WATER MARKS,
// not last-observed values: a story polled after it falls off the front page
// reports fewer comments than it had at its peak, so storing the latest number
// answers nothing about how big it got.
export const newsStories = pgTable(
  'news_stories',
  {
    newsKey: text('news_key').primaryKey(),
    source: text('source').notNull(),
    storyId: text('story_id').notNull(),
    title: text('title').notNull(),
    url: text('url').notNull(),
    /** `canonicalUrl(url)` — tracking parameters and fragment stripped. The
     *  group key for cross-wire deduplication, which is why it is indexed. */
    canonicalUrl: text('canonical_url').notNull(),
    discussionUrl: text('discussion_url').notNull(),
    domain: text('domain').notNull(),
    author: text('author'),
    publishedAt: timestamp('published_at', { withTimezone: true }).notNull(),
    score: integer('score').notNull().default(0),
    commentCount: integer('comment_count').notNull().default(0),
    tags: jsonb('tags').$type<string[]>().notNull().default([]),
    summary: text('summary').notNull().default(''),
    /** `[minute, points, comments]`, oldest first, one every ten minutes at most
     *  and the last 48 kept (`$lib/news/pulse`): how fast it is moving. */
    readings: jsonb('readings').$type<[number, number, number][]>().notNull().default([]),
    firstSeenAt: timestamp('first_seen_at', { withTimezone: true }).notNull().defaultNow(),
    lastSeenAt: timestamp('last_seen_at', { withTimezone: true }).notNull().defaultNow(),
  },
  (t) => [
    index('news_stories_first_seen_idx').on(t.firstSeenAt),
    index('news_stories_canonical_idx').on(t.canonicalUrl),
    index('news_stories_source_published_idx').on(t.source, t.publishedAt),
  ],
);

// Which stories an owner actually opened in the reader. Deliberately NOT a
// foreign key onto `news_stories`: a story can be deep-linked and read before
// any gather has recorded it, and a read that fails because the wire had not
// been polled yet would be a silent hole in exactly the signal this table
// exists to collect.
export const newsReads = pgTable(
  'news_reads',
  {
    ownerKey: text('owner_key').notNull(),
    newsKey: text('news_key').notNull(),
    source: text('source').notNull(),
    readCount: integer('read_count').notNull().default(1),
    firstReadAt: timestamp('first_read_at', { withTimezone: true }).notNull().defaultNow(),
    readAt: timestamp('read_at', { withTimezone: true }).notNull().defaultNow(),
  },
  (t) => [
    primaryKey({ columns: [t.ownerKey, t.newsKey] }),
    index('news_reads_owner_read_idx').on(t.ownerKey, t.readAt),
  ],
);

export const blogAssistantMessages = pgTable('blog_assistant_messages', {
  id: serial('id').primaryKey(),
  postId: integer('post_id')
    .notNull()
    .references(() => blogPosts.id, { onDelete: 'cascade' }),
  role: text('role').notNull(), // 'user' | 'assistant' | 'tool' | 'proposal' | 'proposal_resolved'
  content: text('content').notNull(),
  createdAt: timestamp('created_at').defaultNow().notNull(),
});

// Revisions captured BEFORE an assistant-driven change is applied. Lets the
// user roll back any prose or metadata edit the LLM made.
export const blogPostRevisions = pgTable('blog_post_revisions', {
  id: serial('id').primaryKey(),
  postId: integer('post_id')
    .notNull()
    .references(() => blogPosts.id, { onDelete: 'cascade' }),
  proposalId: text('proposal_id'),
  field: text('field').notNull(), // 'content' | 'title' | 'excerpt' | 'slug' | 'tags' | 'status' | 'cover_alt'
  previousValue: text('previous_value').notNull(), // raw text or JSON-encoded
  reason: text('reason'),
  // What captured this revision: 'assistant' (a proposal being applied),
  // 'autosave' (a periodic editor snapshot) or 'manual' (an explicit save).
  // Defaults to 'assistant' so every row that existed before autosave shipped
  // keeps its original meaning rather than being silently reclassified.
  source: text('source').notNull().default('assistant'),
  createdAt: timestamp('created_at').defaultNow().notNull(),
});

// ==========================================
// Blog engine overhaul (2026-08-30) — the editorial desk
//
// Four additive tables and one added column. Nothing here changes an existing
// column's type or name: a drizzle-kit RENAME creates *and* drops, which makes
// the push prompt, and the CI release step then times out and takes the deploy
// with it.
// ==========================================

// Reader comments. Public POST, ALWAYS held for moderation — `status` starts at
// 'held' and only an owner session moves it to 'published'. That default is the
// whole security model for an anonymous endpoint on a site with no captcha: the
// worst case of a spam flood is a full queue, never a defaced article.
//
// Deliberately NO email column and NO raw IP. The site has already had one PII
// leak through a surface that collected more than it needed
// (release-log), and a name plus a body is all a "subtle" comment feature
// requires. `authorHash` is a salted digest of the client address, kept only so
// per-address rate limiting and repeat-abuse detection can work; it is
// irreversible and never leaves the server.
export const blogComments = pgTable(
  'blog_comments',
  {
    id: serial('id').primaryKey(),
    postId: integer('post_id')
      .notNull()
      .references(() => blogPosts.id, { onDelete: 'cascade' }),
    // One level of threading only. A reply to a reply attaches to the same
    // parent, so the render is always two levels deep and can never need a
    // recursive query.
    parentId: integer('parent_id'),
    authorName: text('author_name').notNull(),
    body: text('body').notNull(),
    // 'held' | 'published' | 'spam' | 'deleted'
    status: text('status').notNull().default('held'),
    // Salted SHA-256 of the client address. NOT reversible, never returned by
    // any endpoint, and salted with a server secret so a rainbow table over the
    // IPv4 space cannot undo it.
    authorHash: text('author_hash'),
    createdAt: timestamp('created_at', { withTimezone: true }).notNull().defaultNow(),
    moderatedAt: timestamp('moderated_at', { withTimezone: true }),
  },
  (t) => [
    // The public read: published comments for one post, oldest first.
    index('blog_comments_post_status_idx').on(t.postId, t.status, t.createdAt),
    // The moderation queue reads across all posts by age.
    index('blog_comments_status_created_idx').on(t.status, t.createdAt),
    // Rate limiting asks "how many from this address in the last hour".
    index('blog_comments_author_created_idx').on(t.authorHash, t.createdAt),
  ],
);

// First-party engagement beacons — the metric Umami structurally cannot answer.
//
// Umami reports pageviews, visitors and referrers well, and time-on-page only
// as a site-wide average derived from the gap between two pageviews. For a blog
// post that is read in one page and then closed there IS no second pageview, so
// its dwell is either zero or missing. Dwell was named explicitly in the brief,
// so it is measured here instead of approximated there.
//
// ONE ROW PER (post, session), upserted. A beacon fires on visibility change
// and on pagehide, each time carrying the running totals, so a long read is one
// row that grows rather than forty rows to sum. `sessionId` is a random id
// minted per browsing session in sessionStorage — it identifies a *read*, not a
// person, survives no restart, and is never joined to anything.
export const blogPostViews = pgTable(
  'blog_post_views',
  {
    id: serial('id').primaryKey(),
    postId: integer('post_id')
      .notNull()
      .references(() => blogPosts.id, { onDelete: 'cascade' }),
    sessionId: text('session_id').notNull(),
    // Milliseconds the tab was VISIBLE with this article open. Hidden tabs do
    // not accumulate — a post left open in a background tab overnight would
    // otherwise report a fourteen-hour read and poison every average.
    dwellMs: integer('dwell_ms').notNull().default(0),
    // Deepest scroll reached, 0-100.
    maxScrollPct: integer('max_scroll_pct').notNull().default(0),
    // True once the end of the article body has been on screen.
    completed: boolean('completed').notNull().default(false),
    // HOST ONLY, never the full URL. A full referrer carries search terms and
    // path-embedded identifiers; the host answers "where did they come from"
    // without collecting any of that.
    referrerHost: text('referrer_host'),
    // 'mobile' | 'tablet' | 'desktop', from viewport width at first beacon.
    deviceClass: text('device_class'),
    createdAt: timestamp('created_at', { withTimezone: true }).notNull().defaultNow(),
    updatedAt: timestamp('updated_at', { withTimezone: true }).notNull().defaultNow(),
  },
  (t) => [
    // The upsert target. One read = one row.
    uniqueIndex('blog_post_views_post_session_idx').on(t.postId, t.sessionId),
    // Every admin query is "this post, this window".
    index('blog_post_views_post_created_idx').on(t.postId, t.createdAt),
    index('blog_post_views_referrer_idx').on(t.postId, t.referrerHost),
  ],
);

// The writing desk's durable checklist.
//
// Kept OUT of blog_assistant_messages deliberately. A proposal is a diff
// awaiting a decision; a checklist item is a standing concern with a lifecycle
// (open → resolved/dismissed, and re-raised if the passage changes back).
// Overloading the message log means every reload replays findings that were
// already dealt with, which is exactly what made the old assistant noisy enough
// to be ignored.
//
// `anchorHash` is what makes a re-run idempotent: it is a digest of the
// normalised passage the finding is about, so the same sentence produces the
// same item twice and updates it rather than duplicating. Edit the sentence and
// the hash changes — the old item is orphaned (and swept) and a fresh one is
// raised against the new text, which is the correct behaviour: a claim that was
// cleared should not stay cleared once it has been rewritten.
export const blogChecklistItems = pgTable(
  'blog_checklist_items',
  {
    id: serial('id').primaryKey(),
    postId: integer('post_id')
      .notNull()
      .references(() => blogPosts.id, { onDelete: 'cascade' }),
    // 'claim' | 'link' | 'readability' | 'meta' | 'alt-text' | 'voice' | 'consistency'
    kind: text('kind').notNull(),
    // 'blocker' | 'review' | 'nit'. Only 'blocker' stops the publish gate, and
    // only the deterministic checks may raise one — a model's opinion is never
    // a blocker.
    severity: text('severity').notNull().default('review'),
    title: text('title').notNull(),
    detail: text('detail').notNull(),
    // The exact snippet in the post this is about, so the UI can scroll to it.
    anchorText: text('anchor_text'),
    anchorHash: text('anchor_hash').notNull(),
    // [{ url, title, snippet, stance: 'supports' | 'contradicts' | 'unclear' }]
    evidence: jsonb('evidence'),
    // 'open' | 'resolved' | 'dismissed'
    status: text('status').notNull().default('open'),
    // Which run raised it. Lets a sweep retire items from a superseded run
    // without touching anything the author has since acted on.
    runId: text('run_id'),
    createdAt: timestamp('created_at', { withTimezone: true }).notNull().defaultNow(),
    updatedAt: timestamp('updated_at', { withTimezone: true }).notNull().defaultNow(),
    resolvedAt: timestamp('resolved_at', { withTimezone: true }),
  },
  (t) => [
    // The idempotency key. A re-run updates in place.
    uniqueIndex('blog_checklist_post_anchor_kind_idx').on(t.postId, t.anchorHash, t.kind),
    // The panel reads open items for one post by severity.
    index('blog_checklist_post_status_idx').on(t.postId, t.status, t.severity),
  ],
);

// The media library.
//
// A row per upload, rather than listing the store. The store has two
// interchangeable backends (filesystem and Azure Blob) and NEITHER exposes a
// listing through $lib/blog/image-store — adding one would mean a readdir on
// one side and a prefix enumeration on the other, and the two would answer
// differently the first time a deploy raced an upload. A table answers both
// backends identically, and it is the only place alt text and dimensions can
// live, since neither survives in a blob name.
export const blogMedia = pgTable(
  'blog_media',
  {
    id: serial('id').primaryKey(),
    postId: integer('post_id')
      .notNull()
      .references(() => blogPosts.id, { onDelete: 'cascade' }),
    filename: text('filename').notNull(),
    // The public path, `/api/blog/images/<postId>/<filename>`. Stored rather
    // than recomputed so a future change to the serving route cannot silently
    // orphan every existing reference.
    url: text('url').notNull(),
    mimeType: text('mime_type').notNull(),
    bytes: integer('bytes').notNull(),
    width: integer('width'),
    height: integer('height'),
    // The last alt text the author used for this asset. Offered as the default
    // the next time the same image is inserted — alt-text coverage is a
    // publish-gate check, and the cheapest way to raise it is to stop asking
    // the same question twice.
    altText: text('alt_text'),
    createdAt: timestamp('created_at', { withTimezone: true }).notNull().defaultNow(),
  },
  (t) => [
    uniqueIndex('blog_media_post_filename_idx').on(t.postId, t.filename),
    index('blog_media_post_created_idx').on(t.postId, t.createdAt),
  ],
);

// ==========================================
// Health Dashboard - OAuth Tokens
// ==========================================

export const oauthTokens = pgTable('oauth_tokens', {
  id: serial('id').primaryKey(),
  service: text('service').notNull(), // 'whoop'
  refreshToken: text('refresh_token').notNull(),
  accessToken: text('access_token'),
  expiresAt: integer('expires_at'),
  createdAt: integer('created_at').default(sql`extract(epoch from now())::integer`),
  updatedAt: integer('updated_at').default(sql`extract(epoch from now())::integer`),
});

export type OAuthToken = typeof oauthTokens.$inferSelect;

// ==========================================
// Health Dashboard - Whoop Workouts
// ==========================================

export const whoopWorkouts = pgTable('whoop_workouts', {
  id: text('id').primaryKey(), // Whoop workout ID (UUID in v2 API)
  userId: integer('user_id').notNull(),
  startDate: integer('start_date').notNull(), // Unix timestamp
  endDate: integer('end_date').notNull(),
  startDateLocal: text('start_date_local').notNull(), // ISO string
  timezone: text('timezone').notNull(),

  // Sport mapping (Whoop v2 dropped numeric sport_id for many activities;
  // sport_name is now the authoritative label)
  sportId: integer('sport_id'),
  sportName: text('sport_name'),

  // Core metrics
  /**
   * WHOOP's 0-21 workout strain. Guarded exactly as `whoop_cycles.strain` is,
   * and for the same reason — see the long note there.
   *
   * This column is the half that note got wrong. Cycles were protected on
   * 2026-08-26; workouts were not, and the writer never stopped. On 2026-09-17
   * cycles held zero scaled rows while **84 of 343 workouts** held
   * `round(strain x 100)`, up to 1906 on a scale that ends at 21 — still
   * arriving hourly. The cycles constraint did not prevent the bug, it only
   * made the bug visible on the one table that had it, as an hourly "Whoop
   * needs resyncing" banner. The silent table was where the damage went.
   *
   * A guard on one of two tables written by the same mapper is not a guard.
   */
  strain: doublePrecision('strain').notNull(),
  averageHeartrate: integer('average_heartrate').notNull(),
  maxHeartrate: integer('max_heartrate').notNull(),
  kilojoule: doublePrecision('kilojoule').notNull(),
  distanceMeters: doublePrecision('distance_meters'),
  altitudeGainMeters: doublePrecision('altitude_gain_meters'),
  altitudeChangeMeters: doublePrecision('altitude_change_meters'),
  // 0-1: the share of the workout the strap actually recorded. Below ~0.9 the
  // strain, heart rate and zones describe part of the session, not all of it.
  percentRecorded: doublePrecision('percent_recorded'),

  // Zone durations (milliseconds). WHOOP v2 sends these as `zone_durations`;
  // the sync read `zone_duration` until 2026-10-04 and stored zero for all 359.
  zoneZero: integer('zone_zero').notNull(),
  zoneOne: integer('zone_one').notNull(),
  zoneTwo: integer('zone_two').notNull(),
  zoneThree: integer('zone_three').notNull(),
  zoneFour: integer('zone_four').notNull(),
  zoneFive: integer('zone_five').notNull(),

  // WHOOP's own updated_at (unix seconds): moves when WHOOP rescores the record.
  whoopUpdatedAt: integer('whoop_updated_at'),

  // Sync metadata
  syncedAt: integer('synced_at').default(sql`extract(epoch from now())::integer`),
}, (t) => [
  // Declared here so `drizzle-kit push` cannot quietly drop it again. Added to
  // the database by hand on 2026-09-17, after the 84 rows were repaired.
  check('whoop_workouts_strain_scale', sql`${t.strain} >= 0 and ${t.strain} <= 21`),
]);

export type WhoopWorkoutRecord = typeof whoopWorkouts.$inferSelect;

// ==========================================
// Health Dashboard - Whoop Sleep
// ==========================================

export const whoopSleep = pgTable('whoop_sleep', {
  id: text('id').primaryKey(), // Whoop sleep ID (UUID in v2 API)
  userId: integer('user_id').notNull(),
  startDate: integer('start_date').notNull(),
  endDate: integer('end_date').notNull(),
  startDateLocal: text('start_date_local').notNull(),
  timezone: text('timezone'),
  cycleId: text('cycle_id'), // the WHOOP cycle this sleep belongs to (v2)
  nap: boolean('nap').notNull(),

  // Sleep stages (milliseconds)
  totalInBed: integer('total_in_bed').notNull(),
  totalAwake: integer('total_awake').notNull(),
  totalLight: integer('total_light').notNull(),
  totalSlowWave: integer('total_slow_wave').notNull(),
  totalRem: integer('total_rem').notNull(),
  // Time in bed the strap could not read (off-wrist, flat battery). Large values
  // mean the stage totals undercount the night.
  totalNoData: integer('total_no_data'),
  sleepCycleCount: integer('sleep_cycle_count').notNull(),
  disturbanceCount: integer('disturbance_count').notNull(),

  // Sleep needs (milliseconds)
  baselineNeed: integer('baseline_need').notNull(),
  needFromDebt: integer('need_from_debt').notNull(),
  needFromStrain: integer('need_from_strain').notNull(),
  needFromNap: integer('need_from_nap').notNull(),

  // Performance metrics
  respiratoryRate: doublePrecision('respiratory_rate').notNull(),
  sleepPerformance: doublePrecision('sleep_performance').notNull(),
  sleepConsistency: doublePrecision('sleep_consistency').notNull(),
  sleepEfficiency: doublePrecision('sleep_efficiency').notNull(),

  whoopUpdatedAt: integer('whoop_updated_at'),

  // Sync metadata
  syncedAt: integer('synced_at').default(sql`extract(epoch from now())::integer`),
});

export type WhoopSleepRecord = typeof whoopSleep.$inferSelect;

// ==========================================
// Health Dashboard - Whoop Recovery
// ==========================================

export const whoopRecovery = pgTable('whoop_recovery', {
  id: serial('id').primaryKey(),
  cycleId: text('cycle_id').notNull().unique(), // UUID in v2 API
  sleepId: text('sleep_id').notNull(), // UUID in v2 API
  userId: integer('user_id').notNull(),
  createdDate: integer('created_date').notNull(), // Date of recovery score

  // Recovery metrics
  recoveryScore: doublePrecision('recovery_score').notNull(), // 0-100
  restingHeartRate: doublePrecision('resting_heart_rate').notNull(),
  hrvRmssd: doublePrecision('hrv_rmssd').notNull(), // milliseconds
  spo2: doublePrecision('spo2'), // percentage
  skinTemp: integer('skin_temp'), // celsius * 100
  // True for the first couple of weeks on a strap: WHOOP is still learning the
  // baselines, so the score is provisional.
  userCalibrating: boolean('user_calibrating'),
  whoopUpdatedAt: integer('whoop_updated_at'),

  // Sync metadata
  syncedAt: integer('synced_at').default(sql`extract(epoch from now())::integer`),
});

export type WhoopRecoveryRecord = typeof whoopRecovery.$inferSelect;

// ==========================================
// Health Dashboard - Whoop Cycles (Daily Strain)
// ==========================================

export const whoopCycles = pgTable('whoop_cycles', {
  id: text('id').primaryKey(), // Whoop cycle ID (UUID in v2 API)
  userId: integer('user_id').notNull(),
  startDate: integer('start_date').notNull(), // Unix timestamp
  // Null while the cycle is still open (today). The sync wrote 0 here for the
  // open day and never revisited it until 2026-10-04: 205 of 284 rows.
  endDate: integer('end_date'),
  startDateLocal: text('start_date_local').notNull(), // ISO string
  timezone: text('timezone').notNull(),

  // Core metrics
  /**
   * WHOOP's 0-21 day strain.
   *
   * Guarded by a CHECK, because for four months something wrote this column at
   * strain x 100 and nothing noticed. 51 rows held values from 145 to 2033 on a
   * scale that stops at 21, written between 2026-04-27 and 2026-08-24,
   * interleaved with correct rows from the sync in this repo — so no date
   * separates them and no flag on the row says which is which.
   *
   * **Identified on 2026-09-17.** This note used to say the writer "was never
   * in this repository's history and is no longer present on either machine;
   * it stopped of its own accord". Half right. It was never in *this*
   * repository because it is in the other one: `~/strange_rambling`, the
   * deprecated Next.js site, at `src/lib/health/sync-service.ts:159` —
   * `Math.round((input.score?.strain ?? 0) * 100)`. Its container was still
   * running on the VPS against this same database, running `syncAll()` every
   * hour from `src/lib/health/auto-refresh.ts`, serving no traffic and routed
   * from nowhere. It never stopped of its own accord; it stopped whenever that
   * container was last restarted, and resumed when it came back.
   *
   * Two hourly schedulers therefore wrote this row about 38 minutes apart —
   * SvelteKit's correctly, Next.js's scaled — so `health_sync_state.whoop`
   * flipped between success and error every hour, and the landing page asked
   * to resync a connector that was never broken. The container was stopped and
   * its `auto_refresh` row set to 'disabled' on 2026-09-17. Deleting that row
   * would re-enable it: `doInit()` turns itself on by default when the row is
   * absent and OAuth tokens exist.
   *
   * The constraint is the prevention. A scaled write now fails loudly at the
   * database, naming itself, instead of silently poisoning every average that
   * reads this column. Readers still normalise via `realStrain()` for the sake
   * of anything that slipped in before this existed.
   */
  strain: doublePrecision('strain').notNull(),
  kilojoule: doublePrecision('kilojoule').notNull(),
  averageHeartrate: integer('average_heartrate').notNull(),
  maxHeartrate: integer('max_heartrate').notNull(),
  // Steps WHOOP counted across the cycle. A second, independent count beside
  // Apple's step_count — see docs/apple-whoop-overlap.md before summing them.
  stepCount: integer('step_count'),
  whoopUpdatedAt: integer('whoop_updated_at'),

  // Sync metadata
  syncedAt: integer('synced_at').default(sql`extract(epoch from now())::integer`),
}, (t) => [
  // The prevention, at the only layer every writer must pass through. An app
  // fix cannot help here: the writer that did this was never in this codebase.
  check('whoop_cycles_strain_scale', sql`${t.strain} >= 0 and ${t.strain} <= 21`),
]);

export type WhoopCycleRecord = typeof whoopCycles.$inferSelect;

/**
 * WHOOP's body measurement, one row per day it was read. The endpoint only ever
 * returns the current value, so history exists only because the sync keeps it.
 * `max_heart_rate` is WHOOP's working maximum — what its zones are cut from.
 */
export const whoopBodyMeasurements = pgTable('whoop_body_measurements', {
  measuredOn: text('measured_on').primaryKey(), // YYYY-MM-DD (UTC) of the read
  heightMeter: doublePrecision('height_meter'),
  weightKilogram: doublePrecision('weight_kilogram'),
  maxHeartRate: integer('max_heart_rate'),
  syncedAt: integer('synced_at').default(sql`extract(epoch from now())::integer`),
});

// ==========================================
// Health Dashboard - Sync State
// ==========================================

export const healthSyncState = pgTable('health_sync_state', {
  id: serial('id').primaryKey(),
  service: text('service').notNull().unique(), // 'whoop'
  lastSyncAt: integer('last_sync_at').notNull(),
  lastSuccessfulSyncAt: integer('last_successful_sync_at'),
  status: text('status').notNull().default('idle'), // 'idle' | 'syncing' | 'error'
  errorMessage: text('error_message'),
  recordsSynced: integer('records_synced').default(0),
});

export type HealthSyncState = typeof healthSyncState.$inferSelect;

// ==========================================
// Health Dashboard - Sync Jobs (range-aware backfill)
// ==========================================

export const healthSyncJobs = pgTable('health_sync_jobs', {
  id: text('id').primaryKey(), // uuid
  service: text('service').notNull(), // 'whoop' | 'all'
  mode: text('mode').notNull().default('backfill'), // 'incremental' | 'backfill'
  rangeStart: integer('range_start'), // unix seconds, null = unbounded
  rangeEnd: integer('range_end'),
  status: text('status').notNull().default('queued'), // queued | running | success | error | cancelled
  recordsSynced: integer('records_synced').notNull().default(0),
  pagesDone: integer('pages_done').notNull().default(0),
  totalPagesEstimate: integer('total_pages_estimate'),
  currentStep: text('current_step'), // 'whoop:workouts', 'whoop:sleep', etc.
  startedAt: integer('started_at').notNull(),
  finishedAt: integer('finished_at'),
  errorMessage: text('error_message'),
  cancelRequested: boolean('cancel_requested').notNull().default(false),
});

export type HealthSyncJob = typeof healthSyncJobs.$inferSelect;

// ==========================================
// Health Dashboard - Apple Health Metrics
// ==========================================

export const appleHealthMetrics = pgTable(
  'apple_health_metrics',
  {
    id: serial('id').primaryKey(),
    metricName: text('metric_name').notNull(), // 'heart_rate', 'hrv', 'step_count', etc.
    date: integer('date').notNull(), // Unix timestamp of measurement
    dateLocal: text('date_local').notNull(), // ISO string for display

    // Value fields (nullable - populated depending on metric type)
    value: integer('value'), // Primary value (qty or avg) * 100 for decimals
    minValue: integer('min_value'), // Min for range metrics (HR, temp) * 100
    maxValue: integer('max_value'), // Max for range metrics (HR, temp) * 100

    // Metadata
    units: text('units').notNull(), // 'bpm', 'ms', 'count', 'kcal', etc.
    // The HealthKit source that wrote it (the Watch, the phone, Garmin Connect).
    // Null for rows from before 2026-10-04 and from the retired webhook.
    source: text('source'),

    // Sync metadata
    syncedAt: integer('synced_at').default(sql`extract(epoch from now())::integer`),
  },
  (table) => [
    uniqueIndex('idx_apple_health_metric_date').on(table.metricName, table.date),
    // `max(date)` across every metric (connector summary on the owner's front
    // door, the Apple Health probe): a parallel scan of the whole table without it.
    index('apple_health_metrics_date_idx').on(table.date),
    // The highest heart rate ever seen (SR-Health resolveHrProfile, on every
    // /health build and activity page): one index probe instead of a scan.
    index('apple_health_metrics_hr_max_idx').on(table.maxValue).where(sql`${table.metricName} = 'heart_rate'`),
  ],
);

export type AppleHealthMetricRecord = typeof appleHealthMetrics.$inferSelect;
export type NewAppleHealthMetric = typeof appleHealthMetrics.$inferInsert;

// ==========================================
// Apple Watch sleep stages
// ==========================================
// Every stage interval the SR iPhone app reads from HealthKit, one row per
// HealthKit sample, written by SR-Health's companion feed. Whoop stays the
// primary sleep source; this is the second opinion, and the only per-interval
// sleep data on the estate (whoop_sleep holds nightly totals).
export const appleSleepStages = pgTable(
  'apple_sleep_stages',
  {
    id: text('id').primaryKey(), // HealthKit sample UUID
    stage: text('stage').notNull(), // in_bed | asleep | awake | core | deep | rem
    startDate: integer('start_date').notNull(), // unix seconds
    endDate: integer('end_date').notNull(),
    startDateLocal: text('start_date_local').notNull(), // 'YYYY-MM-DD HH:MM:SS +0100', phone-local
    source: text('source').notNull(),
    syncedAt: integer('synced_at').default(sql`extract(epoch from now())::integer`),
  },
  (t) => [index('apple_sleep_stages_start_idx').on(t.startDate)],
);
export type AppleSleepStage = typeof appleSleepStages.$inferSelect;
export type NewAppleSleepStage = typeof appleSleepStages.$inferInsert;

// ==========================================
// Trails — Activities, Tracks, Series
// ==========================================
// Source-agnostic workout records for /trails, including native and imported history.
//
// UNITS: these tables store real SI units in doublePrecision — metres,
// seconds, kilojoules, bpm. They deliberately do NOT follow the `value * 100`
// integer convention used by apple_health_metrics above. That convention has
// already produced values wrong by 100× on steps and strain, which read as
// display bugs and were not. Convert at the edge, never in storage.

export const activities = pgTable(
  'activities',
  {
    id: text('id').primaryKey(), // `${source}:${externalId}`
    source: text('source').notNull(), // 'apple' | 'whoop' | 'manual' | 'imported'
    externalId: text('external_id').notNull(),

    name: text('name').notNull(),
    // Normalised: run | trail_run | ride | mtb | walk | hike | swim | other
    activityType: text('activity_type').notNull(),
    rawType: text('raw_type'), // the source's own label, kept verbatim

    startDate: integer('start_date').notNull(), // unix seconds
    endDate: integer('end_date').notNull(),
    startDateLocal: text('start_date_local').notNull(), // ISO string for display
    timezone: text('timezone'),

    distanceM: doublePrecision('distance_m'),
    durationS: integer('duration_s').notNull(),
    activeDurationS: integer('active_duration_s'),
    elevationGainM: doublePrecision('elevation_gain_m'),
    elevationLossM: doublePrecision('elevation_loss_m'),

    avgHeartrate: integer('avg_heartrate'),
    maxHeartrate: integer('max_heartrate'),

    activeEnergyKj: doublePrecision('active_energy_kj'),
    totalEnergyKj: doublePrecision('total_energy_kj'),
    avgPaceSPerKm: doublePrecision('avg_pace_s_per_km'),
    avgCadence: doublePrecision('avg_cadence'),

    hasTrack: boolean('has_track').notNull().default(false),
    // Everything the source sent that we don't model, verbatim.
    metadata: jsonb('metadata'),

    // Owner corrections. `activityType` above keeps holding what the SOURCE said,
    // because ingest upserts it on every sync — an in-place edit would be
    // clobbered the next time the phone posted. Readers take
    // `typeOverride ?? activityType` via effectiveType() in trails/activity-meta.
    typeOverride: text('type_override'),
    // A bad recording (a drive logged as a ride, a lost fix) drops out of segment
    // matching without being deleted. The rebuild skips these outright.
    excludedFromSegments: boolean('excluded_from_segments').notNull().default(false),

    syncedAt: integer('synced_at').default(sql`extract(epoch from now())::integer`),
  },
  (t) => [
    uniqueIndex('activities_source_external_idx').on(t.source, t.externalId),
    index('activities_start_idx').on(t.startDate),
    index('activities_type_idx').on(t.activityType),
  ],
);

export type ActivityRecord = typeof activities.$inferSelect;
export type NewActivity = typeof activities.$inferInsert;

/**
 * Capability links for one activity's /health page.
 *
 * Same shape as `file_share_token` and for the same reasons: the raw token is
 * returned once at mint time and never persisted — only its SHA-256 — so a
 * database dump yields no working URLs, and every link is listed and killable.
 * SR-HEALTH owns the reading and writing of this table; Main owns the
 * declaration, because Main owns `drizzle-kit push`.
 *
 * Two deliberate differences from the drive's version:
 *
 *  - `expires_at` IS NULLABLE, and null means forever. The drive made it NOT
 *    NULL because the GPX links that preceded it had a nullable column that was
 *    never written, so every link it ever minted was permanent, unlisted and
 *    UNKILLABLE. The lesson there was the last two words: a link sent to family
 *    should not die on a timer, and this one is listed and revocable, which is
 *    what the incident was actually about.
 *
 *  - `trim_m` is the privacy zone. A GPS trace starts at the front door, so the
 *    shared copy drops this many metres off each end of the drawn line. The
 *    FIGURES are untouched — distance, climb and pace are the outing's real
 *    ones — because trimming a picture is a privacy decision and trimming a
 *    number would be a lie.
 */
export const activityShareTokens = pgTable(
  'activity_share_token',
  {
    id: text('id').primaryKey().default(sql`gen_random_uuid()::text`),
    activityId: text('activity_id')
      .notNull()
      .references(() => activities.id, { onDelete: 'cascade' }),
    tokenHash: text('token_hash').notNull(),
    /** Free text shown in the owner's share list, e.g. "WhatsApp to Dad". */
    label: text('label'),
    createdBy: text('created_by').notNull(),
    createdAt: timestamp('created_at', { withTimezone: true }).notNull().defaultNow(),
    /** Null is forever. See the note above. */
    expiresAt: timestamp('expires_at', { withTimezone: true }),
    revokedAt: timestamp('revoked_at', { withTimezone: true }),
    lastUsedAt: timestamp('last_used_at', { withTimezone: true }),
    useCount: integer('use_count').notNull().default(0),
    /** Metres trimmed off each end of the drawn trace. 0 shares it whole. */
    trimM: integer('trim_m').notNull().default(200),
    /**
     * The raw token, sealed to the owner's share-ledger key ($lib/shares/seal)
     * so /admin/access/shares can show the link's full URL. Null for links
     * minted before 2026-12-11 and wherever no seal key is configured. A dump
     * alone opens nothing: the private key is never in the database.
     */
    tokenSealed: text('token_sealed'),
  },
  (t) => [
    uniqueIndex('activity_share_token_hash_idx').on(t.tokenHash),
    index('activity_share_token_activity_idx').on(t.activityId),
  ],
);

export type ActivityShareToken = typeof activityShareTokens.$inferSelect;

// The GPS trace. One row per activity; coordinates are decimated on write.
export const activityTracks = pgTable(
  'activity_tracks',
  {
    id: serial('id').primaryKey(),
    activityId: text('activity_id')
      .notNull()
      .references(() => activities.id, { onDelete: 'cascade' }),
    // [[lng, lat, elevationM | null, secondsFromStart], ...]
    coordinates: jsonb('coordinates').notNull(),
    pointCount: integer('point_count').notNull(),
    bounds: jsonb('bounds').notNull(), // { n, s, e, w }
    polyline: text('polyline'), // encoded, for cheap list rendering
    distanceM: doublePrecision('distance_m'),
  },
  (t) => [uniqueIndex('activity_tracks_activity_idx').on(t.activityId)],
);

export type ActivityTrackRecord = typeof activityTracks.$inferSelect;
export type NewActivityTrack = typeof activityTracks.$inferInsert;

// Per-workout time series. One row per metric, samples inline as jsonb —
// a 1 Hz hour of heart rate is 3,600 points that are only ever read whole.
export const activitySeries = pgTable(
  'activity_series',
  {
    id: serial('id').primaryKey(),
    activityId: text('activity_id')
      .notNull()
      .references(() => activities.id, { onDelete: 'cascade' }),
    metric: text('metric').notNull(), // heart_rate | speed | cadence | altitude | power
    units: text('units').notNull(),
    sampleCount: integer('sample_count').notNull(),
    samples: jsonb('samples').notNull(), // [[secondsFromStart, value], ...]
  },
  (t) => [uniqueIndex('activity_series_activity_metric_idx').on(t.activityId, t.metric)],
);

export type ActivitySeriesRecord = typeof activitySeries.$inferSelect;
export type NewActivitySeries = typeof activitySeries.$inferInsert;

// ---------------------------------------------------------------------------
// Intra-route segments: stretches of ground covered more than once.
//
// Discovered by comparing the GPS traces of same-type activities against each
// other (see $lib/trails/segments). A segment is DIRECTIONAL — the same path
// walked back the other way is a different segment, because a climb and its
// descent are not comparable efforts. Laps within one activity each count as
// their own effort; that is the point of the exercise.
//
// Same unit convention as `activities` above: real SI in doublePrecision.
export const activitySegments = pgTable(
  'activity_segments',
  {
    id: serial('id').primaryKey(),
    // what3words-style triple, e.g. "heron.copper.stile". Stable across
    // rebuilds: reconciliation hands a recomputed segment the name of the
    // stored one it replaces, so a 30 m shift in geometry never renames a
    // place you have learned.
    name: text('name').notNull(),
    activityType: text('activity_type').notNull(),

    distanceM: doublePrecision('distance_m').notNull(),
    elevationGainM: doublePrecision('elevation_gain_m').notNull().default(0),
    elevationLossM: doublePrecision('elevation_loss_m').notNull().default(0),

    // [[lng, lat, elevationM | null, metresFromSegmentStart], ...]
    // The fourth slot is DISTANCE, not seconds: a segment has no clock of its
    // own. Deliberately the same arity as activity_tracks.coordinates so the
    // map components render it unchanged.
    coordinates: jsonb('coordinates').notNull(),
    pointCount: integer('point_count').notNull(),
    bounds: jsonb('bounds').notNull(), // { n, s, e, w }
    polyline: text('polyline'), // encoded, for thumbnails

    effortCount: integer('effort_count').notNull().default(0),
    firstEffortAt: integer('first_effort_at'), // unix seconds
    lastEffortAt: integer('last_effort_at'),

    updatedAt: integer('updated_at').default(sql`extract(epoch from now())::integer`),
  },
  (t) => [
    uniqueIndex('activity_segments_name_idx').on(t.name),
    index('activity_segments_type_idx').on(t.activityType),
  ],
);

export type ActivitySegmentRecord = typeof activitySegments.$inferSelect;
export type NewActivitySegment = typeof activitySegments.$inferInsert;

// One traversal of one segment. `startS`/`endS` are seconds from the start of
// the ACTIVITY — the same clock as activity_series, so a heart-rate window is
// a straight filter with no re-basing.
export const activitySegmentEfforts = pgTable(
  'activity_segment_efforts',
  {
    id: serial('id').primaryKey(),
    segmentId: integer('segment_id')
      .notNull()
      .references(() => activitySegments.id, { onDelete: 'cascade' }),
    activityId: text('activity_id')
      .notNull()
      .references(() => activities.id, { onDelete: 'cascade' }),

    startS: doublePrecision('start_s').notNull(),
    endS: doublePrecision('end_s').notNull(),
    durationS: doublePrecision('duration_s').notNull(),
    // The distance this effort actually covered, not the segment's canonical
    // length. Pace is computed from this one so nothing is overstated.
    distanceM: doublePrecision('distance_m').notNull(),
    speedMps: doublePrecision('speed_mps').notNull(),
    paceSPerKm: doublePrecision('pace_s_per_km').notNull(),

    avgHeartrate: doublePrecision('avg_heartrate'),
    maxHeartrate: integer('max_heartrate'),
    elevationGainM: doublePrecision('elevation_gain_m'),

    // Pace-at-HR, both directions of the same idea:
    // efficiency factor = metres/min per bpm (higher is better),
    // beats per km    = heartbeats spent per km (lower is better).
    efficiencyFactor: doublePrecision('efficiency_factor'),
    beatsPerKm: doublePrecision('beats_per_km'),

    // Absolute clock, for ordering a leaderboard without joining activities.
    startedAt: integer('started_at').notNull(),
    // Which lap this was, when one activity covers a segment more than once.
    lapIndex: integer('lap_index').notNull().default(1),
  },
  (t) => [
    uniqueIndex('activity_segment_efforts_unique_idx').on(t.segmentId, t.activityId, t.lapIndex),
    index('activity_segment_efforts_segment_idx').on(t.segmentId),
    index('activity_segment_efforts_activity_idx').on(t.activityId),
  ],
);

export type ActivitySegmentEffortRecord = typeof activitySegmentEfforts.$inferSelect;
export type NewActivitySegmentEffort = typeof activitySegmentEfforts.$inferInsert;

// A route you intend to run, as opposed to one you have run. Kept apart from
// `activities` because the two answer different questions and have different
// lifecycles — a plan can be discarded, re-planned, or run many times.
//
// A recording made in the field does NOT land here: it becomes a row in
// `activities` with source='recorded', so it sits alongside the Apple ones on
// /health/activities instead of in a parallel world.
export const plannedRoutes = pgTable(
  'planned_routes',
  {
    id: text('id').primaryKey(), // uuid
    name: text('name').notNull(),
    sport: text('sport').notNull(), // run | trail_run | ride | mtb | hike | walk
    source: text('source').notNull().default('planned'), // 'planned' | 'imported'

    coordinates: jsonb('coordinates').notNull(), // [[lng, lat, ele|null], ...]
    bounds: jsonb('bounds').notNull(),
    polyline: text('polyline'),

    distanceM: doublePrecision('distance_m').notNull(),
    ascentM: doublePrecision('ascent_m'),
    descentM: doublePrecision('descent_m'),
    durationS: integer('duration_s'), // the router's estimate

    /** 0..1 from the loop-quality scorer. Null for an imported GPX. */
    score: doublePrecision('score'),
    /** Full RouteScore — overlap, spurs, terrain, profile, notes. */
    scoreBreakdown: jsonb('score_breakdown'),
    targetDistanceM: doublePrecision('target_distance_m'),

    notes: text('notes'),
    createdAt: integer('created_at').default(sql`extract(epoch from now())::integer`),
  },
  (t) => [index('planned_routes_created_idx').on(t.createdAt), index('planned_routes_sport_idx').on(t.sport)],
);

export type PlannedRouteRecord = typeof plannedRoutes.$inferSelect;
export type NewPlannedRoute = typeof plannedRoutes.$inferInsert;

// Points of interest hung off a planned route — parking, water, a gate that
// sticks. Ported from JKAImaps, where they lived in IndexedDB and could not be
// seen from anywhere else.
export const routeWaypoints = pgTable(
  'route_waypoints',
  {
    id: text('id').primaryKey(),
    routeId: text('route_id')
      .notNull()
      .references(() => plannedRoutes.id, { onDelete: 'cascade' }),
    name: text('name').notNull(),
    icon: text('icon').notNull().default('custom'), // parking | water | viewpoint | pub | shelter | gate | custom
    lat: doublePrecision('lat').notNull(),
    lng: doublePrecision('lng').notNull(),
    note: text('note'),
    createdAt: integer('created_at').default(sql`extract(epoch from now())::integer`),
  },
  (t) => [index('route_waypoints_route_idx').on(t.routeId)],
);

export type RouteWaypointRecord = typeof routeWaypoints.$inferSelect;
export type NewRouteWaypoint = typeof routeWaypoints.$inferInsert;

// ==========================================
// Hero Titles — Cached landing-page hero copy
// ==========================================

export const heroTitles = pgTable('hero_titles', {
  id: serial('id').primaryKey(),
  hrBucket: integer('hr_bucket').notNull(),
  stepsBucket: integer('steps_bucket').notNull(),
  tempBucket: integer('temp_bucket').notNull(),
  hrCentroid: integer('hr_centroid').notNull(),
  stepsCentroid: integer('steps_centroid').notNull(),
  tempCentroid: integer('temp_centroid').notNull(),
  primary: text('primary').notNull(),
  ghost: text('ghost').notNull(),
  strapTemplate: text('strap_template').notNull(),
  style: text('style'),
  generatedAt: timestamp('generated_at', { withTimezone: true }).defaultNow(),
});

// ==========================================
// Deep Dive — Research Agent
// ==========================================

export const researchSessions = pgTable('research_session', {
  id: text('id').primaryKey().default(sql`gen_random_uuid()::text`),
  topic: text('topic').notNull(),
  goals: jsonb('goals').notNull().default(sql`'[]'::jsonb`),
  status: text('status').notNull().default('draft'),
  timeLimitMinutes: integer('time_limit_minutes'),
  config: jsonb('config').notNull().default(sql`'{}'::jsonb`),
  report: jsonb('report'),
  /**
   * LEGACY plaintext share token, from before links were hashed (2026-10-02).
   * Nothing writes a new value here: $lib/deepdive/share moves a legacy token
   * into `shareTokenHash` (and nulls this) the first time it is used or
   * re-issued, and scripts/migrations/2026-10-02-research-share-token-hash.sql
   * does the same for the rest. Kept declared so the push never drops it.
   */
  shareToken: text('share_token').unique(),
  /** sha256 (hex) of the share link's token — the raw token is shown once. */
  shareTokenHash: text('share_token_hash').unique(),
  /** The link's token sealed to the share-ledger key ($lib/shares/seal); null before 2026-12-11. */
  shareTokenSealed: text('share_token_sealed'),
  parentSessionId: text('parent_session_id'),
  seedContext: jsonb('seed_context'),
  /**
   * Whose run this is: 'owner' (John's — every run before access groups),
   * 'household', or a member's `u_…`. Children (sources, facts, entities…)
   * follow their session. Read through $lib/server/area-scope; see
   * $lib/deepdive/session-access.server.
   */
  principalId: text('principal_id').notNull().default('owner'),
  createdAt: timestamp('created_at', { withTimezone: true }).notNull().defaultNow(),
  completedAt: timestamp('completed_at', { withTimezone: true }),

  // --- v3: depth tiers, scope, budget (see $lib/deepdive/depth, /scope) ---
  /**
   * 'instant' | 'scan' | 'brief' | 'investigation'. The single thing a user
   * picks; expands server-side into config + phases + budget + pinned model.
   * Defaults to 'investigation' so pre-v3 rows read as what they actually were.
   */
  depth: text('depth').notNull().default('investigation'),
  /**
   * How an `instant` run reached the web: 'off' | 'fast' | 'free'.
   *
   * Only meaningful for that tier — every other tier gathers its own sources
   * through Tavily. Stored rather than derived because the three routes differ
   * in what they cost, how quick they are and how far the answer can be
   * trusted, and a finished run has to be able to say which one it took.
   */
  grounding: text('grounding').notNull().default('off'),
  /** ResearchScope — domain binding, seed urls, recency. */
  scope: jsonb('scope'),
  /** Wall-clock allowance in ms; null for unbudgeted investigations. */
  budgetMs: integer('budget_ms'),
  /** The agreed query plan from the definition stage, before any spend. */
  plan: jsonb('plan'),
  /** Total wall-clock, written on completion. Mirrors quick_answer.duration_ms. */
  durationMs: integer('duration_ms'),
  /**
   * Explicit worker heartbeat. Liveness is NEVER derived by subtracting
   * `updatedAt` — a row touched by an unrelated write would read as alive, and
   * a worker busy inside one long call would read as dead. Only the worker
   * writes this, and only while it is genuinely running.
   */
  heartbeatAt: timestamp('heartbeat_at', { withTimezone: true }),
  /** Set when a run is adopted by the resume sweep, for provenance. */
  resumedAt: timestamp('resumed_at', { withTimezone: true }),
  /** Why a run failed. Previously only ever reached console.error. */
  errorMessage: text('error_message'),
  /**
   * Which phase a resumed run should pick up at.
   *
   * The phase normally lives in `status` ('phase2' and so on), but pausing has
   * to overwrite `status` with 'paused' — so without this column a pause would
   * throw away everything the run had got through and restart at lead
   * generation. Null on every run that is not paused.
   */
  resumeFrom: text('resume_from'),
  /**
   * What this run cost at Tavily, in calls and in billed credits.
   *
   * Kept on the row rather than derived, because Tavily has no per-request
   * receipt to reconcile against later: the only moment the spend is knowable
   * is the moment the call returns. `research_credits` is the account-wide
   * number and answers a different question — see $lib/deepdive/tavily-usage.
   */
  tavilySearches: integer('tavily_searches').notNull().default(0),
  tavilyExtracts: integer('tavily_extracts').notNull().default(0),
  tavilyCredits: integer('tavily_credits').notNull().default(0),

  // --- The step engine (2026-12-30, see $lib/research/README.md) ---
  /** 'classic' (in-process runners: instant, scan, brief, and every older run) | 'steps' (research_step). */
  engine: text('engine').notNull().default('classic'),
  /** The recipe: 'knowledge' | 'code' | 'creative' | ... ($lib/research/kinds). Independent of depth. */
  kind: text('kind').notNull().default('knowledge'),
  /** 'once' (until answered) | 'standing' (keeps looking until `endsAt`). */
  mode: text('mode').notNull().default('once'),
  /** The round being worked; each round is plan, gather, compare, write. */
  round: integer('round').notNull().default(0),
  /** Asked for by a page, the phone or jkai; honoured by the worker between steps. */
  stopRequestedAt: timestamp('stop_requested_at', { withTimezone: true }),
  pauseRequestedAt: timestamp('pause_requested_at', { withTimezone: true }),
  /** A resting standing run starts its next round at this time. */
  nextRoundAt: timestamp('next_round_at', { withTimezone: true }),
  endsAt: timestamp('ends_at', { withTimezone: true }),
  cadenceHours: integer('cadence_hours'),
  /** ResearchLimits: ceilings on paid searches, model calls, documents and rounds. */
  limits: jsonb('limits'),
  /** The run's folder in Drive, e.g. `research/<slug>-<short id>`. */
  driveFolder: text('drive_folder'),
  /** The jkai thread that asked for it, so the answer can go back there. */
  conversationId: text('conversation_id'),
  /** When its owner last opened it: anything later is "new". */
  seenAt: timestamp('seen_at', { withTimezone: true }),
});

export type ResearchSession = typeof researchSessions.$inferSelect;
export type NewResearchSession = typeof researchSessions.$inferInsert;

export const sources = pgTable('source', {
  id: text('id').primaryKey().default(sql`gen_random_uuid()::text`),
  sessionId: text('session_id').notNull().references(() => researchSessions.id),
  url: text('url').notNull(),
  title: text('title'),
  snippet: text('snippet'),
  domain: text('domain'),
  category: text('category'),
  phase: integer('phase').notNull(),
  credibilityScore: doublePrecision('credibility_score'),
  credibilityType: text('credibility_type'),
  fetchedAt: timestamp('fetched_at', { withTimezone: true }).notNull().defaultNow(),
  // --- Research Desk (canvas) additive columns ---
  canvasX: doublePrecision('canvas_x'), // null = auto-layout
  canvasY: doublePrecision('canvas_y'),
  pinned: boolean('pinned').notNull().default(false),
  deskState: text('desk_state').notNull().default('unfiled'), // 'unfiled'|'filed'|'synthesized'|'archived'
  deskCategory: text('desk_category'),
  synthesisRunId: text('synthesis_run_id'), // FK -> synthesis_runs.id (nullable, no DB constraint)
  /**
   * The frontier lead that found this source. Null for sources gathered before
   * the frontier existed, and for red-team sources (phase 3 searches a claim,
   * not a line of enquiry). This is what lets phase 2 attribute extracted facts
   * back to the query that produced them — without it a lead cannot be judged,
   * because gathering and extraction happen in different phases.
   */
  leadId: text('lead_id'),
  // --- The step engine: this row is the link between a run and a stored page ---
  documentId: text('document_id'),
  /** The citation number, given once and never reused. Null on classic runs, which number by order. */
  number: integer('number'),
  /** 'search' | 'added' | 'link' | 'past' | 'watch': how the run came by it. */
  addedBy: text('added_by').notNull().default('search'),
  /** 'found' | 'read' | 'used' | 'unreadable' | 'skipped' */
  readState: text('read_state').notNull().default('found'),
}, (t) => [
  index('source_session_idx').on(t.sessionId),
  index('source_document_idx').on(t.documentId),
  uniqueIndex('source_session_document_idx').on(t.sessionId, t.documentId).where(sql`document_id is not null`),
]);

export type Source = typeof sources.$inferSelect;

export const facts = pgTable('fact', {
  id: text('id').primaryKey().default(sql`gen_random_uuid()::text`),
  sessionId: text('session_id').notNull().references(() => researchSessions.id),
  sourceId: text('source_id').notNull().references(() => sources.id),
  content: text('content').notNull(),
  eventDate: timestamp('event_date', { withTimezone: true }),
  discoveredAt: timestamp('discovered_at', { withTimezone: true }).notNull().defaultNow(),
  confidence: doublePrecision('confidence').notNull().default(0.5),
  isCounterfactual: boolean('is_counterfactual').notNull().default(false),
  refutesFactId: text('refutes_fact_id').references((): any => facts.id),
  tags: jsonb('tags').notNull().default(sql`'[]'::jsonb`),
  embedding: vector('embedding'),
  embeddingModel: text('embedding_model'), // which model produced `embedding` (provenance + re-embed gate)
  noveltyScore: doublePrecision('novelty_score'),
  sourceAgreement: integer('source_agreement'),
  // --- Research Desk (canvas) additive columns ---
  canvasX: doublePrecision('canvas_x'), // null = auto-layout
  canvasY: doublePrecision('canvas_y'),
  pinned: boolean('pinned').notNull().default(false),
  deskState: text('desk_state').notNull().default('unfiled'), // 'unfiled'|'filed'|'synthesized'|'archived'
  deskCategory: text('desk_category'), // distinct from sources.category; new to facts
  synthesisRunId: text('synthesis_run_id'), // FK -> synthesis_runs.id (nullable, no DB constraint)
  // --- The step engine ---
  /** 'agreed' | 'single' | 'disputed' | 'contradicted'; null on classic runs. See $lib/research/standing. */
  standing: text('standing'),
  /** The round that found it. */
  round: integer('round'),
  /** Thrown away by its owner: kept out of answers and search. */
  dismissedAt: timestamp('dismissed_at', { withTimezone: true }),
}, (t) => [index('fact_session_idx').on(t.sessionId), index('fact_source_idx').on(t.sourceId)]);

export type Fact = typeof facts.$inferSelect;

/** Which pages say it, which say otherwise, and in what words. The quote is checked against the stored text by code. */
export const factEvidence = pgTable('fact_evidence', {
  id: text('id').primaryKey().default(sql`gen_random_uuid()::text`),
  sessionId: text('session_id').notNull().references(() => researchSessions.id, { onDelete: 'cascade' }),
  factId: text('fact_id').notNull().references(() => facts.id, { onDelete: 'cascade' }),
  sourceId: text('source_id').notNull().references(() => sources.id, { onDelete: 'cascade' }),
  /** 'supports' | 'contradicts' */
  stance: text('stance').notNull().default('supports'),
  quote: text('quote').notNull(),
  /** Where the quote starts in the stored text. */
  charStart: integer('char_start'),
  createdAt: timestamp('created_at', { withTimezone: true }).notNull().defaultNow(),
}, (t) => [
  index('fact_evidence_session_idx').on(t.sessionId),
  index('fact_evidence_source_idx').on(t.sourceId),
  uniqueIndex('fact_evidence_once_idx').on(t.factId, t.sourceId, t.stance),
]);

export type FactEvidence = typeof factEvidence.$inferSelect;

/**
 * The step queue. The background process claims one with a lease, does it in
 * about a minute and records it; an expired lease is claimed again, so a step
 * must be safe to repeat. `ord` is the barrier: a step waits for every
 * unfinished step of its run with a lower one. Null means it waits for nothing.
 */
export const researchSteps = pgTable('research_step', {
  id: text('id').primaryKey().default(sql`gen_random_uuid()::text`),
  /** Null for work that belongs to no run, such as a page watched for its own sake. */
  sessionId: text('session_id').references(() => researchSessions.id, { onDelete: 'cascade' }),
  kind: text('kind').notNull(),
  /** Unique within a run, so the same work is never queued twice. */
  key: text('key').notNull(),
  round: integer('round').notNull().default(0),
  ord: integer('ord'),
  payload: jsonb('payload').notNull().default(sql`'{}'::jsonb`),
  /** queued | running | done | failed | skipped */
  status: text('status').notNull().default('queued'),
  runAfter: timestamp('run_after', { withTimezone: true }).notNull().defaultNow(),
  leaseBy: text('lease_by'),
  leaseUntil: timestamp('lease_until', { withTimezone: true }),
  attempts: integer('attempts').notNull().default(0),
  paidSearches: integer('paid_searches').notNull().default(0),
  modelCalls: integer('model_calls').notNull().default(0),
  /** One plain sentence for the page: what this step did. */
  note: text('note'),
  result: jsonb('result'),
  error: text('error'),
  createdAt: timestamp('created_at', { withTimezone: true }).notNull().defaultNow(),
  startedAt: timestamp('started_at', { withTimezone: true }),
  finishedAt: timestamp('finished_at', { withTimezone: true }),
}, (t) => [
  uniqueIndex('research_step_key_idx').on(t.sessionId, t.key),
  index('research_step_due_idx').on(t.status, t.runAfter),
  index('research_step_session_idx').on(t.sessionId, t.status, t.ord),
]);

export type ResearchStep = typeof researchSteps.$inferSelect;

/** One page or file, fetched once and shared by every run that uses it. */
export const researchDocuments = pgTable('research_document', {
  id: text('id').primaryKey().default(sql`gen_random_uuid()::text`),
  /** The normalised address ($lib/research/url), or `drive:<file id>` for a file of the owner's. */
  key: text('key').notNull().unique(),
  url: text('url').notNull(),
  title: text('title'),
  publisher: text('publisher'),
  /** 'page' | 'pdf' | 'paper' | 'repo' | 'data' | 'file' */
  kind: text('kind').notNull().default('page'),
  author: text('author'),
  publishedAt: timestamp('published_at', { withTimezone: true }),
  licence: text('licence'),
  text: text('text'),
  contentHash: text('content_hash'),
  etag: text('etag'),
  lastModified: text('last_modified'),
  /** 'unread' | 'ok' | 'blocked' | 'gone' | 'failed' */
  fetchState: text('fetch_state').notNull().default('unread'),
  /** Which route worked: 'local' | 'pdf' | 'api' | 'archive' | 'tavily' | 'browser' | 'drive' */
  fetchedBy: text('fetched_by'),
  fetchedAt: timestamp('fetched_at', { withTimezone: true }),
  fetchError: text('fetch_error'),
  driveFileId: text('drive_file_id'),
  createdAt: timestamp('created_at', { withTimezone: true }).notNull().defaultNow(),
}, (t) => [index('research_document_hash_idx').on(t.contentHash)]);

export type ResearchDocument = typeof researchDocuments.$inferSelect;

/** What a page said before it changed. Only written when it really changed. */
export const researchDocumentVersions = pgTable('research_document_version', {
  id: text('id').primaryKey().default(sql`gen_random_uuid()::text`),
  documentId: text('document_id').notNull().references(() => researchDocuments.id, { onDelete: 'cascade' }),
  text: text('text').notNull(),
  contentHash: text('content_hash').notNull(),
  /** [{ op: 'added' | 'removed', text }] against the version after it. */
  changes: jsonb('changes').notNull().default(sql`'[]'::jsonb`),
  summary: text('summary'),
  takenAt: timestamp('taken_at', { withTimezone: true }).notNull().defaultNow(),
}, (t) => [index('research_document_version_doc_idx').on(t.documentId, t.takenAt)]);

export type ResearchDocumentVersion = typeof researchDocumentVersions.$inferSelect;

/** A page somebody asked to be told about. */
export const researchWatches = pgTable('research_watch', {
  id: text('id').primaryKey().default(sql`gen_random_uuid()::text`),
  documentId: text('document_id').notNull().references(() => researchDocuments.id, { onDelete: 'cascade' }),
  sessionId: text('session_id').references(() => researchSessions.id, { onDelete: 'cascade' }),
  principalId: text('principal_id').notNull().default('owner'),
  /** 'on' | 'paused' | 'ended' */
  status: text('status').notNull().default('on'),
  /** Tell him at once, not in the digest. */
  important: boolean('important').notNull().default(false),
  everyHours: integer('every_hours').notNull().default(24),
  nextCheckAt: timestamp('next_check_at', { withTimezone: true }).notNull().defaultNow(),
  lastCheckedAt: timestamp('last_checked_at', { withTimezone: true }),
  lastChangedAt: timestamp('last_changed_at', { withTimezone: true }),
  /** A change seen once and not yet confirmed by a second read. */
  pendingHash: text('pending_hash'),
  unchangedChecks: integer('unchanged_checks').notNull().default(0),
  failedChecks: integer('failed_checks').notNull().default(0),
  lastError: text('last_error'),
  endsAt: timestamp('ends_at', { withTimezone: true }),
  createdAt: timestamp('created_at', { withTimezone: true }).notNull().defaultNow(),
}, (t) => [
  index('research_watch_due_idx').on(t.status, t.nextCheckAt),
  index('research_watch_session_idx').on(t.sessionId),
  index('research_watch_document_idx').on(t.documentId),
]);

export type ResearchWatch = typeof researchWatches.$inferSelect;

/** "What's new": the dated feed of a run. */
export const researchUpdates = pgTable('research_update', {
  id: text('id').primaryKey().default(sql`gen_random_uuid()::text`),
  sessionId: text('session_id').notNull().references(() => researchSessions.id, { onDelete: 'cascade' }),
  /** 'finding' | 'changed-mind' | 'page-changed' | 'answer' | 'gap' | 'note' */
  kind: text('kind').notNull(),
  headline: text('headline').notNull(),
  body: text('body'),
  factIds: jsonb('fact_ids').notNull().default(sql`'[]'::jsonb`),
  sourceIds: jsonb('source_ids').notNull().default(sql`'[]'::jsonb`),
  /** True when it alters the conclusion: the only kind that may interrupt. */
  material: boolean('material').notNull().default(false),
  toldAt: timestamp('told_at', { withTimezone: true }),
  createdAt: timestamp('created_at', { withTimezone: true }).notNull().defaultNow(),
}, (t) => [index('research_update_session_idx').on(t.sessionId, t.createdAt)]);

export type ResearchUpdate = typeof researchUpdates.$inferSelect;

/** A tie from a run to another run or to something else on the site, with the reason. */
export const researchLinks = pgTable('research_link', {
  id: text('id').primaryKey().default(sql`gen_random_uuid()::text`),
  sessionId: text('session_id').notNull().references(() => researchSessions.id, { onDelete: 'cascade' }),
  /** 'research' or one of the site's kinds: file, trip, post, note, email, event, news, project ... */
  toKind: text('to_kind').notNull(),
  toRef: text('to_ref').notNull(),
  title: text('title').notNull(),
  href: text('href'),
  /** Why, in words: "both use the same NAO report". */
  reason: text('reason').notNull(),
  /** 'page' | 'parent' | 'name' | 'meaning' | 'by-hand' */
  how: text('how').notNull(),
  score: doublePrecision('score').notNull().default(0),
  dismissedAt: timestamp('dismissed_at', { withTimezone: true }),
  createdAt: timestamp('created_at', { withTimezone: true }).notNull().defaultNow(),
}, (t) => [
  uniqueIndex('research_link_once_idx').on(t.sessionId, t.toKind, t.toRef),
  index('research_link_to_idx').on(t.toKind, t.toRef),
]);

export type ResearchLink = typeof researchLinks.$inferSelect;

/** Something made from research: a report, a microsite, a drawing, a casebook, an audio edition, a draft. */
export const researchArtefacts = pgTable('research_artefact', {
  id: text('id').primaryKey().default(sql`gen_random_uuid()::text`),
  /** Null when it draws on several runs; `inputs.sessionIds` then says which. */
  sessionId: text('session_id').references(() => researchSessions.id, { onDelete: 'cascade' }),
  principalId: text('principal_id').notNull().default('owner'),
  /** ArtefactKind in $lib/research/types. */
  kind: text('kind').notNull(),
  title: text('title').notNull(),
  /** 'queued' | 'making' | 'ready' | 'failed' */
  status: text('status').notNull().default('queued'),
  /** What was asked for: ArtefactRequest. */
  inputs: jsonb('inputs').notNull().default(sql`'{}'::jsonb`),
  /** The made thing when it is text: html, svg, markdown, or chapters. */
  content: jsonb('content'),
  /** When it lives elsewhere, such as a casebook's slug. */
  externalRef: text('external_ref'),
  href: text('href'),
  driveFileId: text('drive_file_id'),
  costUsd: doublePrecision('cost_usd'),
  error: text('error'),
  /** Set when a page or finding it used has changed since. */
  staleAt: timestamp('stale_at', { withTimezone: true }),
  staleReason: text('stale_reason'),
  createdAt: timestamp('created_at', { withTimezone: true }).notNull().defaultNow(),
  updatedAt: timestamp('updated_at', { withTimezone: true }).notNull().defaultNow(),
}, (t) => [index('research_artefact_session_idx').on(t.sessionId, t.createdAt)]);

export type ResearchArtefact = typeof researchArtefacts.$inferSelect;

/** A quick fact check, kept so the same claim is not checked twice. */
export const researchChecks = pgTable('research_check', {
  id: text('id').primaryKey().default(sql`gen_random_uuid()::text`),
  principalId: text('principal_id').notNull().default('owner'),
  sessionId: text('session_id').references(() => researchSessions.id, { onDelete: 'set null' }),
  claim: text('claim').notNull(),
  /** Normalised claim, for finding an earlier check. */
  claimKey: text('claim_key').notNull(),
  /** 'queued' | 'working' | 'done' | 'failed'. One cut short stays 'working' until the background has finished it. */
  status: text('status').notNull().default('queued'),
  /** 'supported' | 'disputed' | 'contradicted' | 'not-found' */
  verdict: text('verdict'),
  summary: text('summary'),
  /** CheckEvidence[]: { url, title, publisher, stance, quote }. */
  evidence: jsonb('evidence').notNull().default(sql`'[]'::jsonb`),
  /** 'page' | 'jkai' | 'phone' | 'studio' */
  askedFrom: text('asked_from').notNull().default('page'),
  error: text('error'),
  createdAt: timestamp('created_at', { withTimezone: true }).notNull().defaultNow(),
  checkedAt: timestamp('checked_at', { withTimezone: true }),
}, (t) => [index('research_check_claim_idx').on(t.principalId, t.claimKey)]);

export type ResearchCheck = typeof researchChecks.$inferSelect;

// Semantic index over the SOURCE MATERIALS of a research session — the fetched
// page content, chunked. Complements `fact` (distilled claims): a source chunk
// is raw source text the extractor may not have turned into a fact, so @research
// can retrieve passages the fact layer skipped. Populated during phase 2 (see
// $lib/deepdive/source-index). Embedded with the SAME model as fact.embedding
// (deepdive getEmbeddingModel — text-embedding-3-small, 1536-dim) so
// searchResearch can UNION facts + chunks against one query vector.
export const sourceChunks = pgTable(
  'source_chunk',
  {
    id: text('id').primaryKey().default(sql`gen_random_uuid()::text`),
    sessionId: text('session_id').notNull().references(() => researchSessions.id),
    sourceId: text('source_id').notNull().references(() => sources.id),
    chunkOrd: integer('chunk_ord').notNull(), // 0-based ordinal within the source
    text: text('text').notNull(),             // the chunk text that was embedded
    charStart: integer('char_start').notNull(),
    charEnd: integer('char_end').notNull(),
    embedding: vector('embedding'),           // 1536-dim, same space as fact.embedding (null if embed failed)
    embeddingModel: text('embedding_model'),  // which model produced `embedding` (provenance)
    createdAt: timestamp('created_at', { withTimezone: true }).notNull().defaultNow(),
  },
  (table) => ({
    bySource: index('source_chunk_source_idx').on(table.sourceId),
    bySession: index('source_chunk_session_idx').on(table.sessionId),
    uniqChunk: uniqueIndex('source_chunk_source_ord_idx').on(table.sourceId, table.chunkOrd),
  }),
);

export type SourceChunk = typeof sourceChunks.$inferSelect;
export type NewSourceChunk = typeof sourceChunks.$inferInsert;

/**
 * The research frontier: one row per line of enquiry.
 *
 * This is deliberately three things at once, because they are the same thing:
 *
 *  - the WORK QUEUE the engine pulls from (replacing an in-memory FIFO array
 *    that had no scores and vanished on restart),
 *  - the GRAPH the user watches — lead nodes, parent edges, and the branches
 *    that got abandoned,
 *  - the RESUME RECORD, since a durable queue is what lets a worker that died
 *    mid-run be picked up instead of stranding the session forever. Seven of
 *    thirty-one production sessions were stranded in a non-terminal state
 *    before this existed, the oldest for four months.
 */
export const researchLeads = pgTable(
  'research_lead',
  {
    id: text('id').primaryKey().default(sql`gen_random_uuid()::text`),
    sessionId: text('session_id')
      .notNull()
      .references(() => researchSessions.id, { onDelete: 'cascade' }),
    /** The search query this lead represents. */
    query: text('query').notNull(),
    /** Lead this one was spawned from; null for the seed round. */
    parentId: text('parent_id'),
    /** Hops from a seed lead — used to bound how far a branch may run. */
    depth: integer('depth').notNull().default(0),
    /** What spawned it: 'seed' | 'entity' | 'gap' | 'hypothesis' | 'followup'. */
    origin: text('origin').notNull().default('seed'),
    /** Human-readable provenance, e.g. the entity name that suggested it. */
    originDetail: text('origin_detail'),
    /** queued | running | productive | exhausted | drifted | failed | pruned */
    status: text('status').notNull().default('queued'),
    /** Why it ended up in that status, in words a person can read. */
    reason: text('reason'),
    /** Yield score; orders the frontier. */
    score: doublePrecision('score'),
    /** The measured signals behind the verdict, kept for the UI and for tuning. */
    metrics: jsonb('metrics'),
    createdAt: timestamp('created_at', { withTimezone: true }).notNull().defaultNow(),
    startedAt: timestamp('started_at', { withTimezone: true }),
    completedAt: timestamp('completed_at', { withTimezone: true }),
  },
  (table) => ({
    bySession: index('research_lead_session_idx').on(table.sessionId),
    byStatus: index('research_lead_status_idx').on(table.sessionId, table.status),
  }),
);

export type ResearchLead = typeof researchLeads.$inferSelect;
export type NewResearchLead = typeof researchLeads.$inferInsert;

export const entities = pgTable('entity', {
  id: text('id').primaryKey().default(sql`gen_random_uuid()::text`),
  sessionId: text('session_id').notNull().references(() => researchSessions.id),
  name: text('name').notNull(),
  type: text('type').notNull(),
  description: text('description'),
  firstSeenAt: timestamp('first_seen_at', { withTimezone: true }).notNull().defaultNow(),
  // --- Research Desk (canvas) additive columns ---
  canvasX: doublePrecision('canvas_x'), // null = auto-layout
  canvasY: doublePrecision('canvas_y'),
  pinned: boolean('pinned').notNull().default(false),
  deskState: text('desk_state').notNull().default('unfiled'), // 'unfiled'|'filed'|'synthesized'|'archived'
  deskCategory: text('desk_category'),
  synthesisRunId: text('synthesis_run_id'), // FK -> synthesis_runs.id (nullable, no DB constraint)
}, (t) => [
  // Everything that touches entities scopes by session — the desk hydrate, the
  // network endpoint, the frontier's novelty check, and the per-name existence
  // check the extractor runs once PER ENTITY it recognises. The table had only
  // its primary key, so each of those was a full scan of every entity from
  // every dive ever run.
  index('entity_session_idx').on(t.sessionId),
]);

export type Entity = typeof entities.$inferSelect;

export const entityMentions = pgTable('entity_mention', {
  id: text('id').primaryKey().default(sql`gen_random_uuid()::text`),
  entityId: text('entity_id').notNull().references(() => entities.id),
  factId: text('fact_id').notNull().references(() => facts.id),
  context: text('context'),
}, (t) => [
  // entity_mention has no session_id (scope goes through the fact), so every
  // read of it is by entity — centrality in post-processing, the inspector's
  // "appears in", and the corroboration count a graph commit derives.
  index('entity_mention_entity_idx').on(t.entityId),
  index('entity_mention_fact_idx').on(t.factId),
]);

export type EntityMention = typeof entityMentions.$inferSelect;

export const relationships = pgTable('relationship', {
  id: text('id').primaryKey().default(sql`gen_random_uuid()::text`),
  sessionId: text('session_id').notNull().references(() => researchSessions.id),
  fromEntityId: text('from_entity_id').references(() => entities.id),
  toEntityId: text('to_entity_id').references(() => entities.id),
  fromFactId: text('from_fact_id').references(() => facts.id),
  toFactId: text('to_fact_id').references(() => facts.id),
  relationshipType: text('relationship_type').notNull(),
  sentiment: text('sentiment').notNull(),
  strength: doublePrecision('strength').notNull().default(0.5),
  sourceId: text('source_id').references(() => sources.id),
}, (t) => [
  // Reads are always "this session's edges" — the network endpoint, the desk,
  // the Word export, centrality.
  index('relationship_session_idx').on(t.sessionId),
  // The duplicate check the extractor runs before every insert. Without it,
  // storing N relationships costs N scans of a table holding every edge from
  // every dive — and now that extraction is no longer gated to one tier, N is
  // in the thousands per investigation.
  //
  // NOT unique, deliberately: `.unique()` on a populated table silently breaks
  // non-interactive `drizzle-kit push` (see the note on drizzle's rename
  // prompt), and the dedup this supports is done in the application anyway.
  index('relationship_session_pair_idx').on(t.sessionId, t.fromEntityId, t.toEntityId),
]);

export type Relationship = typeof relationships.$inferSelect;

// ==========================================
// Deep Dive — Global Entities (cross-session)
// ==========================================

export const globalEntities = pgTable('global_entity', {
  id: text('id').primaryKey().default(sql`gen_random_uuid()::text`),
  canonicalName: text('canonical_name').notNull(),
  type: text('type').notNull(),
  description: text('description'),
  embedding: vector('embedding'),
  createdAt: timestamp('created_at', { withTimezone: true }).notNull().defaultNow(),
});

export type GlobalEntity = typeof globalEntities.$inferSelect;

export const globalEntityLinks = pgTable('global_entity_link', {
  id: text('id').primaryKey().default(sql`gen_random_uuid()::text`),
  globalEntityId: text('global_entity_id').notNull().references(() => globalEntities.id),
  sessionEntityId: text('session_entity_id').notNull().references(() => entities.id),
  sessionId: text('session_id').notNull().references(() => researchSessions.id),
  confidence: doublePrecision('confidence').notNull().default(0.8),
});

export type GlobalEntityLink = typeof globalEntityLinks.$inferSelect;

// ==========================================
// Deep Dive — Narrative Builder
// ==========================================

export const narrativeItems = pgTable('narrative_item', {
  id: text('id').primaryKey().default(sql`gen_random_uuid()::text`),
  sessionId: text('session_id').notNull().references(() => researchSessions.id),
  factId: text('fact_id').references(() => facts.id),
  sortOrder: integer('sort_order').notNull(),
  annotation: text('annotation'),
  createdAt: timestamp('created_at', { withTimezone: true }).notNull().defaultNow(),
});

export type NarrativeItem = typeof narrativeItems.$inferSelect;

// ==========================================
// Agent Transparency — Tasks, Actions, Activity
// ==========================================

export const agentTasks = pgTable('agent_tasks', {
  id: text('id').primaryKey().default(sql`gen_random_uuid()::text`),
  title: text('title').notNull(),
  description: text('description'),
  status: text('status').notNull().default('pending'), // pending | planning | active | paused | completed | failed
  priority: integer('priority').default(0),
  originChannel: text('origin_channel'), // whatsapp | telegram | web | etc
  originSender: text('origin_sender'), // sender ID for reply routing
  steps: jsonb('steps').default(sql`'[]'::jsonb`),
  currentStep: integer('current_step').default(0),
  result: text('result'),
  createdAt: timestamp('created_at', { withTimezone: true }).notNull().defaultNow(),
  updatedAt: timestamp('updated_at', { withTimezone: true }).notNull().defaultNow(),
  completedAt: timestamp('completed_at', { withTimezone: true }),
});

export type AgentTask = typeof agentTasks.$inferSelect;
export type NewAgentTask = typeof agentTasks.$inferInsert;

export const agentActions = pgTable('agent_actions', {
  id: text('id').primaryKey().default(sql`gen_random_uuid()::text`),
  taskId: text('task_id').references(() => agentTasks.id, { onDelete: 'set null' }),
  sessionId: text('session_id'),
  actionType: text('action_type').notNull(), // tool_call | llm_call | decision | message_in | message_out
  toolName: text('tool_name'),
  input: jsonb('input'),
  output: jsonb('output'),
  reasoning: text('reasoning'),
  durationMs: integer('duration_ms'),
  tokensInput: integer('tokens_input'),
  tokensOutput: integer('tokens_output'),
  /** Input tokens served from the provider's prompt cache. Billed at a fraction
   *  of the normal input rate, so the ratio of this to `tokens_input` is the
   *  cheapest cost lever there is — and it was captured per workflow node and
   *  then thrown away at the ledger boundary, which is why /admin/ops/costs
   *  could not say whether caching was working. */
  cacheReadTokens: integer('cache_read_tokens'),
  /** Output tokens spent thinking before the first visible character. Billed as
   *  output. Tracked separately because a reasoning model that answers in ten
   *  words can still bill three thousand tokens, and that is invisible in a
   *  completion-token total. */
  reasoningTokens: integer('reasoning_tokens'),
  costUsd: doublePrecision('cost_usd'),
  provider: text('provider'),
  model: text('model'),
  status: text('status').default('completed'), // pending | running | completed | failed
  error: text('error'),
  createdAt: timestamp('created_at', { withTimezone: true }).notNull().defaultNow(),
}, (t) => ({
  // The per-run spend panel reads this table by session id every six seconds
  // while a research run is live, and the table grows with every LLM call the
  // whole site makes. Unindexed that is a sequential scan per poll.
  sessionIdx: index('agent_actions_session_idx').on(t.sessionId),
  // Every panel on /admin/ops/costs filters this table by a date window, and
  // the table grows with every LLM call the whole site makes. Without this the
  // costs page is a fistful of sequential scans on each load.
  createdAtIdx: index('agent_actions_created_at_idx').on(t.createdAt),
}));

export type AgentAction = typeof agentActions.$inferSelect;
export type NewAgentAction = typeof agentActions.$inferInsert;

export const agentActivity = pgTable('agent_activity', {
  id: serial('id').primaryKey(),
  actionId: text('action_id').references(() => agentActions.id, { onDelete: 'set null' }),
  taskId: text('task_id').references(() => agentTasks.id, { onDelete: 'set null' }),
  eventType: text('event_type').notNull(), // task_created | step_started | tool_started | tool_completed | research_progress | message_in | message_out | decision | error
  summary: text('summary').notNull(),
  metadata: jsonb('metadata'),
  createdAt: timestamp('created_at', { withTimezone: true }).notNull().defaultNow(),
});

export type AgentActivityRecord = typeof agentActivity.$inferSelect;
export type NewAgentActivity = typeof agentActivity.$inferInsert;

export const agentSettings = pgTable('agent_settings', {
  key: text('key').primaryKey(),
  value: text('value').notNull(),
  updatedAt: timestamp('updated_at', { withTimezone: true }).notNull().defaultNow(),
});

// ==========================================
// JKAI — Autonomous Build System
// ==========================================

/**
 * Studio builds only. Shape of the FACTS/GAPS research brief produced before
 * planning. `src/lib/jkai/research-brief.ts` (Task 10) owns the canonical
 * `ResearchBrief` interface with an identical shape — it imports
 * `researchSessions` FROM this file, so this file cannot import a type back
 * out of it without a circular import. The duplication here is deliberate to
 * keep schema.ts free of app-level ($lib/jkai) imports.
 */
export interface StudioResearchBrief {
  topic: string;
  facts: Array<{ claim: string; sourceUrl: string; detail?: string }>;
  concepts: Array<{ name: string; whyHard: string }>;
  causalMap: Array<{ from: string; to: string; relationship: string }>;
  liveData: Array<{ name: string; url: string; what: string }>;
  misconceptions: string[];
  gaps: string[];
  sessionId: string | null;
}

export const jkaiBuilds = pgTable('jkai_builds', {
  id: text('id').primaryKey().default(sql`gen_random_uuid()::text`),
  title: text('title'),
  prompt: text('prompt').notNull(),
  status: text('status').notNull().default('pending'),
  // Why the build stopped, as distinct from `status`. `completed` is claimed
  // by endings that are not the same thing: the builder delivered, proposed a
  // PR, ran out of budget, or someone stopped it — plus chat registrations that
  // file `completed` before a file exists. Counting them together reported 61%
  // success where 43% was delivered. A separate nullable column rather than new
  // statuses, because ten consumers read `status === 'completed'` to mean
  // "terminal" and a new status would render a capped build as still running.
  // 'delivered' | 'pr_open' | 'budget_cap' | 'stopped_by_user' | 'registered' — see
  // $lib/builds/build-status.ts. Null on rows written before this existed.
  outcome: text('outcome'),
  budgetConfig: jsonb('budget_config').notNull().default(sql`'{}'::jsonb`),
  tokensUsed: integer('tokens_used').notNull().default(0),
  // The split, kept rather than collapsed. recordBuildUsage receives prompt
  // and completion separately and used to add them together on the way in, so
  // every question about cost was answered by derivation: a 2.5M-token build
  // looks alarming until you know that ~40 tool calls per chapter each re-send
  // the same resident context, and that Codex caches that prefix server-side.
  // Without the split there is no way to see which it is.
  promptTokens: integer('prompt_tokens').notNull().default(0),
  completionTokens: integer('completion_tokens').notNull().default(0),
  iterationsCompleted: integer('iterations_completed').notNull().default(0),
  activeMinutesUsed: doublePrecision('active_minutes_used').notNull().default(0),
  serveConfig: jsonb('serve_config'),
  publishedSlug: text('published_slug'),
  /**
   * The `/projects` address this build CREATED IN THE REPO, as opposed to
   * `publishedSlug`, which is wherever its sandbox app was copied to — or, on
   * a git-target build, the PR url.
   *
   * Two columns because a change request has both and they are not the same
   * thing. It opens a PR (recorded in `publishedSlug`) that may also add
   * `src/routes/projects/<slug>/+page.svelte`, and that page is a real route
   * the moment the PR merges. Until this column existed nothing connected the
   * two: `isProjectSlug` filtered the build off the index because its
   * `publishedSlug` was a URL, and `getAllowedProjectKeys` would not permit a
   * visibility toggle on the new address either. A page could ship, deploy and
   * be reachable with no way to give it a card.
   *
   * Null on every app build and on any change request that added no page.
   * Setting it does NOT publish: like an AI build's slug, an address with no
   * `project_visibility` row is PRIVATE (see $lib/projects/visibility), so the
   * card appears for the owner and the toggle is what makes it public.
   */
  projectSlug: text('project_slug'),
  // How the build presents itself on /projects once promoted. All three are
  // null for a build published before this existed, and the card falls back to
  // `title` and `prompt` exactly as it always did — which is the reason to
  // curate: an unedited card leads with the raw prompt that was typed to start
  // the build, and reads like a work order rather than a project.
  cardTitle: text('card_title'),
  cardBlurb: text('card_blurb'),
  /** The small right-hand line on the card — "Interactive · Pay data". */
  cardTag: text('card_tag'),
  createdAt: timestamp('created_at', { withTimezone: true }).notNull().defaultNow(),
  updatedAt: timestamp('updated_at', { withTimezone: true }).notNull().defaultNow(),
  modelProvider: text('model_provider').notNull().default('openrouter'),
  modelId: text('model_id').notNull().default('z-ai/glm-5-turbo'),
  costUsd: numeric('cost_usd', { precision: 12, scale: 6 }).notNull().default('0'),
  priceSnapshot: jsonb('price_snapshot').$type<{ promptPrice: number; completionPrice: number } | null>(),
  failure: jsonb('failure'),
  consecutiveFailures: integer('consecutive_failures').notNull().default(0),
  /**
   * Liveness ping, written every ~15s while an iteration is in flight.
   * Mirrors `workflow_runs.heartbeat_at` and exists for the same reason.
   *
   * `updated_at` is stamped only at iteration boundaries, and the longest phase
   * of a git-target iteration — `npm run gate` — writes nothing at all for its
   * whole duration (10m22s of silence on one observed build). So a build inside
   * the gate and a build whose sidecar was killed ten minutes ago serialised to
   * byte-identical output, and anything reading the row had no field that could
   * separate them.
   */
  heartbeatAt: timestamp('heartbeat_at', { withTimezone: true }),
  enforceDesignSystem: boolean('enforce_design_system').notNull().default(true),
  planStatus: text('plan_status').notNull().default('approved'),
  origin: text('origin', { enum: ['manual', 'chat', 'hermes', 'forge', 'studio'] }).notNull().default('manual'),
  // Git-target mode (Brass & Rails Forge). NULL for every normal build —
  // when null the builder behaves byte-identically to before (same workspace,
  // same publish). When set, the build clones a git repo, branches, runs the
  // gate as its test, and publishes via a GitHub PR instead of the static
  // publish path. The resulting PR/branch URL is recorded in `publishedSlug`.
  gitTargetConfig: jsonb('git_target_config').$type<{
    repoUrl: string;
    baseBranch: string;
    branchPrefix: string;
    gateCommand: string;
    /** Ran once before the PR rather than every iteration — see GitTargetConfig. */
    finalGateCommand?: string;
    openPr: boolean;
    prTitlePrefix?: string;
  } | null>().default(null),
  milestones: jsonb('milestones').$type<Array<{ id: string; title: string; done: boolean; iter?: number }>>().notNull().default(sql`'[]'::jsonb`),
  /**
   * Studio builds only. The FACTS/GAPS brief produced before planning — see
   * src/lib/jkai/research-brief.ts. Injected into the planner and into every
   * iteration; the sourcing gate resolves citations against its fact URLs.
   */
  researchBrief: jsonb('research_brief').$type<StudioResearchBrief | null>().default(null),
  /**
   * Studio builds only. Where the research brief's evidence comes from:
   * 'reuse' = only what the corpus already knows, 'extend' = reuse if it clears
   * the bar else research the gaps seeded with it, 'fresh' = always a new Deep
   * Dive. `src/lib/jkai/research-brief.ts` owns the canonical ResearchMode
   * union; the literals are repeated here deliberately, for the same reason
   * StudioResearchBrief is — schema.ts stays free of app-level ($lib/jkai)
   * imports.
   */
  researchMode: text('research_mode', { enum: ['reuse', 'extend', 'fresh'] })
    .notNull()
    .default('extend'),
  /**
   * Studio builds only. The chapter spine. `leverId`/`outcomeId` are the
   * data-attribute ids studio-gate drives — a chapter with no declared pair
   * cannot be interactivity-checked, and a check that cannot run is a check
   * that silently passes.
   *
   * `src/lib/jkai/prompt.ts` owns the canonical `ChapterPlanEntry` type with
   * an identical shape. This file keeps its own inline copy deliberately, to
   * stay free of app-level ($lib/jkai) imports.
   */
  // `form` and `control` are the editorial half of the spine: how a chapter is
  // told and what the reader touches. Optional in the type because rows
  // written before they existed have neither, and a build mid-flight must keep
  // parsing. jsonb needs no migration for the added keys.
  chapterPlan: jsonb('chapter_plan')
    .$type<
      Array<{
        n: number;
        title: string;
        form?: string;
        control?: string;
        leverId: string;
        outcomeId: string;
      }>
    >()
    .notNull()
    .default(sql`'[]'::jsonb`),
  requireIterationApproval: boolean('require_iteration_approval').notNull().default(false),
  thinkingLevel: text('thinking_level').notNull().default('medium'),
  enabledToolsets: jsonb('enabled_toolsets').$type<string[]>().notNull().default(sql`'["all"]'::jsonb`),
  conversationId: text('conversation_id'),
  attachedWorkflowIds: jsonb('attached_workflow_ids').$type<string[]>().notNull().default(sql`'[]'::jsonb`),
  queuedAction: jsonb('queued_action').$type<{
    kind: 'start' | 'resume' | 'restart' | 'approvePlan' | 'skipPlan' | 'approveIteration' | 'replan' | 'continue' | 'rejectIteration';
    prompt?: string;
    modelOverride?: { provider?: string; modelId?: string };
    notes?: string;
    revisedPrompt?: string;
  } | null>(),
  queuedAt: timestamp('queued_at', { withTimezone: true }),
});

export type JkaiBuild = typeof jkaiBuilds.$inferSelect;
export type NewJkaiBuild = typeof jkaiBuilds.$inferInsert;

// Per-project public/private overlay for the /projects page. Keyed by the URL
// segment after /projects/ (a static card key or an AI build's publishedSlug).
// Absence of a row means PUBLIC — the feature is inert until a project is
// explicitly toggled private.
export const projectVisibility = pgTable('project_visibility', {
  projectKey: text('project_key').primaryKey(),
  isPublic: boolean('is_public').notNull().default(true),
  updatedAt: timestamp('updated_at', { withTimezone: true }).notNull().defaultNow(),
});

export type ProjectVisibility = typeof projectVisibility.$inferSelect;

// Guest login allow-list. Emails here may sign in with Google but are NOT site
// owners — owners come from the AUTH_ALLOWED_EMAILS env var and get admin +
// owner-only surfaces. Managed from /admin/access. See src/lib/server/access.ts.
export const allowedUser = pgTable('allowed_user', {
  email: text('email').primaryKey(), // always stored lower-cased
  note: text('note'), // optional label, e.g. "partner", "colleague"
  addedBy: text('added_by'), // owner email that granted access
  /**
   * Pre-groups access, still honoured: 'member' reads as `jkai.intel:self`,
   * 'household' as `family:circle` ($lib/server/grants). Saving a person at
   * /admin/access resets it to 'guest', after which `groups` and `grants` are
   * the only source. Owners are never in this table.
   */
  role: text('role').notNull().default('guest'),
  /**
   * `access_group` ids this user belongs to, and one-off permissions on top
   * (strings from $lib/access/catalogue). Their union is what the user may do;
   * anything the catalogue does not define is ignored on read. See
   * $lib/server/access/grants.
   */
  groups: jsonb('groups').$type<string[]>().notNull().default([]),
  grants: jsonb('grants').$type<string[]>().notNull().default([]),
  /**
   * Other addresses that are this person, lower-cased: the Apple relay
   * address someone registered from the app with, once the owner linked their
   * Google address (which became `email`). A sign-in from the app under an
   * alias resolves to `email` ($lib/server/registration). Never a way onto
   * the website: web sign-in checks `email` alone.
   */
  aliases: jsonb('aliases').$type<string[]>().notNull().default([]),
  createdAt: timestamp('created_at', { withTimezone: true }).notNull().defaultNow(),
});

/**
 * What members spent, one row per metered act (a research run started or
 * resumed, a chat turn): the ledger the caps count. Separate from the rows the
 * act produced on purpose — deleting a run must not hand its slot back.
 */
export const accessUsage = pgTable(
  'access_usage',
  {
    id: text('id').primaryKey().default(sql`gen_random_uuid()::text`),
    principalId: text('principal_id').notNull(),
    /** 'research' | 'chat'. */
    kind: text('kind').notNull(),
    at: timestamp('at', { withTimezone: true }).notNull().defaultNow(),
  },
  (t) => ({ byPrincipal: index('access_usage_principal_kind_at_idx').on(t.principalId, t.kind, t.at) }),
);

/**
 * Named bundles of permissions, edited at /admin/access. `grants` holds
 * catalogue strings ($lib/access/catalogue); built-ins are seeded on first read
 * and can be edited but not deleted.
 */
export const accessGroup = pgTable('access_group', {
  id: text('id').primaryKey(),
  label: text('label').notNull(),
  description: text('description'),
  grants: jsonb('grants').$type<string[]>().notNull().default([]),
  builtIn: boolean('built_in').notNull().default(false),
  createdAt: timestamp('created_at', { withTimezone: true }).notNull().defaultNow(),
  updatedAt: timestamp('updated_at', { withTimezone: true }).notNull().defaultNow(),
});

export type AllowedUser = typeof allowedUser.$inferSelect;

/**
 * One-time invite links (`/welcome/<code>`), minted at /admin/access.
 *
 * Only the SHA-256 of the code is stored, like every other capability table
 * here: a row is enough to revoke a link and never enough to use one. A code
 * is spent by the Auth.js sign-in that accepts it (`used_at`), and a used,
 * revoked or expired row admits nobody. `email` null = whoever holds the link;
 * set = only that Google account. `groups` are `access_group` ids the person
 * lands in, applied through the same write path the add form uses.
 */
export const accessInvite = pgTable(
  'access_invite',
  {
    id: uuid('id').primaryKey().defaultRandom(),
    codeHash: text('code_hash').notNull(),
    email: text('email'),
    name: text('name'),
    note: text('note'),
    groups: jsonb('groups').$type<string[]>().notNull().default([]),
    createdBy: text('created_by'),
    createdAt: timestamp('created_at', { withTimezone: true }).notNull().defaultNow(),
    expiresAt: timestamp('expires_at', { withTimezone: true })
      .notNull()
      .default(sql`now() + interval '14 days'`),
    usedAt: timestamp('used_at', { withTimezone: true }),
    usedByEmail: text('used_by_email'),
    revokedAt: timestamp('revoked_at', { withTimezone: true }),
  },
  (t) => [uniqueIndex('access_invite_code_hash_idx').on(t.codeHash)],
);

/**
 * Requests from the public form on /welcome. The owner approves (the person
 * joins the allow-list with the chosen groups) or declines at /admin/access.
 * `ip_hash` is the salted hash the public rate limiter already keys on, kept
 * so a flood can be told apart from a family; never a raw address.
 */
export const accessRequest = pgTable(
  'access_request',
  {
    id: uuid('id').primaryKey().defaultRandom(),
    email: text('email').notNull(),
    name: text('name').notNull(),
    message: text('message'),
    /** `{ app: true }` from the form's checkbox; `via: 'google' | 'apple'` for a sign-in from the app. */
    wants: jsonb('wants').$type<Record<string, boolean | string>>().notNull().default({}),
    /** 'pending' | 'approved' | 'declined'. */
    status: text('status').notNull().default('pending'),
    createdAt: timestamp('created_at', { withTimezone: true }).notNull().defaultNow(),
    decidedAt: timestamp('decided_at', { withTimezone: true }),
    decidedBy: text('decided_by'),
    ipHash: text('ip_hash'),
  },
  (t) => [index('access_request_status_created_idx').on(t.status, t.createdAt)],
);

// Secure per-project share links. A row grants access to ONE project page even
// when it is private, via an unguessable token. We store only the sha256 of the
// token (the raw token is shown once at creation); a row is live while revokedAt
// is null and expiresAt is null-or-future. One project can have many links.
export const projectShares = pgTable(
  'project_share',
  {
    id: text('id').primaryKey().default(sql`gen_random_uuid()::text`),
    projectKey: text('project_key').notNull(),
    tokenHash: text('token_hash').notNull(),
    label: text('label'),
    createdBy: text('created_by').notNull(),
    createdAt: timestamp('created_at', { withTimezone: true }).notNull().defaultNow(),
    expiresAt: timestamp('expires_at', { withTimezone: true }),
    revokedAt: timestamp('revoked_at', { withTimezone: true }),
    lastUsedAt: timestamp('last_used_at', { withTimezone: true }),
    useCount: integer('use_count').notNull().default(0),
    // The link's password verifier ($lib/projects/share-password), null when
    // the link asks for none. Never sent to a browser: listShares says only
    // hasPassword. The app checks the answer; Main only mints.
    passwordHash: text('password_hash'),
    // The audience pack the link opens ($lib/projects/share-pack), null for the
    // app's default. Carried as the project claim's `pack`; the Spine's 'dfe'
    // or 'school'.
    pack: text('pack'),
    /**
     * The raw token, sealed to the owner's share-ledger key ($lib/shares/seal)
     * so /admin/access/shares can show the link's full URL. Null for links
     * minted before 2026-12-11 and wherever no seal key is configured. A dump
     * alone opens nothing: the private key is never in the database.
     */
    tokenSealed: text('token_sealed'),
  },
  (t) => ({
    byTokenHash: uniqueIndex('project_share_token_hash_idx').on(t.tokenHash),
    byProject: index('project_share_project_idx').on(t.projectKey),
  }),
);

export type ProjectShare = typeof projectShares.$inferSelect;

// Who opened a share link (24 Oct 2026), so the owner can tell a link that
// reached one person from one that was forwarded. One row per browser per
// network per link, written where the link is validated ($lib/projects/
// share-visits). Nothing raw is kept: `visitor_hash` is an HMAC of the
// gateway's random visitor cookie (or, from a gateway that sends none, of the
// network and browser together), `network_hash` an HMAC of the address's /24
// or /48 — '' when no address came, so the unique index needs no NULL rule —
// and `agent` a short label like "Safari · iPhone", never the User-Agent.
// Capped at 500 rows a link: past that, only known visitors are updated.
export const projectShareVisits = pgTable(
  'project_share_visit',
  {
    id: text('id').primaryKey().default(sql`gen_random_uuid()::text`),
    shareId: text('share_id')
      .notNull()
      .references(() => projectShares.id, { onDelete: 'cascade' }),
    visitorHash: text('visitor_hash').notNull(),
    networkHash: text('network_hash').notNull().default(''),
    agent: text('agent'),
    country: text('country'),
    firstSeen: timestamp('first_seen', { withTimezone: true }).notNull().defaultNow(),
    lastSeen: timestamp('last_seen', { withTimezone: true }).notNull().defaultNow(),
    opens: integer('opens').notNull().default(0),
    requests: integer('requests').notNull().default(0),
  },
  (t) => [
    uniqueIndex('project_share_visit_who_idx').on(t.shareId, t.visitorHash, t.networkHash),
    index('project_share_visit_share_idx').on(t.shareId),
  ],
);

// Every open of every kind of share link (11 Dec 2026), for the owner's ledger
// at /admin/access/shares: when, by whom (hashed, as project_share_visit), on
// what device, from where it was followed, and which page it landed on.
// `kind` names the share table and `share_ref` its row ('project' →
// project_share.id, 'file' → file_share_token.id, 'activity' →
// activity_share_token.id, 'research' → research_session.id, 'route' →
// route_session.id, 'conversation' → jkai_conversations.id). No foreign key:
// the rows outlive a link's revocation, and the share tables live in several
// applications. Written by whichever application validates the link
// ($lib/shares/opens), capped per link. Nothing raw: `referrer` is a host,
// `path` drops the query, and the token never appears in either.
export const shareOpens = pgTable(
  'share_open',
  {
    id: text('id').primaryKey().default(sql`gen_random_uuid()::text`),
    kind: text('kind').notNull(),
    shareRef: text('share_ref').notNull(),
    openedAt: timestamp('opened_at', { withTimezone: true }).notNull().defaultNow(),
    visitorHash: text('visitor_hash'),
    networkHash: text('network_hash').notNull().default(''),
    agent: text('agent'),
    country: text('country'),
    /** The host the visitor followed the link from ("mail.google.com"); null when the browser sent none. */
    referrer: text('referrer'),
    /** The page the link opened, query removed, token replaced by '…'. */
    path: text('path'),
  },
  (t) => [index('share_open_ref_idx').on(t.kind, t.shareRef, t.openedAt), index('share_open_at_idx').on(t.openedAt)],
);

export type ShareOpen = typeof shareOpens.$inferSelect;

// ==========================================
// sr. decks — presentation capability
// Spec: docs/superpowers/specs/2026-07-11-decks-presentation-capability.md
// ==========================================

// A deck is a shareable presentation. Private by default: reachable only by
// the owner or via a deck_share token, until isPublic is toggled.
export const decks = pgTable(
  'decks',
  {
    id: text('id').primaryKey().default(sql`gen_random_uuid()::text`),
    slug: text('slug').notNull(),
    title: text('title').notNull(),
    description: text('description'),
    theme: text('theme').notNull().default('editorial'),
    isPublic: boolean('is_public').notNull().default(false),
    // Social-card poster (site-relative URL) — refreshed by the PDF export,
    // which screenshots the first slide. Null until the deck is first exported.
    ogImage: text('og_image'),
    createdAt: timestamp('created_at', { withTimezone: true }).notNull().defaultNow(),
    updatedAt: timestamp('updated_at', { withTimezone: true }).notNull().defaultNow(),
  },
  (t) => ({ bySlug: uniqueIndex('decks_slug_idx').on(t.slug) }),
);

export type Deck = typeof decks.$inferSelect;
export type NewDeck = typeof decks.$inferInsert;

// A deck is a TREE of slides: parentSlideId=null is the main plane; a slide
// with children can be "zoomed into" in the player. `blocks` is the ordered
// jsonb array of typed blocks validated by $lib/presentation/registry.
// `version` is the optimistic-concurrency counter (workflow_nodes pattern):
// clients PATCH with expectedVersion and get 409 on a stale edit.
// parentSlideId has no self-FK (Drizzle self-reference typing quirk); rows are
// removed via the deckId cascade and tree integrity is enforced app-side.
export const deckSlides = pgTable(
  'deck_slides',
  {
    id: text('id').primaryKey().default(sql`gen_random_uuid()::text`),
    deckId: text('deck_id').notNull().references(() => decks.id, { onDelete: 'cascade' }),
    parentSlideId: text('parent_slide_id'),
    position: integer('position').notNull().default(0),
    title: text('title'),
    layout: text('layout').notNull().default('default'),
    blocks: jsonb('blocks').notNull().default(sql`'[]'::jsonb`),
    notes: text('notes'),
    // Names the journey INTO this slide's children ("down for <label>").
    journeyLabel: text('journey_label'),
    // Manual-arrange frames: { "<blockIdx>": {x,y,w} } in % of the stage.
    // Null = the layout archetype positions blocks.
    geometry: jsonb('geometry'),
    version: integer('version').notNull().default(0),
    createdAt: timestamp('created_at', { withTimezone: true }).notNull().defaultNow(),
    updatedAt: timestamp('updated_at', { withTimezone: true }).notNull().defaultNow(),
  },
  (t) => ({ byDeck: index('deck_slides_deck_idx').on(t.deckId, t.parentSlideId, t.position) }),
);

export type DeckSlide = typeof deckSlides.$inferSelect;
export type NewDeckSlide = typeof deckSlides.$inferInsert;

// Secure per-deck share links — exact mirror of project_share: store only the
// sha256 of the raw token; a row is live while revokedAt is null and expiresAt
// is null-or-future.
export const deckShares = pgTable(
  'deck_share',
  {
    id: text('id').primaryKey().default(sql`gen_random_uuid()::text`),
    deckId: text('deck_id').notNull().references(() => decks.id, { onDelete: 'cascade' }),
    tokenHash: text('token_hash').notNull(),
    label: text('label'),
    createdBy: text('created_by').notNull(),
    createdAt: timestamp('created_at', { withTimezone: true }).notNull().defaultNow(),
    expiresAt: timestamp('expires_at', { withTimezone: true }),
    revokedAt: timestamp('revoked_at', { withTimezone: true }),
    lastUsedAt: timestamp('last_used_at', { withTimezone: true }),
    useCount: integer('use_count').notNull().default(0),
    // Slide-reach telemetry: { "<slideId>": hitCount } — bumped by the
    // player's anonymous beacon (POST /api/decks/[id]/track), share sessions only.
    slidesReached: jsonb('slides_reached'),
  },
  (t) => ({
    byTokenHash: uniqueIndex('deck_share_token_hash_idx').on(t.tokenHash),
    byDeck: index('deck_share_deck_idx').on(t.deckId),
  }),
);

export type DeckShare = typeof deckShares.$inferSelect;

/**
 * Per-event log written by every JKAI-built app. The app POSTs to
 * /api/jkai/builds/<id>/events (same-origin from the proxy iframe; uses the
 * user's session cookie). One row per emission — gives every app a
 * database backing without each canvas needing a data-store wired up.
 */
export const jkaiBuildEvents = pgTable('jkai_build_events', {
  id: text('id').primaryKey().default(sql`gen_random_uuid()::text`),
  buildId: text('build_id').notNull().references(() => jkaiBuilds.id, { onDelete: 'cascade' }),
  type: text('type').notNull(),
  payload: jsonb('payload').notNull().default(sql`'{}'::jsonb`),
  // Server-side timestamp — always set, no matter what the client sent.
  // Client-reported `ts` (Date.now() etc.) survives inside `payload`.
  createdAt: timestamp('created_at', { withTimezone: true }).notNull().defaultNow(),
});

export type JkaiBuildEvent = typeof jkaiBuildEvents.$inferSelect;
export type NewJkaiBuildEvent = typeof jkaiBuildEvents.$inferInsert;

export const buildWorkflowSubscriptions = pgTable(
  'build_workflow_subscriptions',
  {
    buildId: text('build_id').notNull().references(() => jkaiBuilds.id, { onDelete: 'cascade' }),
    workflowId: text('workflow_id').notNull(),
    createdAt: timestamp('created_at', { withTimezone: true }).notNull().defaultNow(),
  },
  (t) => ({
    pk: primaryKey({ columns: [t.buildId, t.workflowId] }),
  }),
);

export type BuildWorkflowSubscription = typeof buildWorkflowSubscriptions.$inferSelect;

export const pendingWorkflowDeliveries = pgTable('pending_workflow_deliveries', {
  id: text('id').primaryKey().default(sql`gen_random_uuid()::text`),
  buildId: text('build_id').notNull().references(() => jkaiBuilds.id, { onDelete: 'cascade' }),
  workflowId: text('workflow_id').notNull(),
  runId: text('run_id').notNull(),
  output: jsonb('output'),
  source: text('source').notNull().default('subscription'),
  createdAt: timestamp('created_at', { withTimezone: true }).notNull().defaultNow(),
  consumedAt: timestamp('consumed_at', { withTimezone: true }),
});

export type PendingWorkflowDelivery = typeof pendingWorkflowDeliveries.$inferSelect;

export const jkaiIterations = pgTable('jkai_iterations', {
  id: text('id').primaryKey().default(sql`gen_random_uuid()::text`),
  buildId: text('build_id').notNull().references(() => jkaiBuilds.id, { onDelete: 'cascade' }),
  number: integer('number').notNull(),
  status: text('status').notNull().default('running'),
  goals: text('goals'),
  plan: text('plan'),
  actions: jsonb('actions').notNull().default(sql`'[]'::jsonb`),
  messages: jsonb('messages').notNull().default(sql`'[]'::jsonb`),
  evaluation: text('evaluation'),
  nextSteps: text('next_steps'),
  tokensUsed: integer('tokens_used').notNull().default(0),
  /** Output only. The per-iteration cap counts these, and they are the part
   *  of an iteration that is genuinely new work rather than re-sent context. */
  outputTokens: integer('output_tokens').notNull().default(0),
  durationMs: integer('duration_ms'),
  createdAt: timestamp('created_at', { withTimezone: true }).notNull().defaultNow(),
  failure: jsonb('failure'),
  retryOfIterationId: text('retry_of_iteration_id'),
}, (t) => [
  // Real iteration counts are read per build on /jkai/develop, which is now the
  // primary development surface rather than a page nobody opened routinely, and
  // the release smoke fetches it on every deploy. `iterations_completed` on the
  // build cannot answer instead: it is a read-modify-write over a row read at
  // the top of an iteration, so concurrent iterations discarded each other's
  // increments and it disagrees with the row count on 33 of the first 83 builds.
  // Each row here carries `actions` and `messages` jsonb, so an unindexed
  // count(*) GROUP BY is a full heap scan of the largest table in the build
  // subsystem — the same shape that cost jkai_logs 1,034 buffers per poll.
  index('jkai_iterations_build_idx').on(t.buildId),
]);

export type JkaiIteration = typeof jkaiIterations.$inferSelect;
export type NewJkaiIteration = typeof jkaiIterations.$inferInsert;

export const jkaiLogs = pgTable('jkai_logs', {
  id: serial('id').primaryKey(),
  buildId: text('build_id').notNull().references(() => jkaiBuilds.id, { onDelete: 'cascade' }),
  iterationId: text('iteration_id').references(() => jkaiIterations.id, { onDelete: 'set null' }),
  type: text('type').notNull(),
  content: text('content').notNull(),
  createdAt: timestamp('created_at', { withTimezone: true }).notNull().defaultNow(),
}, (t) => [
  // The build log view reads one build's lines oldest-first and polls while the
  // build runs. Without this it re-scanned all 21.5k rows (1,034 buffers) per
  // poll to find the few hundred that belong to the open build.
  index('jkai_logs_build_idx').on(t.buildId, t.createdAt),
]);

export type JkaiLog = typeof jkaiLogs.$inferSelect;

// Mid-flight user interjections — Phase 5. The agent's iteration loop drains
// any unconsumed rows for a build at the start of each LLM turn and prepends
// them as a `<user-injected>` block in the system prompt, then marks them
// consumed. Lets the user say "stop, do this instead" without restarting.
export const jkaiBuildPendingMessages = pgTable('jkai_build_pending_messages', {
  id: serial('id').primaryKey(),
  buildId: text('build_id').notNull().references(() => jkaiBuilds.id, { onDelete: 'cascade' }),
  role: text('role').notNull().default('user'), // 'user' | 'system' | 'shell-result'
  content: text('content').notNull(),
  createdAt: timestamp('created_at', { withTimezone: true }).notNull().defaultNow(),
  consumedAt: timestamp('consumed_at', { withTimezone: true }),
  dispatchedAt: timestamp('dispatched_at', { withTimezone: true }),
  acknowledgedAt: timestamp('acknowledged_at', { withTimezone: true }),
  cancelledAt: timestamp('cancelled_at', { withTimezone: true }),
});

/** Versioned delivery contract; kept separate from the worker's execution status. */
export const jkaiBuildDeliveries = pgTable('jkai_build_deliveries', {
  buildId: text('build_id').primaryKey().references(() => jkaiBuilds.id, { onDelete: 'cascade' }),
  revision: integer('revision').notNull().default(1),
  state: jsonb('state').notNull().$type<import('$lib/constants/development').DeliveryState>(),
  updatedAt: timestamp('updated_at', { withTimezone: true }).notNull().defaultNow(),
});

export const jkaiBuildDeliveryEvents = pgTable('jkai_build_delivery_events', {
  id: serial('id').primaryKey(),
  buildId: text('build_id').notNull().references(() => jkaiBuilds.id, { onDelete: 'cascade' }),
  kind: text('kind').notNull(),
  detail: jsonb('detail').notNull().default(sql`'{}'::jsonb`),
  createdAt: timestamp('created_at', { withTimezone: true }).notNull().defaultNow(),
});

export const jkaiBuildLessons = pgTable('jkai_build_lessons', {
  id: serial('id').primaryKey(),
  buildId: text('build_id').notNull().references(() => jkaiBuilds.id, { onDelete: 'cascade' }),
  area: text('area').notNull(),
  lesson: text('lesson').notNull(),
  evidence: text('evidence').notNull(),
  revision: text('revision').notNull(),
  expiresAt: timestamp('expires_at', { withTimezone: true }).notNull(),
  createdAt: timestamp('created_at', { withTimezone: true }).notNull().defaultNow(),
});

export type JkaiBuildPendingMessage = typeof jkaiBuildPendingMessages.$inferSelect;

// Pinned notes — Phase 6. Re-injected at the top of every iteration's system
// prompt. Used for "always remember this" feedback that the user wants the
// agent to apply for the rest of the build (e.g. "use black not navy",
// "the API key is in env.X"). Soft delete via removedAt so audit + history
// of notes survive cleanup.
export const jkaiBuildNotes = pgTable('jkai_build_notes', {
  id: serial('id').primaryKey(),
  buildId: text('build_id').notNull().references(() => jkaiBuilds.id, { onDelete: 'cascade' }),
  content: text('content').notNull(),
  createdAt: timestamp('created_at', { withTimezone: true }).notNull().defaultNow(),
  removedAt: timestamp('removed_at', { withTimezone: true }),
});

export type JkaiBuildNote = typeof jkaiBuildNotes.$inferSelect;

// ==========================================
// Workflows — Visual Automation Engine
// ==========================================

/**
 * Per-workflow run-outcome notification preferences (D1). Stored on the
 * additive nullable `workflows.notifications` jsonb column. `null`/absent means
 * silent — existing workflows are unaffected and never ping. The engine reads
 * this at terminal-status time (see `src/lib/workflows/run-notifications.ts`).
 *
 *  - onFailure   — WhatsApp the owner when a run ends failed / completed_with_errors.
 *  - onCompletion — WhatsApp the owner a short digest when a run completes cleanly.
 *  - channel     — delivery channel; only 'whatsapp' is wired today.
 *  - digestField — dot-path into the merged terminal-node outputs whose value is
 *                  appended to the completion message (truncated); optional.
 */
export type WorkflowNotifications = {
  onFailure?: boolean;
  onCompletion?: boolean;
  channel?: 'whatsapp';
  digestField?: string;
  // D2 — when true (and channel is whatsapp), an approval node that pauses the
  // run pings the owner on WhatsApp with a one-time code they can reply
  // APPROVE/DENY to, resuming the run remotely.
  approvals?: boolean;
};

export const workflows = pgTable('workflows', {
  id: text('id').primaryKey().default(sql`gen_random_uuid()::text`),
  name: text('name').notNull(),
  description: text('description'),
  trigger: jsonb('trigger').default(sql`'{"type":"manual"}'::jsonb`),
  // D1 — additive nullable opt-in run-outcome notifications. Nullable so the
  // drizzle-kit push is non-destructive; default silent when null/absent.
  notifications: jsonb('notifications').$type<WorkflowNotifications>(),
  /**
   * Whose workflow: 'owner' (every workflow before members), or a member's
   * `u_…` principal (`workflows:self`, SR-Workflows docs/member-workflows.md).
   * SR-Workflows scopes every read and write by it and runs a member's
   * workflow on a closed list of safe nodes only.
   */
  principalId: text('principal_id').notNull().default('owner'),
  createdAt: timestamp('created_at', { withTimezone: true }).notNull().defaultNow(),
  updatedAt: timestamp('updated_at', { withTimezone: true }).notNull().defaultNow(),
}, (t) => [
  index('workflows_principal_idx').on(t.principalId),
]);

export type Workflow = typeof workflows.$inferSelect;
export type NewWorkflow = typeof workflows.$inferInsert;

export const workflowNodes = pgTable('workflow_nodes', {
  id: text('id').primaryKey().default(sql`gen_random_uuid()::text`),
  workflowId: text('workflow_id').notNull().references(() => workflows.id, { onDelete: 'cascade' }),
  type: text('type').notNull(),
  position: jsonb('position').notNull().default(sql`'{"x":0,"y":0}'::jsonb`),
  config: jsonb('config').notNull().default(sql`'{}'::jsonb`),
  label: text('label').notNull(),
  // Optimistic-concurrency counter, bumped on every PATCH. A client sends the
  // version it loaded as `expectedVersion`; a mismatch (e.g. the AI orchestrator
  // edited the node meanwhile) returns 409 so the human edit isn't silently lost.
  version: integer('version').notNull().default(0),
}, (t) => [
  // Canvas loads, list aggregates and cascade cleanup are all scoped by the
  // parent workflow. PostgreSQL does not add an index for a foreign key.
  index('workflow_nodes_workflow_idx').on(t.workflowId),
]);

export type WorkflowNode = typeof workflowNodes.$inferSelect;
export type NewWorkflowNode = typeof workflowNodes.$inferInsert;

export const workflowEdges = pgTable('workflow_edges', {
  id: text('id').primaryKey().default(sql`gen_random_uuid()::text`),
  workflowId: text('workflow_id').notNull().references(() => workflows.id, { onDelete: 'cascade' }),
  sourceNodeId: text('source_node_id').notNull().references(() => workflowNodes.id, { onDelete: 'cascade' }),
  targetNodeId: text('target_node_id').notNull().references(() => workflowNodes.id, { onDelete: 'cascade' }),
  sourceHandle: text('source_handle'),
  targetHandle: text('target_handle'),
}, (t) => [
  index('workflow_edges_workflow_idx').on(t.workflowId),
  // These also prevent full edge-table scans when a node cascade checks both
  // foreign-key directions.
  index('workflow_edges_source_idx').on(t.sourceNodeId),
  index('workflow_edges_target_idx').on(t.targetNodeId),
]);

export type WorkflowEdge = typeof workflowEdges.$inferSelect;
export type NewWorkflowEdge = typeof workflowEdges.$inferInsert;

/**
 * An immutable snapshot of a workflow's runnable definition. Every run pins one
 * (`workflow_runs.version_id`) so a resume, a crash recovery or a sub-workflow
 * child executes the graph it started with, not whatever the canvas holds now.
 * One row per distinct content hash: a schedule firing 288 times a day on an
 * unchanged graph reuses the same row.
 */
export const workflowVersions = pgTable('workflow_versions', {
  id: text('id').primaryKey().default(sql`gen_random_uuid()::text`),
  workflowId: text('workflow_id').notNull().references(() => workflows.id, { onDelete: 'cascade' }),
  hash: text('hash').notNull(),
  definition: jsonb('definition').notNull(),
  createdAt: timestamp('created_at', { withTimezone: true }).notNull().defaultNow(),
}, (t) => [
  uniqueIndex('workflow_versions_workflow_hash_idx').on(t.workflowId, t.hash),
]);

export const workflowRuns = pgTable('workflow_runs', {
  id: text('id').primaryKey().default(sql`gen_random_uuid()::text`),
  workflowId: text('workflow_id').notNull().references(() => workflows.id, { onDelete: 'cascade' }),
  status: text('status').notNull().default('pending'),
  trigger: text('trigger').notNull().default('manual'),
  startedAt: timestamp('started_at', { withTimezone: true }),
  completedAt: timestamp('completed_at', { withTimezone: true }),
  error: text('error'),
  healingHistory: jsonb('healing_history').default(sql`'[]'::jsonb`),
  pausedAtNodeId: text('paused_at_node_id'),
  /** Liveness ping written by the engine every ~10s while the run is active.
   *  The boot + periodic reaper marks runs whose heartbeat is &gt;5min stale as
   *  failed/abandoned so a crash or deploy mid-run doesn't leave orphaned
   *  `running` rows that block subsequent dispatch. */
  heartbeatAt: timestamp('heartbeat_at', { withTimezone: true }),
  /**
   * #19 DURABLE RUN-WORKER (ADDITIVE, FEATURE-FLAGGED) — claim/lease columns
   * for the optional out-of-process run-worker. ALL NULLABLE so existing rows
   * and the in-process (flag-OFF) path are completely unaffected; they are only
   * read/written when `JKAI_RUN_WORKER === '1'`. Not yet applied to the DB —
   * `npx drizzle-kit push` is a separate manual step.
   *
   *  - claimedBy: worker id (hostname:pid:uuid) that currently owns the run.
   *  - claimedAt: when the lease was last (re)acquired.
   *  - leaseExpiresAt: when the lease lapses; another worker may reclaim a
   *    pending/running row past this without waiting for the heartbeat reaper.
   */
  claimedBy: text('claimed_by'),
  claimedAt: timestamp('claimed_at', { withTimezone: true }),
  leaseExpiresAt: timestamp('lease_expires_at', { withTimezone: true }),
  /**
   * #19 RUN-WORKER — the run's initial input payload, persisted so an enqueued
   * run can be replayed by the out-of-process worker with the same input the
   * in-process path would have passed to engine.execute (gmail/webhook event
   * payloads, manual-run `input`). NULLABLE/additive; only set on the enqueue
   * paths and only read by the worker. Scheduled runs leave it null ({}).
   */
  inputData: jsonb('input_data'),
  /** The pinned definition this run executes (workflow_versions). */
  versionId: text('version_id').references(() => workflowVersions.id, { onDelete: 'set null' }),
  /** Set on a sub-workflow child run: the run whose node started it. */
  parentRunId: text('parent_run_id'),
  /** How many times crash/deploy recovery has resumed this run (capped at 1). */
  resumeCount: integer('resume_count').notNull().default(0),
  /**
   * 'test' = a run that proves a workflow without touching the world: pinned
   * outputs replace their nodes, side-effecting nodes are stubbed, and nothing
   * is announced (no workflow.completed, no notification, no fix proposal).
   * Everything else — schedules, events, webhooks, the Run button — is 'live'.
   */
  mode: text('mode').notNull().default('live'),
}, (t) => [
  // 44k rows and, until now, nothing but the primary key. Twenty-two call sites
  // filter by workflow_id and twenty-three order by started_at, so every one of
  // them was a sequential scan of the whole table.
  index('workflow_runs_workflow_idx').on(t.workflowId, t.startedAt),
  // The hub layout load runs `count(*) FILTER (WHERE status = ...)` on EVERY
  // /jkai navigation. Measured before this index: 25ms, 1,095 buffers, growing
  // with every run the engine has ever made.
  index('workflow_runs_status_idx').on(t.status, t.startedAt),
]);

export type WorkflowRun = typeof workflowRuns.$inferSelect;
export type NewWorkflowRun = typeof workflowRuns.$inferInsert;

export const nodeExecutions = pgTable('node_executions', {
  id: text('id').primaryKey().default(sql`gen_random_uuid()::text`),
  runId: text('run_id').notNull().references(() => workflowRuns.id, { onDelete: 'cascade' }),
  // No foreign key: deleting a node from the canvas must not erase the history
  // of every run it took part in. The run's pinned version still names it.
  nodeId: text('node_id').notNull(),
  status: text('status').notNull().default('pending'),
  inputData: jsonb('input_data'),
  outputData: jsonb('output_data'),
  startedAt: timestamp('started_at', { withTimezone: true }),
  completedAt: timestamp('completed_at', { withTimezone: true }),
  error: text('error'),
  logs: jsonb('logs').default(sql`'[]'::jsonb`),
  /**
   * The output handle a branching node selected (conditional `true`, approval
   * `rejected`, an on-error `error` route…). Null for a node that did not
   * branch. engine-resume replays these for every node it seeds, because a
   * seeded node never executes again and so could not otherwise re-apply its
   * routing — a resumed approval used to run BOTH of its branches.
   */
  selectedHandle: text('selected_handle'),
  // LLM cost / token telemetry — populated by the gateway wrapper when a
  // node makes one or more LLM calls. Sum across calls within a single
  // node execution; per-call breakdown is not retained. Nullable: non-LLM
  // nodes and unknown-priced models leave these fields null so charts can
  // distinguish "no data" from "zero".
  tokensInput: integer('tokens_input'),
  tokensOutput: integer('tokens_output'),
  cacheReadTokens: integer('cache_read_tokens'),
  reasoningTokens: integer('reasoning_tokens'),
  costUsd: numeric('cost_usd', { precision: 12, scale: 6 }),
  provider: text('provider'),
  model: text('model'),
  priceSnapshot: jsonb('price_snapshot'),
}, (t) => [
  // The big one. 356k rows / 2.5GB with only a primary key, read by run-worker,
  // engine-resume, the canvas run views, the doctor and the monitors — every one
  // of them by run_id. Measured before this index: a parallel sequential scan of
  // 26,287 buffers (~205MB of I/O) and 89ms to return two rows.
  index('node_executions_run_idx').on(t.runId),
  // "How did this node do recently" — the canvas node inspector and the
  // recent-executions/latest-execution endpoints.
  index('node_executions_node_idx').on(t.nodeId, t.startedAt),
]);

export type NodeExecution = typeof nodeExecutions.$inferSelect;
export type NewNodeExecution = typeof nodeExecutions.$inferInsert;

export const workflowAuditLog = pgTable(
  'workflow_audit_log',
  {
    id: text('id').primaryKey().default(sql`gen_random_uuid()::text`),
    workflowId: text('workflow_id')
      .notNull()
      .references(() => workflows.id, { onDelete: 'cascade' }),
    entity: text('entity').notNull(), // 'workflow' | 'node' | 'edge' | 'trigger' | 'schedule'
    entityId: text('entity_id'),
    action: text('action').notNull(), // 'create' | 'delete' | 'rename' | 'config' | 'update'
    details: jsonb('details').notNull().default(sql`'{}'::jsonb`),
    at: timestamp('at', { withTimezone: true }).notNull().defaultNow(),
  },
  (t) => ({
    byWorkflowAt: index('workflow_audit_log_workflow_at_idx').on(t.workflowId, t.at.desc()),
  }),
);

export type WorkflowAuditLog = typeof workflowAuditLog.$inferSelect;
export type NewWorkflowAuditLog = typeof workflowAuditLog.$inferInsert;

export const workflowSchedules = pgTable('workflow_schedules', {
  id: text('id').primaryKey().default(sql`gen_random_uuid()::text`),
  workflowId: text('workflow_id').notNull().references(() => workflows.id, { onDelete: 'cascade' }),
  type: text('type').notNull(),
  config: jsonb('config').notNull().default(sql`'{}'::jsonb`),
  enabled: boolean('enabled').notNull().default(true),
  lastRunAt: timestamp('last_run_at', { withTimezone: true }),
  nextRunAt: timestamp('next_run_at', { withTimezone: true }),
});

export type WorkflowSchedule = typeof workflowSchedules.$inferSelect;
export type NewWorkflowSchedule = typeof workflowSchedules.$inferInsert;

export const integrations = pgTable('integrations', {
  id: text('id').primaryKey().default(sql`gen_random_uuid()::text`),
  name: text('name').notNull(),
  description: text('description'),
  baseUrl: text('base_url'),
  authType: text('auth_type').notNull().default('none'),
  authConfig: jsonb('auth_config').default(sql`'{}'::jsonb`),
  operations: jsonb('operations').notNull().default(sql`'[]'::jsonb`),
  createdAt: timestamp('created_at', { withTimezone: true }).notNull().defaultNow(),
});

export type Integration = typeof integrations.$inferSelect;
export type NewIntegration = typeof integrations.$inferInsert;

// ==========================================
// Conversations (JKAI Chat Hub)
// ==========================================

export const conversations = pgTable('jkai_conversations', {
  id: text('id').primaryKey().default(sql`gen_random_uuid()::text`),
  title: text('title'),
  source: text('source').notNull().default('web'), // 'web' | 'whatsapp-continuation'
  whatsappPhoneNumber: text('whatsapp_phone_number'),
  /**
   * Whose thread: 'owner' (every thread before access groups) or a member's
   * `u_…`. Messages, traces and evidence follow their thread. Every background
   * reader filters to 'owner' (a member's words never feed the owner's memory,
   * intel, briefing or WhatsApp); routes resolve it through
   * $lib/jkai/chat-access.server.
   */
  principalId: text('principal_id').notNull().default('owner'),
  createdAt: timestamp('created_at', { withTimezone: true }).notNull().defaultNow(),
  updatedAt: timestamp('updated_at', { withTimezone: true }).notNull().defaultNow(),
  lastMemoryReview: timestamp('last_memory_review', { withTimezone: true }),
  modelProvider: text('model_provider').notNull().default('openrouter'),
  modelId: text('model_id').notNull().default('z-ai/glm-5.2'),
  promptTokens: bigint('prompt_tokens', { mode: 'number' }).notNull().default(0),
  completionTokens: bigint('completion_tokens', { mode: 'number' }).notNull().default(0),
  costUsd: numeric('cost_usd', { precision: 12, scale: 6 }).notNull().default('0'),
  priceSnapshot: jsonb('price_snapshot').$type<{ promptPrice: number; completionPrice: number } | null>(),
  pinned: boolean('pinned').notNull().default(false),
  // Read-only sharing. shareVisibility: 'private' (owner only) | 'users' (any
  // signed-in user with the link) | 'public' (anyone with the link). shareToken
  // is the unguessable link id, minted when first shared, kept on unshare.
  shareToken: text('share_token').unique(),
  shareVisibility: text('share_visibility').notNull().default('private'),
  // Whether this thread's entities and relationships are added to /jkai/intel.
  // On by default — the graph rail and the entity links in replies both depend
  // on it. Turning it off stops FUTURE extraction only; whatever the thread has
  // already contributed stays, and is removed separately (see the rail's
  // "forget what this thread added").
  intelEnabled: boolean('intel_enabled').notNull().default(true),
  // How hard the model is told to think on this thread's turns — one of
  // THINKING_LEVELS in $lib/models/thinking, which also maps it onto each
  // provider's request field. NULL means "whatever the provider does by
  // default", which is what every thread did before the control existed.
  //
  // Unlike model_id this is NOT locked after the first message: the model is
  // frozen because price_snapshot and the cost ledger are pinned to it, and a
  // thinking level changes neither. Mid-thread is exactly when you want it —
  // the answer that came back thin is the reason to turn it up.
  thinkingLevel: text('thinking_level'),
  // Whether the model above was CHOSEN by the owner in the picker, as opposed to
  // stamped from the site default when the thread was opened.
  //
  // Every thread carries a model — `POST /api/jkai/conversations` writes
  // `resolveDefaultModel()` when the composer sends none — so "the thread's
  // model" on its own cannot tell a deliberate pin from a default that happened
  // to be current that day. That distinction is what decides whether the rest of
  // the session follows the thread: a pin means "run everything on this", while
  // a stamped default should keep letting each role resolve the LIVE site
  // default, so an old thread resumed months later does not drag a stale model
  // into its builds and its OCR.
  //
  // Set true by the PATCH that changes the model, and by a create whose body
  // named one. Never set by the default path.
  modelPinnedByUser: boolean('model_pinned_by_user').notNull().default(false),
}, (t) => [
  // The thread library is now paged in this order. Without the matching index,
  // every page still sorts the complete conversation table before applying its
  // LIMIT, which defeats bounding the response as the archive grows.
  index('jkai_conversations_library_idx').on(t.pinned, t.updatedAt, t.id),
]);

export type Conversation = typeof conversations.$inferSelect;
export type NewConversation = typeof conversations.$inferInsert;

// ==========================================
// Orchestrator Chat Messages
// ==========================================

export const orchestratorChats = pgTable('orchestrator_chats', {
  id: text('id').primaryKey().default(sql`gen_random_uuid()::text`),
  workflowId: text('workflow_id').references(() => workflows.id, { onDelete: 'cascade' }),
  conversationId: text('conversation_id').references(() => conversations.id, { onDelete: 'cascade' }),
  role: text('role').notNull(), // 'user' | 'assistant' | 'system'
  content: text('content').notNull(),
  metadata: jsonb('metadata'),
  createdAt: timestamp('created_at', { withTimezone: true }).notNull().defaultNow(),
}, (t) => [
  // The history loader reads a conversation newest-first with a LIMIT, on every
  // turn. Before this the table had only its primary key, so that read was a
  // scan of the whole table filtered down — fine at 3,064 rows and not fine
  // later. Declared HERE rather than added by hand because `drizzle push`
  // drops any index it cannot see in this file.
  index('orchestrator_chats_conversation_idx').on(t.conversationId, t.createdAt),
  index('orchestrator_chats_workflow_idx').on(t.workflowId, t.createdAt),
]);

export type OrchestratorChat = typeof orchestratorChats.$inferSelect;
export type NewOrchestratorChat = typeof orchestratorChats.$inferInsert;

// ==========================================
// JKAI tool-call traces (one row per turn)
// ==========================================
//
// The ordered chain of tool calls a single chat turn made, recorded server-side
// by the chat route and rendered by /jkai/trace/[traceId].
//
// This table exists because the chain is otherwise not durable anywhere: the
// Some turns never write `orchestrator_chats.metadata.toolSteps` (only the
// retired in-process loop did), so tool activity lives in the watching browser
// tab and dies on reload. Keeping it here rather than back in message metadata
// is deliberate — the conversation loader selects `metadata` for every message
// in a thread, and a chain can be hundreds of KB.
//
// `id` is the chat job id, which is the only turn identifier that exists on BOTH
// sides while the turn is in flight; the assistant message's row id is not
// created until after `done` has already been published to the client.
export const jkaiToolTraces = pgTable(
  'jkai_tool_traces',
  {
    /** The chat job id (`jobId`) that produced the turn. */
    id: text('id').primaryKey(),
    conversationId: text('conversation_id').references(() => conversations.id, { onDelete: 'cascade' }),
    workflowId: text('workflow_id').references(() => workflows.id, { onDelete: 'cascade' }),
    /** Back-filled once the assistant row is inserted; null if the turn never persisted one. */
    messageId: text('message_id').references(() => orchestratorChats.id, { onDelete: 'cascade' }),
    /** First user-visible words of the prompt, so the trace page can say what turn this was. */
    prompt: text('prompt'),
    model: text('model'),
    provider: text('provider'),
    costUsd: doublePrecision('cost_usd'),
    stepCount: integer('step_count').notNull().default(0),
    errorCount: integer('error_count').notNull().default(0),
    /** Wall-clock span of the tool chain (not the whole turn). */
    durationMs: integer('duration_ms'),
    /** ToolTrace from $lib/jkai/tool-trace — capped before it reaches here. */
    steps: jsonb('steps').notNull(),
    createdAt: timestamp('created_at', { withTimezone: true }).notNull().defaultNow(),
  },
  (t) => [
    index('jkai_tool_traces_conversation_idx').on(t.conversationId, t.createdAt),
    index('jkai_tool_traces_message_idx').on(t.messageId),
    index('jkai_tool_traces_created_idx').on(t.createdAt),
  ],
);

export type JkaiToolTrace = typeof jkaiToolTraces.$inferSelect;
export type NewJkaiToolTrace = typeof jkaiToolTraces.$inferInsert;

// ==========================================
// JKAI durable turns, gates, events and presence (overhaul slice 8)
// ==========================================
//
// SR-Jkai-Core writes these; Main declares them because Main is the schema
// executor. They are created by HAND-APPLIED SQL
// (scripts/migrations/2026-10-28-jkai-durable-turns.sql) with GRANTs to both
// sr_main_runtime and sr_core_runtime in the same script — never by drizzle
// push, which can hang CI on a new table or exit 0 having applied nothing.
// The declarations below must match that script column for column, so the
// push that follows finds nothing to do. Core reads and writes them with raw
// SQL behind JKAI_DURABLE_TURNS (default off) until the GRANTs are confirmed.

/**
 * One chat turn (a Core job), from its start to how it ended. Token deltas stay
 * in memory; this holds the lifecycle, the phase, the last stream seq and the
 * partial text, so another slot, a restart or the phone can say what happened.
 * `updated_at` is the owning slot's lease: a row still open whose lease is two
 * minutes stale belonged to a process that died without draining.
 */
export const jkaiTurns = pgTable(
  'jkai_turns',
  {
    jobId: text('job_id').primaryKey(),
    conversationId: text('conversation_id').references(() => conversations.id, { onDelete: 'cascade' }),
    /** 'owner' or a member's `u_…` — the same principal the job routes check. */
    principalId: text('principal_id').notNull().default('owner'),
    /** The turn envelope's surface ('web', 'ios', 'whatsapp', …). */
    surface: text('surface'),
    /** Which process ran it (release id + host), for the operator. */
    slot: text('slot'),
    /** running | gated | done | error | interrupted | cancelled */
    status: text('status').notNull().default('running'),
    phase: text('phase'),
    lastSeq: integer('last_seq').notNull().default(0),
    partialText: text('partial_text').notNull().default(''),
    /** The turn's budget kind: chat | agentic | delegated (job-store TURN_BUDGET_MS). */
    workload: text('workload').notNull().default('chat'),
    startedAt: timestamp('started_at', { withTimezone: true }).notNull().defaultNow(),
    updatedAt: timestamp('updated_at', { withTimezone: true }).notNull().defaultNow(),
    endedAt: timestamp('ended_at', { withTimezone: true }),
    error: text('error'),
  },
  (t) => [
    index('jkai_turns_conversation_idx').on(t.conversationId, t.startedAt),
    index('jkai_turns_status_idx').on(t.status, t.updatedAt),
  ],
);

/**
 * jkai thinking something through in the background (SR-Jkai-Core,
 * `lib/jkai/thinking`). Declared here, written only by Core, created by hand:
 * scripts/migrations/2026-12-25-jkai-think.sql.
 */
export const jkaiThink = pgTable(
  'jkai_think',
  {
    id: text('id').primaryKey(),
    conversationId: text('conversation_id').notNull().references(() => conversations.id, { onDelete: 'cascade' }),
    /** queued | running | waiting | done | stopped | failed */
    status: text('status').notNull().default('queued'),
    /** The brief, what each part found, the draft, the challenge and the answer. */
    state: jsonb('state').notNull(),
    /** What he has added while it runs. */
    notes: jsonb('notes').notNull().default([]),
    leaseBy: text('lease_by'),
    leaseUntil: timestamp('lease_until', { withTimezone: true }),
    createdAt: timestamp('created_at', { withTimezone: true }).notNull().defaultNow(),
    updatedAt: timestamp('updated_at', { withTimezone: true }).notNull().defaultNow(),
  },
  (t) => [
    uniqueIndex('jkai_think_active_idx').on(t.conversationId).where(sql`status in ('queued', 'running', 'waiting')`),
    index('jkai_think_status_idx').on(t.status, t.createdAt),
  ],
);

/**
 * What John wants, in his own sentence (`$lib/brain`). `words` is his, letter for
 * letter; everything jkai adds is in `under`. Created by hand
 * (scripts/migrations/2026-12-30-jkai-brain.sql), like jkai_think.
 */
export const jkaiAmbition = pgTable(
  'jkai_ambition',
  {
    id: text('id').primaryKey(),
    principalId: text('principal_id').notNull().default('owner'),
    words: text('words').notNull(),
    /** active | resting | met | dropped */
    state: text('state').notNull().default('active'),
    ground: text('ground').notNull(),
    under: jsonb('under').notNull().default({}),
    /** What may be done for it without asking (`Standing[]`). */
    may: jsonb('may').notNull().default([]),
    /** The thread it was said in, when there was one. */
    conversationId: text('conversation_id').references(() => conversations.id, { onDelete: 'set null' }),
    everyHours: integer('every_hours').notNull().default(24),
    lastLookAt: timestamp('last_look_at', { withTimezone: true }),
    nextLookAt: timestamp('next_look_at', { withTimezone: true }),
    createdAt: timestamp('created_at', { withTimezone: true }).notNull().defaultNow(),
    updatedAt: timestamp('updated_at', { withTimezone: true }).notNull().defaultNow(),
    endedAt: timestamp('ended_at', { withTimezone: true }),
  },
  (t) => [index('jkai_ambition_due_idx').on(t.state, t.nextLookAt)],
);

export const jkaiAmbitionLog = pgTable(
  'jkai_ambition_log',
  {
    id: bigserial('id', { mode: 'number' }).primaryKey(),
    ambitionId: text('ambition_id').notNull().references(() => jkaiAmbition.id, { onDelete: 'cascade' }),
    at: timestamp('at', { withTimezone: true }).notNull().defaultNow(),
    /** said | look | found | act | answer | measure | state */
    kind: text('kind').notNull(),
    text: text('text').notNull(),
    ref: jsonb('ref'),
  },
  (t) => [index('jkai_ambition_log_idx').on(t.ambitionId, t.at)],
);

/** Work jkai may carry on with after John has left. Approved once, for exactly what it says (`spec_hash`). */
export const jkaiPlan = pgTable(
  'jkai_plan',
  {
    id: text('id').primaryKey(),
    principalId: text('principal_id').notNull().default('owner'),
    ambitionId: text('ambition_id').references(() => jkaiAmbition.id, { onDelete: 'set null' }),
    /** Where it came from: { thread } | { note } | { look }. */
    origin: jsonb('origin').notNull().default({}),
    title: text('title').notNull(),
    why: text('why').notNull(),
    /** offered | running | waiting | done | stopped | failed | declined */
    state: text('state').notNull().default('offered'),
    /** What was checked and what it touches, for reading before a yes. */
    detail: jsonb('detail').notNull().default({}),
    /** Goes up when it is approved or changed: a claim from an earlier one is refused. */
    generation: integer('generation').notNull().default(1),
    specHash: text('spec_hash').notNull(),
    approvedAt: timestamp('approved_at', { withTimezone: true }),
    /** session | device | chat, and the proof that came with it. */
    approval: jsonb('approval'),
    expiresAt: timestamp('expires_at', { withTimezone: true }),
    lastError: text('last_error'),
    createdAt: timestamp('created_at', { withTimezone: true }).notNull().defaultNow(),
    updatedAt: timestamp('updated_at', { withTimezone: true }).notNull().defaultNow(),
    endedAt: timestamp('ended_at', { withTimezone: true }),
  },
  (t) => [index('jkai_plan_state_idx').on(t.state, t.createdAt), index('jkai_plan_ambition_idx').on(t.ambitionId)],
);

export const jkaiPlanStep = pgTable(
  'jkai_plan_step',
  {
    id: text('id').primaryKey(),
    planId: text('plan_id').notNull().references(() => jkaiPlan.id, { onDelete: 'cascade' }),
    seq: integer('seq').notNull(),
    /** read | think | research | act | ask | wait */
    kind: text('kind').notNull(),
    title: text('title').notNull(),
    detail: text('detail'),
    tool: text('tool'),
    /** Fixed: these exactly, and `args_hash` was frozen at his yes. */
    args: jsonb('args'),
    argsHash: text('args_hash'),
    /** Bounded: arguments worked out later, inside these. Undoable acts only. */
    limits: jsonb('limits'),
    /** message | spend | delete | publish, or null */
    serious: text('serious'),
    maxUses: integer('max_uses').notNull().default(1),
    used: integer('used').notNull().default(0),
    /** todo | running | waiting | done | skipped | failed | unsure */
    state: text('state').notNull().default('todo'),
    attempts: integer('attempts').notNull().default(0),
    runAfter: timestamp('run_after', { withTimezone: true }),
    /** An event to wait for: { type, match }. */
    waitFor: jsonb('wait_for'),
    leaseBy: text('lease_by'),
    leaseUntil: timestamp('lease_until', { withTimezone: true }),
    result: jsonb('result'),
    /** What was seen in the world afterwards. */
    proof: text('proof'),
    startedAt: timestamp('started_at', { withTimezone: true }),
    endedAt: timestamp('ended_at', { withTimezone: true }),
  },
  (t) => [uniqueIndex('jkai_plan_step_seq_idx').on(t.planId, t.seq), index('jkai_plan_step_due_idx').on(t.state, t.runAfter)],
);

/**
 * Every change jkai made through a tool, written BEFORE it runs and again after
 * (`executeTool`). One left at `started` may have happened.
 */
export const jkaiAct = pgTable(
  'jkai_act',
  {
    id: bigserial('id', { mode: 'number' }).primaryKey(),
    at: timestamp('at', { withTimezone: true }).notNull().defaultNow(),
    tool: text('tool').notNull(),
    /** mutate | destructive */
    effect: text('effect').notNull(),
    /** Who asked: the principal's via and purpose, and whether he was there. */
    via: text('via').notNull(),
    purpose: text('purpose'),
    attended: boolean('attended').notNull().default(false),
    principalId: text('principal_id').notNull().default('owner'),
    ambitionId: text('ambition_id'),
    planId: text('plan_id'),
    stepId: text('step_id'),
    /** The workflow it made or changed. */
    workflowId: text('workflow_id'),
    conversationId: text('conversation_id'),
    jobId: text('job_id'),
    /** With anything secret taken out. */
    args: jsonb('args').notNull().default({}),
    /** started | done | failed */
    state: text('state').notNull().default('started'),
    said: text('said'),
    /** The call that takes it back: { tool, args, label }. */
    undo: jsonb('undo'),
    undoneAt: timestamp('undone_at', { withTimezone: true }),
    endedAt: timestamp('ended_at', { withTimezone: true }),
  },
  (t) => [index('jkai_act_at_idx').on(t.at), index('jkai_act_plan_idx').on(t.planId), index('jkai_act_ambition_idx').on(t.ambitionId, t.at)],
);

/** A piece of work, from when it began: what the Studio's sequence and the Factory draw. Empty passes leave no row. */
export const jkaiRun = pgTable(
  'jkai_run',
  {
    id: text('id').primaryKey(),
    /** `$lib/brain/processes` id. */
    process: text('process').notNull(),
    station: text('station').notNull(),
    ambitionId: text('ambition_id'),
    planId: text('plan_id'),
    /** clock | event | him | jkai */
    trigger: text('trigger').notNull().default('clock'),
    /** running | waiting | done | failed | stopped */
    state: text('state').notNull().default('running'),
    title: text('title').notNull(),
    detail: text('detail'),
    stepNo: integer('step_no'),
    steps: integer('steps'),
    /** Past this with no end, its worker went away. */
    aliveUntil: timestamp('alive_until', { withTimezone: true }),
    /** [{ kind, id, title, href }] */
    made: jsonb('made').notNull().default([]),
    href: text('href'),
    error: text('error'),
    startedAt: timestamp('started_at', { withTimezone: true }).notNull().defaultNow(),
    endedAt: timestamp('ended_at', { withTimezone: true }),
  },
  (t) => [index('jkai_run_started_idx').on(t.startedAt), index('jkai_run_state_idx').on(t.state), index('jkai_run_ambition_idx').on(t.ambitionId, t.startedAt)],
);

/**
 * A gate (plan, clarify, confirm, credential, approval) a turn stopped at. An
 * answer that reaches a slot which does not hold the job is written here, and
 * the owning slot's waiter picks it up — so a gate is answerable across slots.
 */
export const jkaiGates = pgTable(
  'jkai_gates',
  {
    jobId: text('job_id').notNull().references(() => jkaiTurns.jobId, { onDelete: 'cascade' }),
    /** The waiter key, `<kind>:<id>` (e.g. `confirm:…`). */
    gateKey: text('gate_key').notNull(),
    kind: text('kind').notNull(),
    principalId: text('principal_id').notNull().default('owner'),
    conversationId: text('conversation_id'),
    /** The gate's stream frame, as the chat screen received it. */
    payload: jsonb('payload').$type<Record<string, unknown>>().notNull().default({}),
    openedAt: timestamp('opened_at', { withTimezone: true }).notNull().defaultNow(),
    answeredAt: timestamp('answered_at', { withTimezone: true }),
    answer: jsonb('answer').$type<Record<string, unknown>>(),
    /** Provenance: 'session' | 'device' | 'push', and which slot took it. */
    answeredBy: text('answered_by'),
    /** Set by the owning slot once it has handed the answer to its waiter. */
    consumedAt: timestamp('consumed_at', { withTimezone: true }),
  },
  (t) => [
    primaryKey({ columns: [t.jobId, t.gateKey] }),
    index('jkai_gates_open_idx').on(t.answeredAt, t.openedAt),
  ],
);

/**
 * The per-principal event channel behind `/api/jkai/events?scope=me`: turn
 * lifecycle, desk sections, follow-ups and gates, for every client of one
 * principal. `seq` is the SSE `id:` a reconnect resumes from. Pruned after 7 days.
 */
export const jkaiEvents = pgTable(
  'jkai_events',
  {
    seq: bigserial('seq', { mode: 'number' }).primaryKey(),
    principalId: text('principal_id').notNull(),
    conversationId: text('conversation_id').references(() => conversations.id, { onDelete: 'cascade' }),
    /** turn | desk | message | gate | build | daydream | followup */
    kind: text('kind').notNull(),
    payload: jsonb('payload').$type<Record<string, unknown>>().notNull().default({}),
    createdAt: timestamp('created_at', { withTimezone: true }).notNull().defaultNow(),
  },
  (t) => [
    index('jkai_events_principal_idx').on(t.principalId, t.seq),
    index('jkai_events_created_idx').on(t.createdAt),
  ],
);

/**
 * Who is looking at which thread, from which surface — the durable form of
 * Core's presence map, so WhatsApp escalation can tell a watching phone from a
 * pocketed one whichever slot took the beat.
 */
export const jkaiPresence = pgTable(
  'jkai_presence',
  {
    principalId: text('principal_id').notNull(),
    conversationId: text('conversation_id').notNull(),
    surface: text('surface').notNull(),
    seenAt: timestamp('seen_at', { withTimezone: true }).notNull().defaultNow(),
  },
  (t) => [
    primaryKey({ columns: [t.principalId, t.conversationId, t.surface] }),
    index('jkai_presence_seen_idx').on(t.seenAt),
  ],
);

// ==========================================
// JKAI Attachments (multimedia I/O)
// ==========================================

export const jkaiAttachments = pgTable('jkai_attachments', {
  id: text('id').primaryKey().default(sql`gen_random_uuid()::text`),
  conversationId: text('conversation_id').references(() => conversations.id, { onDelete: 'cascade' }),
  messageId: text('message_id').references(() => orchestratorChats.id, { onDelete: 'set null' }),
  source: text('source').notNull(), // 'web' | 'whatsapp' | 'generated'
  kind: text('kind').notNull(), // 'image' | 'audio' | 'video' | 'pdf' | 'document' | 'text'
  mimeType: text('mime_type').notNull(),
  originalName: text('original_name'),
  sizeBytes: integer('size_bytes').notNull(),
  diskPath: text('disk_path').notNull(),
  duration: doublePrecision('duration'),
  metadata: jsonb('metadata'),
  /** Whose upload — its own column because an upload can precede its thread. */
  principalId: text('principal_id').notNull().default('owner'),
  createdAt: timestamp('created_at', { withTimezone: true }).notNull().defaultNow(),
}, (t) => [
  // History pagination hydrates attachments by message id for each bounded
  // page. Keep that lookup proportional to the page rather than the table.
  index('jkai_attachments_message_idx').on(t.messageId),
]);

export type JkaiAttachment = typeof jkaiAttachments.$inferSelect;
export type NewJkaiAttachment = typeof jkaiAttachments.$inferInsert;

// ==========================================
// Workflow Data Store (KV per workflow)
// ==========================================

export const workflowDataStore = pgTable(
  'workflow_data_store',
  {
    id: text('id').primaryKey().default(sql`gen_random_uuid()::text`),
    workflowId: text('workflow_id').notNull().references(() => workflows.id, { onDelete: 'cascade' }),
    key: text('key').notNull(),
    value: jsonb('value'),
    updatedAt: timestamp('updated_at', { withTimezone: true }).notNull().defaultNow(),
  },
  (table) => ({
    uniqueWorkflowKey: uniqueIndex('workflow_data_store_workflow_key_idx').on(table.workflowId, table.key),
  }),
);

export type WorkflowDataStore = typeof workflowDataStore.$inferSelect;
export type NewWorkflowDataStore = typeof workflowDataStore.$inferInsert;

// ==========================================
// WhatsApp Integration
// ==========================================

export const whatsappConfig = pgTable('whatsapp_config', {
  id: text('id').primaryKey().default('default'),
  enabled: boolean('enabled').notNull().default(false),
  allowedNumbers: jsonb('allowed_numbers').notNull().default(sql`'[]'::jsonb`),
  soulMd: text('soul_md').notNull().default(''),
  /**
   * John's base prompt for every shared-audience WhatsApp chat (contacts and
   * groups); '' → Core's default. Edited on /whatsapp/connection.
   * (`soul_md` above is a pre-extraction leftover nothing reads.)
   */
  sharedPrompt: text('shared_prompt').notNull().default(''),
  authDir: text('auth_dir').notNull().default('data/whatsapp-auth'),
  updatedAt: timestamp('updated_at', { withTimezone: true }).notNull().defaultNow(),
});

export type WhatsAppConfig = typeof whatsappConfig.$inferSelect;
export type NewWhatsAppConfig = typeof whatsappConfig.$inferInsert;

/**
 * Who jkai talks to on WhatsApp, and what it may do for them
 * ($lib/integrations/whatsapp/contact-policy). One row per phone number
 * (digits only). `tier`: 'unlisted' (seen in a group, never set by John —
 * answered at Guest level in groups only), 'blocked', 'guest', 'trusted'. The
 * owner's number is never a row: the owner is always the owner.
 * `capabilities` holds only John's overrides of the tier defaults.
 * Edited at /whatsapp.
 */
export const whatsappContact = pgTable('whatsapp_contact', {
  number: text('number').primaryKey(),
  alias: text('alias').notNull().default(''),
  tier: text('tier').notNull().default('unlisted'),
  capabilities: jsonb('capabilities').$type<Record<string, boolean>>().notNull().default(sql`'{}'::jsonb`),
  neverShare: text('never_share').notNull().default(''),
  /** John's note on how jkai should come across in their DMs — tone only. */
  persona: text('persona').notNull().default(''),
  /** John's own instructions for their DMs — a per-chat system prompt. */
  instructions: text('instructions').notNull().default(''),
  /** 'brief' | 'normal' | 'detailed'. */
  replyLength: text('reply_length').notNull().default('normal'),
  /** Read-only: jkai may not write, save or offer to change anything from their DMs. */
  readOnly: boolean('read_only').notNull().default(false),
  /** The name they gave WhatsApp, as last seen — a hint, never trusted as an alias. */
  pushName: text('push_name'),
  lastSeenAt: timestamp('last_seen_at', { withTimezone: true }),
  lastSeenGroup: text('last_seen_group'),
  createdAt: timestamp('created_at', { withTimezone: true }).notNull().defaultNow(),
  updatedAt: timestamp('updated_at', { withTimezone: true }).notNull().defaultNow(),
});

export type WhatsAppContact = typeof whatsappContact.$inferSelect;

/**
 * A WhatsApp group jkai has seen. Disabled until John enables it. `ceiling`
 * caps every reply in the group ('guest' | 'trusted'), whoever asks — the owner
 * included — because everyone in it reads the answer. `engagement`:
 * 'addressed' (mention, reply or trigger word), 'chime_in' (also when a cheap
 * model judges a reply clearly useful) or 'listen' (never replies).
 */
export const whatsappGroup = pgTable('whatsapp_group', {
  jid: text('jid').primaryKey(),
  name: text('name').notNull().default(''),
  enabled: boolean('enabled').notNull().default(false),
  engagement: text('engagement').notNull().default('addressed'),
  ceiling: text('ceiling').notNull().default('guest'),
  capabilities: jsonb('capabilities').$type<Record<string, boolean>>().notNull().default(sql`'{}'::jsonb`),
  triggers: jsonb('triggers').$type<string[]>().notNull().default(sql`'["jkai"]'::jsonb`),
  neverShare: text('never_share').notNull().default(''),
  /** John's note on how jkai should come across in this group — tone only. */
  persona: text('persona').notNull().default(''),
  /** Whether jkai keeps memories of this group (whatsapp_chat_memory). */
  memory: boolean('memory').notNull().default(true),
  /** John's own instructions for this group — a per-chat system prompt. */
  instructions: text('instructions').notNull().default(''),
  /** 'brief' | 'normal' | 'detailed'. */
  replyLength: text('reply_length').notNull().default('normal'),
  /** Read-only: jkai may not write, save or offer to change anything from this group. */
  readOnly: boolean('read_only').notNull().default(false),
  /** The group engine's own base prompt for this group ('' = the engine default). */
  basePrompt: text('base_prompt').notNull().default(''),
  /** 0 (straight) – 3 (unhinged). */
  humour: integer('humour').notNull().default(2),
  /** 'clean' | 'cheeky' | 'adult'. */
  spice: text('spice').notNull().default('cheeky'),
  /** Who is fair game for a roast, and any lines not to cross. */
  roast: text('roast').notNull().default(''),
  /** 'none' | 'some' | 'lots'. */
  emoji: text('emoji').notNull().default('some'),
  /** Reply language ('' = whatever the group writes in). */
  language: text('language').notNull().default(''),
  /** Engine features switched OFF for this group (search, polls, reactions, games, awards, recaps, translation). */
  featuresOff: jsonb('features_off').$type<string[]>().notNull().default(sql`'[]'::jsonb`),
  /** Unprompted messages a week (agreement reminders do not count). 0 = none. */
  unpromptedPerWeek: integer('unprompted_per_week').notNull().default(2),
  /** Agreement reminders on or off. */
  nudges: boolean('nudges').notNull().default(true),
  /** Quiet hours, Europe/London, whole hours: nothing unprompted from start to end. */
  quietStart: integer('quiet_start').notNull().default(22),
  quietEnd: integer('quiet_end').notNull().default(9),
  /** "jkai quiet": no chime-ins or unprompted messages until then. */
  mutedUntil: timestamp('muted_until', { withTimezone: true }),
  /** "jkai stop nudging": the group paused unprompted messages (only ever stricter than the panel). */
  unpromptedPaused: boolean('unprompted_paused').notNull().default(false),
  /** The diary has been written up to here (advanced after every attempt, so a failure never loops). */
  diaryUpTo: timestamp('diary_up_to', { withTimezone: true }),
  /** After jkai speaks, who it keeps talking to: 'off' | 'speaker' | 'anyone'. */
  followOn: text('follow_on').notNull().default('anyone'),
  followOnMinutes: integer('follow_on_minutes').notNull().default(5),
  /** After an unprompted chime-in, the group is left alone this many minutes. */
  chimeCooldownMinutes: integer('chime_cooldown_minutes').notNull().default(10),
  /**
   * The group engine's finer controls (group/tuning.ts): voice by need, how much
   * memory shapes a reply, and the outbound guard's blocked terms. Cleaned on
   * every read; '{}' means the defaults.
   */
  tuning: jsonb('tuning').$type<Record<string, unknown>>().notNull().default(sql`'{}'::jsonb`),
  lastSeenAt: timestamp('last_seen_at', { withTimezone: true }),
  createdAt: timestamp('created_at', { withTimezone: true }).notNull().defaultNow(),
  updatedAt: timestamp('updated_at', { withTimezone: true }).notNull().defaultNow(),
});

export type WhatsAppGroup = typeof whatsappGroup.$inferSelect;

/**
 * Other Lives, the life simulator played in a WhatsApp group
 * (integrations/whatsapp/life). One row per group: the switch and hours are set
 * on /whatsapp/lives; `state` is the whole season and is written only by the
 * WhatsApp worker. Kept out of the datastore so jkai's tools cannot read it.
 */
export const whatsappLife = pgTable('whatsapp_life', {
  jid: text('jid').primaryKey(),
  enabled: boolean('enabled').notNull().default(false),
  paused: boolean('paused').notNull().default(false),
  /** Europe/London hours: the day opens, and is settled. */
  openHour: integer('open_hour').notNull().default(9),
  settleHour: integer('settle_hour').notNull().default(19),
  /** 'next' | 'reset': asked for on the panel, done on the engine's next pass. */
  command: text('command'),
  state: jsonb('state').$type<Record<string, unknown>>().notNull().default(sql`'{}'::jsonb`),
  createdAt: timestamp('created_at', { withTimezone: true }).notNull().defaultNow(),
  updatedAt: timestamp('updated_at', { withTimezone: true }).notNull().defaultNow(),
});

/**
 * What jkai remembers about ONE WhatsApp chat. `chat` is that chat's thread
 * principal (`u_wag-<id>` for a group), and is the only key memories are ever
 * read or written by: a group's memories reach that group's turns and nothing
 * else — not the owner's memory, not another group, not a DM.
 * `source`: 'auto' (noted from the conversation) or 'owner' (added on the panel).
 */
export const whatsappChatMemory = pgTable(
  'whatsapp_chat_memory',
  {
    id: uuid('id').primaryKey().defaultRandom(),
    chat: text('chat').notNull(),
    content: text('content').notNull(),
    source: text('source').notNull().default('auto'),
    /** 'fact' | 'person' | 'joke' | 'quote' — see the group engine. */
    kind: text('kind').notNull().default('fact'),
    /** For a 'person' note: whose it is. */
    subject: text('subject').notNull().default(''),
    /** Pinned notes are always in the prompt and never removed automatically. */
    pinned: boolean('pinned').notNull().default(false),
    createdAt: timestamp('created_at', { withTimezone: true }).notNull().defaultNow(),
    updatedAt: timestamp('updated_at', { withTimezone: true }).notNull().defaultNow(),
  },
  (t) => [index('whatsapp_chat_memory_chat_idx').on(t.chat)],
);

export type WhatsAppChatMemory = typeof whatsappChatMemory.$inferSelect;

/**
 * The WhatsApp group engine's transcript: every message in an enabled group,
 * keyed by the chat (`u_wag-<id>`). The engine reads its own chat's rows and
 * nothing else does but the contacts panel. Not a jkai conversation: groups
 * never touch jkai_conversations / orchestrator_chats.
 * `role`: 'member' (someone in the group, John included) or 'jkai'.
 */
export const whatsappGroupMessage = pgTable(
  'whatsapp_group_message',
  {
    id: uuid('id').primaryKey().defaultRandom(),
    chat: text('chat').notNull(),
    role: text('role').notNull(),
    /** How the speaker is named to the model ('' for jkai). */
    speaker: text('speaker').notNull().default(''),
    /** The sender's number, null for jkai. Never shown to the model. */
    number: text('number'),
    content: text('content').notNull(),
    /** 'text' | 'media' | 'reaction' | 'poll' | 'nudge' | 'blocked'. */
    kind: text('kind').notNull().default('text'),
    /** WhatsApp's message id and participant, for reactions. */
    waId: text('wa_id'),
    waParticipant: text('wa_participant'),
    /**
     * For a jkai row: how the reply was made — the need it read, how much memory
     * it saw, and the outbound guard's verdict. A 'blocked' row is a reply the
     * guard refused: kept for the panel's log, never sent and never shown to the model.
     */
    meta: jsonb('meta').$type<Record<string, unknown>>(),
    createdAt: timestamp('created_at', { withTimezone: true }).notNull().defaultNow(),
  },
  (t) => [index('whatsapp_group_message_chat_idx').on(t.chat, t.createdAt)],
);

export type WhatsAppGroupMessage = typeof whatsappGroupMessage.$inferSelect;

/** A diary entry for one stretch of a group's conversation, written after a lull. */
export const whatsappGroupEpisode = pgTable(
  'whatsapp_group_episode',
  {
    id: uuid('id').primaryKey().defaultRandom(),
    chat: text('chat').notNull(),
    startedAt: timestamp('started_at', { withTimezone: true }).notNull(),
    endedAt: timestamp('ended_at', { withTimezone: true }).notNull(),
    summary: text('summary').notNull(),
    topics: jsonb('topics').$type<string[]>().notNull().default(sql`'[]'::jsonb`),
    mood: text('mood').notNull().default(''),
    highlights: jsonb('highlights').$type<string[]>().notNull().default(sql`'[]'::jsonb`),
    messageCount: integer('message_count').notNull().default(0),
    createdAt: timestamp('created_at', { withTimezone: true }).notNull().defaultNow(),
  },
  (t) => [index('whatsapp_group_episode_chat_idx').on(t.chat, t.endedAt)],
);

export type WhatsAppGroupEpisode = typeof whatsappGroupEpisode.$inferSelect;

/**
 * Something people in a group agreed to — a plan, a promise, a date. jkai may
 * remind the group of it, in the group only. Never a calendar entry.
 * `status`: 'open' (details still to settle) | 'settled' | 'done' | 'dropped'.
 */
export const whatsappGroupAgreement = pgTable(
  'whatsapp_group_agreement',
  {
    id: uuid('id').primaryKey().defaultRandom(),
    chat: text('chat').notNull(),
    what: text('what').notNull(),
    who: jsonb('who').$type<string[]>().notNull().default(sql`'[]'::jsonb`),
    dueAt: timestamp('due_at', { withTimezone: true }),
    place: text('place').notNull().default(''),
    /** What is still to decide ('' when nothing is). */
    open: text('open').notNull().default(''),
    status: text('status').notNull().default('open'),
    /** 'plan' (something agreed) or 'bet' (a prediction on record: `what` is the claim, `open` the stake, `dueAt` when it settles). */
    kind: text('kind').notNull().default('plan'),
    /** How a bet came out (who was right), once settled. */
    outcome: text('outcome').notNull().default(''),
    source: text('source').notNull().default('auto'),
    lastNudgedAt: timestamp('last_nudged_at', { withTimezone: true }),
    nudges: integer('nudges').notNull().default(0),
    createdAt: timestamp('created_at', { withTimezone: true }).notNull().defaultNow(),
    updatedAt: timestamp('updated_at', { withTimezone: true }).notNull().defaultNow(),
  },
  (t) => [index('whatsapp_group_agreement_chat_idx').on(t.chat, t.status)],
);

export type WhatsAppGroupAgreement = typeof whatsappGroupAgreement.$inferSelect;

/**
 * Every message jkai sent to a group unprompted, for the weekly budget and the
 * back-off. `kind`: 'agreement' | 'verdict' | 'starter' | 'hook' | 'onthisday' | 'superlatives' | 'awards' | 'recap'.
 * `answeredAt`: when a member next spoke (null while unanswered).
 */
export const whatsappGroupNudge = pgTable(
  'whatsapp_group_nudge',
  {
    id: uuid('id').primaryKey().defaultRandom(),
    chat: text('chat').notNull(),
    kind: text('kind').notNull(),
    refId: text('ref_id'),
    content: text('content').notNull(),
    sentAt: timestamp('sent_at', { withTimezone: true }).notNull().defaultNow(),
    answeredAt: timestamp('answered_at', { withTimezone: true }),
  },
  (t) => [index('whatsapp_group_nudge_chat_idx').on(t.chat, t.sentAt)],
);

export type WhatsAppGroupNudge = typeof whatsappGroupNudge.$inferSelect;

// ==========================================
// Channels (site-level messaging channels: WhatsApp, Email, ...)
// ==========================================

export const channels = pgTable('channels', {
  id: text('id').primaryKey().default(sql`gen_random_uuid()::text`),
  kind: text('kind').notNull(), // 'whatsapp' | 'email'
  name: text('name').notNull(),
  enabled: boolean('enabled').notNull().default(true),
  config: jsonb('config').notNull().default(sql`'{}'::jsonb`),
  // config shape per kind:
  //   whatsapp: { allowedNumbers: string[], defaultRecipient?: string, authDir?: string }
  //   email:    { provider: 'smtp'|'resend'|'postmark', from: string, providerConfig: {...}, allowedRecipients?: string[] }
  createdAt: timestamp('created_at', { withTimezone: true }).notNull().defaultNow(),
  updatedAt: timestamp('updated_at', { withTimezone: true }).notNull().defaultNow(),
});

export type Channel = typeof channels.$inferSelect;
export type NewChannel = typeof channels.$inferInsert;

// ==========================================
// Home Assistant Integration
// ==========================================

export const homeAssistantConfig = pgTable('home_assistant_config', {
  id: text('id').primaryKey().default('default'),
  url: text('url').notNull().default('http://localhost:8123'),
  token: text('token').notNull().default(''),
  entityRegistry: jsonb('entity_registry').notNull().default(sql`'[]'::jsonb`),
  deviceRegistry: jsonb('device_registry').notNull().default(sql`'[]'::jsonb`),
  areaRegistry: jsonb('area_registry').notNull().default(sql`'[]'::jsonb`),
  lastSynced: timestamp('last_synced', { withTimezone: true }),
  updatedAt: timestamp('updated_at', { withTimezone: true }).notNull().defaultNow(),
});

export type HomeAssistantConfig = typeof homeAssistantConfig.$inferSelect;
export type NewHomeAssistantConfig = typeof homeAssistantConfig.$inferInsert;

// ==========================================
// Prompt Cache
// ==========================================

export const promptCache = pgTable('prompt_cache', {
  id: text('id').primaryKey().default('default'),
  compiledPrompt: text('compiled_prompt').notNull().default(''),
  fileManifest: jsonb('file_manifest').notNull().default(sql`'[]'::jsonb`),
  lastSynced: timestamp('last_synced', { withTimezone: true }),
});

export type PromptCache = typeof promptCache.$inferSelect;

// ==========================================
// Custom Tools (JKAI self-expanding)
// ==========================================

export const customTools = pgTable('custom_tools', {
  id: text('id').primaryKey().$defaultFn(() => crypto.randomUUID()),
  name: text('name').notNull().unique(),
  description: text('description').notNull(),
  toolset: text('toolset').notNull(),
  parameters: jsonb('parameters').notNull().default(sql`'{"type":"object","properties":{}}'::jsonb`),
  handlerCode: text('handler_code').notNull(),
  enabled: boolean('enabled').notNull().default(true),
  runCount: integer('run_count').notNull().default(0),
  errorCount: integer('error_count').notNull().default(0),
  lastRunAt: timestamp('last_run_at', { withTimezone: true }),
  createdAt: timestamp('created_at', { withTimezone: true }).defaultNow(),
  // 'orchestrator' = LLM-created via create_tool (today, all rows).
  // 'user' = future admin-created path. Defaults to 'orchestrator' so
  // existing rows backfill correctly.
  createdBy: text('created_by').notNull().default('orchestrator'),
});

export type CustomTool = typeof customTools.$inferSelect;

// ==========================================
// JKAI Memories
// ==========================================

export const jkaiMemories = pgTable(
  'jkai_memories',
  {
    id: text('id').primaryKey().$defaultFn(() => crypto.randomUUID()),
    category: text('category').notNull(), // people, preferences, places, health, devices, situations
    content: text('content').notNull(),
    sourceConversationId: text('source_conversation_id'),
    provenance: jsonb('provenance').$type<import('$lib/constants/grounding').MemoryProvenance>(),
    embedding: vector('embedding'),
    confidence: text('confidence').notNull().default('high'), // high, medium
    /**
     * Why this shared-store row is eligible for Daydream's private learning
     * loop. Null means it belongs to another part of jkai. The intentionally
     * narrow vocabulary is 'ruling' | 'note': facts remembered by chat and
     * named places may be useful elsewhere, but they are not Daydream findings.
     */
    daydreamOrigin: text('daydream_origin'),
    /**
     * When the end-of-day Daydream pass last considered this finding.
     *
     * Null means a Daydream ruling or note is still waiting for the nightly
     * roll-up. Once set, the raw sentence remains as provenance but its durable
     * lesson/value theme is what future passes read. A reviewed finding with no
     * theme is intentional: not every episode contains a reusable lesson.
     * Rows with no `daydreamOrigin` must never be read or marked by this loop.
     */
    consolidatedAt: timestamp('consolidated_at', { withTimezone: true }),
    createdAt: timestamp('created_at', { withTimezone: true }).notNull().defaultNow(),
    updatedAt: timestamp('updated_at', { withTimezone: true }).notNull().defaultNow(),
    supersededBy: text('superseded_by'),
  },
  (t) => [index('jkai_memories_daydream_pending_idx').on(t.daydreamOrigin, t.consolidatedAt, t.createdAt),
    index('jkai_memory_lexical_idx').using('gin', sql`to_tsvector('english', ${t.content})`).where(sql`${t.supersededBy} is null`)],
);

export type JkaiMemory = typeof jkaiMemories.$inferSelect;

/**
 * A durable principle distilled from one or more raw jkai_memories rows.
 *
 * The raw store records episodes and statements. Daydreaming needs the more
 * stable layer above them: what the episodes teach, and how that should change
 * future reasoning. `kind` is deliberately only lesson/value — a third bucket
 * would quickly turn this back into a second copy of the category column.
 */
export const daydreamMemoryThemes = pgTable(
  'daydream_memory_themes',
  {
    id: text('id').primaryKey().default(sql`gen_random_uuid()::text`),
    /** Stable model-independent identity for incremental consolidation. */
    slug: text('slug').notNull(),
    /** 'lesson' | 'value' */
    kind: text('kind').notNull(),
    title: text('title').notNull(),
    /** The generalised principle, stripped of one thought's incidental detail. */
    statement: text('statement').notNull(),
    /** How the principle should affect a future daydream when relevant. */
    guidance: text('guidance').notNull(),
    /** 'high' | 'medium' — uncertainty survives the roll-up. */
    confidence: text('confidence').notNull().default('medium'),
    /** 'active' | 'retired'. Retired themes remain resolvable as old evidence. */
    status: text('status').notNull().default('active'),
    /** Recomputed from the source-link table after every consolidation. */
    sourceCount: integer('source_count').notNull().default(0),
    firstObservedAt: timestamp('first_observed_at', { withTimezone: true }).notNull().defaultNow(),
    lastObservedAt: timestamp('last_observed_at', { withTimezone: true }).notNull().defaultNow(),
    createdAt: timestamp('created_at', { withTimezone: true }).notNull().defaultNow(),
    updatedAt: timestamp('updated_at', { withTimezone: true }).notNull().defaultNow(),
  },
  (t) => [
    uniqueIndex('daydream_memory_themes_slug_idx').on(t.slug),
    index('daydream_memory_themes_status_idx').on(t.status),
  ],
);

export type DaydreamMemoryTheme = typeof daydreamMemoryThemes.$inferSelect;

/** The inspectable many-to-many roll-up from raw observations to themes. */
export const daydreamMemoryThemeSources = pgTable(
  'daydream_memory_theme_sources',
  {
    id: text('id').primaryKey().default(sql`gen_random_uuid()::text`),
    themeId: text('theme_id')
      .notNull()
      .references(() => daydreamMemoryThemes.id, { onDelete: 'cascade' }),
    memoryId: text('memory_id')
      .notNull()
      .references(() => jkaiMemories.id, { onDelete: 'cascade' }),
    createdAt: timestamp('created_at', { withTimezone: true }).notNull().defaultNow(),
  },
  (t) => [
    uniqueIndex('daydream_memory_theme_sources_pair_idx').on(t.themeId, t.memoryId),
    index('daydream_memory_theme_sources_memory_idx').on(t.memoryId),
  ],
);

/** One auditable end-of-day attempt, including empty and failed nights. */
export const daydreamMemoryConsolidations = pgTable(
  'daydream_memory_consolidations',
  {
    id: text('id').primaryKey().default(sql`gen_random_uuid()::text`),
    /** YYYY-MM-DD in Europe/London. The unique key makes the nightly pass idempotent. */
    localDay: text('local_day').notNull(),
    /** 'running' | 'completed' | 'failed' */
    status: text('status').notNull().default('running'),
    model: text('model'),
    memoriesReviewed: integer('memories_reviewed').notNull().default(0),
    themesCreated: integer('themes_created').notNull().default(0),
    themesUpdated: integer('themes_updated').notNull().default(0),
    memoriesLinked: integer('memories_linked').notNull().default(0),
    /** Reviewed source rows that did not safely support a durable principle. */
    memoriesIgnored: integer('memories_ignored').notNull().default(0),
    promptTokens: integer('prompt_tokens').notNull().default(0),
    completionTokens: integer('completion_tokens').notNull().default(0),
    error: text('error'),
    startedAt: timestamp('started_at', { withTimezone: true }).notNull().defaultNow(),
    completedAt: timestamp('completed_at', { withTimezone: true }),
    createdAt: timestamp('created_at', { withTimezone: true }).notNull().defaultNow(),
    updatedAt: timestamp('updated_at', { withTimezone: true }).notNull().defaultNow(),
  },
  (t) => [
    uniqueIndex('daydream_memory_consolidations_day_idx').on(t.localDay),
    index('daydream_memory_consolidations_started_idx').on(t.startedAt),
  ],
);

export type DaydreamMemoryConsolidation = typeof daydreamMemoryConsolidations.$inferSelect;

export const quickAnswers = pgTable('quick_answer', {
  id: text('id').primaryKey().default(sql`gen_random_uuid()::text`),
  topic: text('topic').notNull(),
  goals: jsonb('goals').$type<string[]>().notNull().default(sql`'[]'::jsonb`),
  status: text('status').notNull().default('pending'),
  answer: text('answer'),
  sources: jsonb('sources').$type<QuickAnswerSource[]>().notNull().default(sql`'[]'::jsonb`),
  queries: jsonb('queries').$type<string[]>().notNull().default(sql`'[]'::jsonb`),
  errorMessage: text('error_message'),
  tokensUsed: integer('tokens_used'),
  durationMs: integer('duration_ms'),
  createdAt: timestamp('created_at', { withTimezone: true }).notNull().defaultNow(),
  completedAt: timestamp('completed_at', { withTimezone: true }),
});

export interface QuickAnswerSource {
  url: string;
  title: string;
  domain: string;
  credibilityScore: number;
  credibilityType: string;
  snippet: string;
  citationIndex: number;
}

export type QuickAnswer = typeof quickAnswers.$inferSelect;

// ==========================================
// Research Desk — Synthesis Runs
// On-demand, re-runnable streamed LLM passes over the artefact pile. Each run
// owns its own clusters/summary; it never overwrites researchSessions.report.
// ==========================================

export const synthesisRuns = pgTable('synthesis_runs', {
  id: text('id').primaryKey().default(sql`gen_random_uuid()::text`),
  sessionId: text('session_id')
    .notNull()
    .references(() => researchSessions.id),
  scope: jsonb('scope').notNull().default(sql`'{}'::jsonb`),
  status: text('status').notNull().default('running'), // running|complete|failed|cancelled
  summary: text('summary'),
  clusters: jsonb('clusters').notNull().default(sql`'[]'::jsonb`),
  tokensUsed: integer('tokens_used'),
  errorMessage: text('error_message'),
  createdAt: timestamp('created_at', { withTimezone: true }).notNull().defaultNow(),
  completedAt: timestamp('completed_at', { withTimezone: true }),
});

export type SynthesisRun = typeof synthesisRuns.$inferSelect;
export type NewSynthesisRun = typeof synthesisRuns.$inferInsert;

// ==========================================
// Intel explorations — per-canvas index of
// deep/quick research sessions commissioned
// from an intelligence node's "Explore further"
// action. Authoritative data lives in
// research_sessions / quick_answers; this row
// lets the canvas rehydrate pending children
// on reload without reverse-engineering the
// node's config.
// ==========================================

// ==========================================
// App Settings (generic key/value) + OpenRouter models cache
// ==========================================

export const appSettings = pgTable('app_settings', {
  key: text('key').primaryKey(),
  value: jsonb('value').notNull(),
  updatedAt: timestamp('updated_at', { withTimezone: true }).notNull().defaultNow(),
});

export const openrouterModels = pgTable('openrouter_models', {
  id: text('id').primaryKey(),
  name: text('name').notNull(),
  description: text('description'),
  contextLength: integer('context_length'),
  promptPrice: numeric('prompt_price', { precision: 20, scale: 12 }),
  completionPrice: numeric('completion_price', { precision: 20, scale: 12 }),
  imagePrice: numeric('image_price', { precision: 20, scale: 12 }),
  modality: text('modality'),
  provider: text('provider'),
  // Tokens/sec — max p50_throughput across the model's OpenRouter provider
  // endpoints (from the frontend stats API). Null when none report throughput.
  throughput: numeric('throughput', { precision: 12, scale: 3 }),
  raw: jsonb('raw').notNull(),
  fetchedAt: timestamp('fetched_at', { withTimezone: true }).notNull().defaultNow(),
});

// ── JKAI Intel: Knowledge Graph ─────────────────────────────────────

export const intelEntityTypes = pgTable('intel_entity_types', {
  id: text('id').primaryKey().default(sql`gen_random_uuid()::text`),
  name: text('name').notNull().unique(),
  /** 'active' | 'proposed' | 'retired'. A model-proposed type is HELD rather
   *  than admitted straight into the taxonomy: an auto-admitted type re-enters
   *  the next extraction prompt as a legitimate option, which is how a stray
   *  `font` type ended up collecting newspapers. */
  status: text('status').notNull().default('active'),
  proposedRationale: text('proposed_rationale'),
  /** Set when this type has been folded into another. */
  mergedIntoTypeId: text('merged_into_type_id'),
  icon: text('icon').notNull().default('🔷'),
  color: text('color').notNull().default('#7dd3fc'),
  isSeeded: boolean('is_seeded').notNull().default(false),
  description: text('description').notNull().default(''),
  propertySchema: jsonb('property_schema').$type<Record<string, string>>(),
  createdAt: timestamp('created_at', { withTimezone: true }).notNull().defaultNow(),
});

export type IntelEntityType = typeof intelEntityTypes.$inferSelect;

export const intelNotes = pgTable('intel_notes', {
  id: text('id').primaryKey().default(sql`gen_random_uuid()::text`),
  title: text('title'),
  rawContent: text('raw_content').notNull(),
  processedContent: text('processed_content'),
  source: text('source').notNull().default('web'),
  format: text('format').notNull().default('text'),
  embedding: vector('embedding'),
  status: text('status').notNull().default('pending'),
  metadata: jsonb('metadata').$type<Record<string, unknown>>(),
  /** Resolved ER category slugs (see intel_categories). Denormalised from the
   *  source's Drive folder at extraction time so the graph can filter on them
   *  without walking file paths inside the cached analytics snapshot; re-synced
   *  when folder settings change. */
  categories: jsonb('categories').$type<string[]>().notNull().default(sql`'[]'::jsonb`),
  /**
   * When the thing this note describes actually HAPPENED, as distinct from when
   * the row was written. Null means "no better answer than createdAt".
   *
   * `createdAt` is the ingest clock and is useless for ranking correspondence:
   * every email note lands on the day its sweep ran, so on 2026-08-05 all 1,038
   * of them shared a single day while the mail they describe spanned the twelve
   * week rolling window. Anything time-weighted — relevance, the graph's
   * staleness fade, the card's evidence timeline — has to read this instead, or
   * an eleven-week-old thread scores exactly as fresh as this morning's.
   *
   * For Gmail this is the thread's `internalDate`, which is Gmail's own receipt
   * time rather than the sender-written `Date` header.
   */
  observedAt: timestamp('observed_at', { withTimezone: true }),
  /**
   * Whether this note's content is allowed into the entity graph.
   *
   * A note and the graph rows read out of it used to be the same decision: if
   * something was ingested, it was extracted. That was tolerable while the
   * corpus was hand-written notes and Drive uploads, and it stopped being
   * tolerable when the rolling Gmail sweep started reading the whole mailbox —
   * 2,781 of 3,116 notes came from email, 67% of live entities were asserted by
   * an email note alone, and the single most common relationship type in the
   * graph became `offers` (1,368 edges) because marketing mail is mostly
   * offers. The graph was answering "what is being sold to me" when it was
   * asked "who do I work with".
   *
   * So the two decisions are now separate. The note is the CORPUS — it is
   * always stored, and daydream's voucher, receipt and interest readers scan it
   * exactly as before. This column is the GRAPH GATE.
   *
   *   'admitted' — extracted, and its entities and edges are in the graph.
   *   'pending'  — stored and searchable, never extracted. Costs no LLM call.
   *   'rejected' — refused by the owner. Never extracted, never re-queued.
   *
   * Defaulted to 'admitted' so every non-email source behaves precisely as it
   * did: only the Gmail sweep writes 'pending', and only because it was asked
   * to. Nothing here is a general-purpose moderation queue.
   */
  graphState: text('graph_state').notNull().default('admitted'),
  /** Whose intel this is — see $lib/intel-client/scope. 'owner' | 'household' | 'u_…'. */
  spaceId: text('space_id').notNull().default('owner'),
  createdAt: timestamp('created_at', { withTimezone: true }).notNull().defaultNow(),
  updatedAt: timestamp('updated_at', { withTimezone: true }).notNull().defaultNow(),
}, (t) => ({
  // Same reasoning as `intel_entities_embedding_hnsw_idx` — this is the second
  // vector query `buildKnowledgeContext` runs on every chat turn. Smaller table
  // (1,821 embedded notes) so it costs ~21ms today, but it is the same Seq Scan
  // and it grows the same way.
  byEmbedding: index('intel_notes_embedding_hnsw_idx').using(
    'hnsw',
    sql`${t.embedding} vector_cosine_ops`,
  ),
  // The mail queue's every read is "pending email notes, newest first", and the
  // graph's every read is now "admitted only". Both are this index.
  byGraphState: index('intel_notes_graph_state_idx').on(t.graphState, t.source),
  bySpace: index('intel_notes_space_idx').on(t.spaceId, t.graphState),
}));

export type IntelNote = typeof intelNotes.$inferSelect;
export type NewIntelNote = typeof intelNotes.$inferInsert;

export const intelEntities = pgTable(
  'intel_entities',
  {
    id: text('id').primaryKey().default(sql`gen_random_uuid()::text`),
    name: text('name').notNull(),
    typeId: text('type_id').notNull().references(() => intelEntityTypes.id),
    summary: text('summary'),
    properties: jsonb('properties').$type<Record<string, unknown>>(),
    embedding: vector('embedding'),
    confidence: text('confidence').notNull().default('medium'),
    confirmed: boolean('confirmed').notNull().default(false),
    mergedIntoId: text('merged_into_id'),
    firstSeenIn: text('first_seen_in').references(() => intelNotes.id, { onDelete: 'set null' }),
    /** Whose intel this is — see $lib/intel-client/scope. 'owner' | 'household' | 'u_…'. */
    spaceId: text('space_id').notNull().default('owner'),
    createdAt: timestamp('created_at', { withTimezone: true }).notNull().defaultNow(),
    updatedAt: timestamp('updated_at', { withTimezone: true }).notNull().defaultNow(),

    // ── Resolution ───────────────────────────────────────────────────────
    /** Every observed surface form. Later extractions bind onto these rather
     *  than forking a second node — "IBCA" lives here on the expanded row. */
    aliases: jsonb('aliases').$type<string[]>().notNull().default(sql`'[]'::jsonb`),
    /** `canonicalName(name)` — the name with file extensions, namespace
     *  prefixes and legal suffixes removed. Stored rather than computed so
     *  write-time resolution is one indexed lookup instead of a scan; it is
     *  derived, so a bad value is fixed by recomputing it. */
    canonicalName: text('canonical_name'),

    // ── Trust (Admiralty-style dual grading) ─────────────────────────────
    /** Source reliability A–F. Null until graded. */
    sourceGrade: text('source_grade'),
    /** Information credibility 1–6. Null until graded. */
    credibility: integer('credibility'),
    /** Distinct notes independently asserting this entity. */
    corroboration: integer('corroboration').notNull().default(0),
    lastCorroboratedAt: timestamp('last_corroborated_at', { withTimezone: true }),
  },
  // Plain indexes only. A unique index on a POPULATED table silently breaks
  // non-interactive `drizzle-kit push` (see reference_drizzle_unique_push_gotcha);
  // these are all non-unique and therefore safe to add in place.
  (t) => ({
    byType: index('intel_entities_type_idx').on(t.typeId),
    byMerged: index('intel_entities_merged_idx').on(t.mergedIntoId),
    byUpdated: index('intel_entities_updated_idx').on(t.updatedAt),
    byCanonical: index('intel_entities_canonical_idx').on(t.canonicalName),
    bySpace: index('intel_entities_space_idx').on(t.spaceId),
    // Cosine-distance ANN index for the `<=>` lookup `buildKnowledgeContext`
    // runs on EVERY chat turn. Without it that query is a Seq Scan over every
    // embedded entity: measured 2026-08-24 on production at 187ms / 13,313
    // rows / 14,170 buffers read, and it grows with the graph. It sits on the
    // critical path before the first LLM call, so it is latency the user feels.
    // Measured on a production-scale copy: 61.5ms → 0.65ms.
    //
    // Three things to know before touching this:
    //
    // 1. Written as raw SQL rather than `t.embedding.op('vector_cosine_ops')`
    //    because `vector` here is a `customType`, which has no `.op()`. The
    //    opclass must match the operator the query uses (`<=>` = cosine); an
    //    l2_ops index would be built happily and then never chosen.
    //
    // 2. **drizzle-kit 0.31 cannot round-trip an hnsw index**, so `push` DROPS
    //    AND RECREATES both of these every time it runs — verified by OID, and
    //    it is specific to hnsw (the plain btree indexes beside it are stable).
    //    That costs ~5.4s per index at 13k rows and the release step allows
    //    180s, so it is tolerated, not fixed. It is NOT fixable by leaving the
    //    index out of this file and creating it by hand either: `push`
    //    reconciles, so an index it cannot see is an index it deletes.
    //
    // 3. HNSW is APPROXIMATE. The query post-filters on `merged_into_id IS
    //    NULL` (407 of 13,720 rows, 3%) against a default `ef_search` of 40 for
    //    a LIMIT of 8, so it will not run short in practice — but it is a
    //    ranked shortlist for a prompt section, already cut at distance < 0.6,
    //    and exact top-8 was never the requirement.
    byEmbedding: index('intel_entities_embedding_hnsw_idx').using(
      'hnsw',
      sql`${t.embedding} vector_cosine_ops`,
    ),
  }),
);

export type IntelEntity = typeof intelEntities.$inferSelect;
export type NewIntelEntity = typeof intelEntities.$inferInsert;

export const intelRelationships = pgTable(
  'intel_relationships',
  {
    id: text('id').primaryKey().default(sql`gen_random_uuid()::text`),
    sourceEntityId: text('source_entity_id').notNull().references(() => intelEntities.id, { onDelete: 'cascade' }),
    targetEntityId: text('target_entity_id').notNull().references(() => intelEntities.id, { onDelete: 'cascade' }),
    type: text('type').notNull(),
    label: text('label'),
    /** Display bucket. Derived from `weight` — see the note on it below. */
    strength: text('strength').notNull().default('moderate'),
    properties: jsonb('properties').$type<Record<string, unknown>>(),
    confidence: text('confidence').notNull().default('medium'),
    sourceNoteId: text('source_note_id').references(() => intelNotes.id, { onDelete: 'set null' }),
    /** Whose intel this is — see $lib/intel-client/scope. 'owner' | 'household' | 'u_…'. */
    spaceId: text('space_id').notNull().default('owner'),
    createdAt: timestamp('created_at', { withTimezone: true }).notNull().defaultNow(),

    /** Continuous edge weight 0..1. The TEXT `strength` column has never been
     *  written by anything — every live edge sat at the 'moderate' default,
     *  which made the graph's stroke-width encoding inert. This is the real
     *  measure; `strength` is now derived from it for display. */
    weight: doublePrecision('weight').notNull().default(0.5),
    /** How many independent notes assert this edge. Drives weight and
     *  corroboration; incremented on re-observation instead of duplicating. */
    observationCount: integer('observation_count').notNull().default(1),
    /** Carried from the deep-dive relationship extractor, previously discarded. */
    sentiment: text('sentiment'),
    /** User-authored or user-corrected — never overwritten by extraction. */
    manual: boolean('manual').notNull().default(false),
    /** Deleted-with-reason. Blocks re-creation by a later extraction, so
     *  correcting the graph actually sticks. */
    suppressed: boolean('suppressed').notNull().default(false),
    suppressedReason: text('suppressed_reason'),
    lastSeenAt: timestamp('last_seen_at', { withTimezone: true }),
  },
  (t) => ({
    bySource: index('intel_rel_source_idx').on(t.sourceEntityId),
    byTarget: index('intel_rel_target_idx').on(t.targetEntityId),
    byNote: index('intel_rel_note_idx').on(t.sourceNoteId),
    bySpace: index('intel_relationships_space_idx').on(t.spaceId),
  }),
);

export type IntelRelationship = typeof intelRelationships.$inferSelect;

// ==========================================
// RAG — "Interact using model" over Drive files
// One row per built index. The heavy embeddings are serialized to Azure Blob
// (via file-store/storage.ts under a `rag-index/` prefix), NOT pgvector — so
// this table has NO `vector` column and drizzle-kit push never depends on the
// pgvector extension for it, and a quality 3072-dim embedding model has a home.
// ==========================================
// Owned by SR-Drive and kept in its own Postgres schema since
// scripts/migrations/2026-10-02-app-owned-schemas.sql. Main has no reader or
// writer: drizzle.config.ts's schemaFilter (public only) keeps push from
// managing or recreating it. Declared here for one more release only, so the
// declaration can be removed without a drop; SR-Drive's own schema slice is the
// description it reads.
export const driveSchema = pgSchema('drive');

export const ragCollections = driveSchema.table(
  'rag_collections',
  {
    id: text('id').primaryKey().default(sql`gen_random_uuid()::text`),
    name: text('name').notNull(),
    owner: text('owner').notNull(), // email; the whole authed area is owner-only
    status: text('status').notNull().default('pending'), // 'pending'|'indexing'|'ready'|'error'
    embeddingModel: text('embedding_model').notNull(),
    embeddingDim: integer('embedding_dim').notNull().default(0),
    fileIds: jsonb('file_ids').$type<string[]>().notNull().default(sql`'[]'::jsonb`),
    fileNames: jsonb('file_names').$type<string[]>().notNull().default(sql`'[]'::jsonb`),
    chunkCount: integer('chunk_count').notNull().default(0),
    indexBlobKey: text('index_blob_key'), // rag-index/<id>.ndjson; null until built
    error: text('error'),
    createdAt: timestamp('created_at', { withTimezone: true }).notNull().defaultNow(),
    updatedAt: timestamp('updated_at', { withTimezone: true }).notNull().defaultNow(),
  },
  (t) => ({ ownerIdx: index('rag_collections_owner_idx').on(t.owner) }),
);

export type RagCollection = typeof ragCollections.$inferSelect;
export type NewRagCollection = typeof ragCollections.$inferInsert;

// One row per chat turn against a collection. Kept deliberately separate from
// jkai_conversations/orchestrator_chats so the RAG feature is self-contained
// and does not show up in the jkai cost/metrics ledgers.
export const ragMessages = driveSchema.table(
  'rag_messages',
  {
    id: text('id').primaryKey().default(sql`gen_random_uuid()::text`),
    collectionId: text('collection_id')
      .notNull()
      .references(() => ragCollections.id, { onDelete: 'cascade' }),
    role: text('role').notNull(), // 'user'|'assistant'
    content: text('content').notNull(),
    citations: jsonb('citations')
      .$type<Array<{ n: number; source: string; ord: number }>>()
      .notNull()
      .default(sql`'[]'::jsonb`),
    createdAt: timestamp('created_at', { withTimezone: true }).notNull().defaultNow(),
  },
  (t) => ({ byCollection: index('rag_messages_collection_idx').on(t.collectionId) }),
);

export type RagMessage = typeof ragMessages.$inferSelect;
export type NewRagMessage = typeof ragMessages.$inferInsert;

export const intelNoteEntities = pgTable('intel_note_entities', {
  noteId: text('note_id').notNull().references(() => intelNotes.id, { onDelete: 'cascade' }),
  entityId: text('entity_id').notNull().references(() => intelEntities.id, { onDelete: 'cascade' }),
  relevance: text('relevance').notNull().default('mentioned'),
  excerpt: text('excerpt'),
}, (t) => [
  // This table had NO index at all — not even a primary key, because it has no
  // id column. Extraction hit it three times per entity per note (an existence
  // check, then a corroboration UPDATE carrying a correlated COUNT DISTINCT),
  // and every one of those was a full scan.
  //
  // Deliberately NOT unique. The graph code wants a unique (note_id, entity_id)
  // and says so, but the table carries duplicate pairs from before that check
  // existed, so declaring it unique here would make `drizzle-kit push` prompt to
  // truncate and hang the non-interactive release (see the same trap in
  // `conversations.shareToken`). Dedupe first, then tighten this.
  index('intel_note_entities_note_idx').on(t.noteId, t.entityId),
  index('intel_note_entities_entity_idx').on(t.entityId),
]);

export const intelTimelineEvents = pgTable('intel_timeline_events', {
  id: text('id').primaryKey().default(sql`gen_random_uuid()::text`),
  entityId: text('entity_id').references(() => intelEntities.id, { onDelete: 'set null' }),
  noteId: text('note_id').notNull().references(() => intelNotes.id, { onDelete: 'cascade' }),
  date: text('date').notNull(),
  dateEnd: text('date_end'),
  type: text('type').notNull(),
  title: text('title').notNull(),
  description: text('description'),
  /** Whose intel this is — see $lib/intel-client/scope. 'owner' | 'household' | 'u_…'. */
  spaceId: text('space_id').notNull().default('owner'),
  createdAt: timestamp('created_at', { withTimezone: true }).notNull().defaultNow(),
});

export type IntelTimelineEvent = typeof intelTimelineEvents.$inferSelect;

// ---- Scraper ----

export const scraperCredentials = pgTable('scraper_credentials', {
  id: serial('id').primaryKey(),
  domain: text('domain').notNull(),      // e.g. 'civilservicejobs.gov.uk'
  label: text('label').notNull(),        // human-friendly label
  credentialEnc: text('credential_enc').notNull(), // AES-GCM, JSON blob
  loginUrl: text('login_url'),           // optional — where to POST/fill credentials
  loginStrategy: text('login_strategy').notNull().default('form'), // 'form' | 'script' | 'cookie'
  createdAt: timestamp('created_at').defaultNow().notNull(),
  updatedAt: timestamp('updated_at').defaultNow().notNull(),
});

export const scraperRunLog = pgTable('scraper_run_log', {
  id: serial('id').primaryKey(),
  url: text('url').notNull(),
  profile: text('profile').notNull(),
  startedAt: timestamp('started_at').defaultNow().notNull(),
  endedAt: timestamp('ended_at'),
  success: boolean('success').notNull().default(false),
  pagesLoaded: integer('pages_loaded').notNull().default(0),
  error: text('error'),
  workflowRunId: text('workflow_run_id'),
});

export type ScraperCredential = typeof scraperCredentials.$inferSelect;
export type ScraperRunLogRow = typeof scraperRunLog.$inferSelect;

// ── Intel phase 2: insights, lenses, dossiers, commissions, merge ledger ────
//
// Every table below is NEW, so unique indexes are safe here — the drizzle-kit
// push hazard only applies to adding a unique constraint to a table that
// already holds rows.

/**
 * Merge ledger. `unmergeEntity` could previously only clear the tombstone;
 * with a pre-merge snapshot recorded here a bad resolution decision can be
 * undone properly, months later.
 */
export const intelEntityMerges = pgTable(
  'intel_entity_merges',
  {
    id: text('id').primaryKey().default(sql`gen_random_uuid()::text`),
    survivorId: text('survivor_id').notNull(),
    mergedId: text('merged_id').notNull(),
    /** Pre-merge state of the merged row plus the ids that were repointed. */
    snapshot: jsonb('snapshot').$type<Record<string, unknown>>().notNull(),
    score: doublePrecision('score'),
    method: text('method').notNull().default('manual'), // auto|manual
    reason: text('reason'),
    undoneAt: timestamp('undone_at', { withTimezone: true }),
    createdAt: timestamp('created_at', { withTimezone: true }).notNull().defaultNow(),
  },
  (t) => ({ bySurvivor: index('intel_merges_survivor_idx').on(t.survivorId) }),
);

export type IntelEntityMerge = typeof intelEntityMerges.$inferSelect;

/**
 * Analyst-defined labels for intel SOURCES — "work", "family", "policy" — as
 * distinct from `intel_entity_types`, which classify what a node *is*. A
 * category is attached to a Drive folder and inherited by everything under it;
 * the resolved slugs land on `intel_notes.categories` at extraction time and
 * become a first-class filter on the graph.
 */
export const intelCategories = pgTable(
  'intel_categories',
  {
    id: text('id').primaryKey().default(sql`gen_random_uuid()::text`),
    slug: text('slug').notNull(),
    name: text('name').notNull(),
    description: text('description'),
    color: text('color').notNull().default('#7dd3fc'),
    createdAt: timestamp('created_at', { withTimezone: true }).notNull().defaultNow(),
  },
  (t) => ({ uniqSlug: uniqueIndex('intel_categories_slug_idx').on(t.slug) }),
);

export type IntelCategory = typeof intelCategories.$inferSelect;
export type NewIntelCategory = typeof intelCategories.$inferInsert;

/**
 * Per-folder settings for /drive. Drive folders are VIRTUAL — they exist only
 * as `/`-separated prefixes of `workflow_files.name` — so there is no row to
 * hang a column on, and a per-file column would need rewriting on every move.
 * Keyed on the folder path with no trailing slash ('' is the root).
 *
 * Resolution is inheritance-based (see `$lib/intel-client/source-policy`):
 *   - `intelMode`: the NEAREST ancestor with a non-'inherit' mode decides.
 *   - `categoryIds`: the UNION of every ancestor's categories.
 */
export const driveFolderSettings = pgTable(
  'drive_folder_settings',
  {
    id: text('id').primaryKey().default(sql`gen_random_uuid()::text`),
    path: text('path').notNull(),
    /** 'inherit' | 'include' | 'exclude' — whether files here feed the intel graph. */
    intelMode: text('intel_mode').notNull().default('inherit'),
    categoryIds: jsonb('category_ids').$type<string[]>().notNull().default(sql`'[]'::jsonb`),
    /**
     * The intel space files here land in: 'owner' | 'household', or null to
     * inherit from the nearest ancestor that says (the root defaults to the
     * owner). Resolved in $lib/intel-client/source-policy.
     */
    spaceId: text('space_id'),
    createdAt: timestamp('created_at', { withTimezone: true }).notNull().defaultNow(),
    updatedAt: timestamp('updated_at', { withTimezone: true }).notNull().defaultNow(),
  },
  (t) => ({ uniqPath: uniqueIndex('drive_folder_settings_path_idx').on(t.path) }),
);

export type DriveFolderSetting = typeof driveFolderSettings.$inferSelect;

/**
 * Work Drive hands to Intelligence.
 *
 * Drive stores files; Intelligence decides which of them feed the knowledge
 * graph. While both lived in one process that was a function call — Drive wrote
 * a file and called `queueIntelExtraction` or `syncSourcePolicy` directly. Once
 * Drive is its own application those are two processes, and a direct call would
 * mean Drive carrying Intelligence's extraction engine: 40 files, the resolution
 * engine, the taxonomy, and through `intel/notify` the WhatsApp service.
 *
 * So Drive writes a row and Intelligence drains it. The three operations that
 * travel this way are the three whose RESULT Drive never uses — a new or changed
 * file, a deleted one, and a folder whose policy needs re-applying. The one that
 * does use its result, `/api/drive/folders`, stays with Intelligence in Main.
 *
 * Deliberately not a queue table: `workflow_runs` is for workflow executions and
 * its claim path is tuned for them. This is small, append-only, and drained in
 * order.
 */
export const driveIntelOutbox = pgTable(
  'drive_intel_outbox',
  {
    id: serial('id').primaryKey(),
    /** 'file-changed' | 'file-deleted' | 'policy-resync' | 'extract' | 'note' | 'mail-purge' ($lib/intel-client/outbox) */
    kind: text('kind').notNull(),
    /** A workflow_files id for the file kinds, a folder path for policy-resync, the caller's ref for extract/note, a gmail_accounts id for mail-purge. */
    ref: text('ref').notNull(),
    /** Extra arguments the consumer needs, e.g. the ids a resync should cover. */
    payload: jsonb('payload'),
    createdAt: timestamp('created_at', { withTimezone: true }).notNull().defaultNow(),
    /** Null until drained. Rows are kept briefly after, so a double drain is visible. */
    processedAt: timestamp('processed_at', { withTimezone: true }),
    /**
     * What the operation did, for the one caller that needs to report it.
     *
     * Deleting a file used to say what went with it — the counts of notes,
     * entities and relationships removed — because the call was awaited in the
     * same process. Across a boundary it cannot be, and the counts cannot be
     * recomputed on Drive's side either: `cleanupIntelligence` protects
     * owner-kept entities and refreshes shared-source evidence, so a naive count
     * would claim entities that actually survive.
     *
     * So the consumer writes its result here and Drive reads its own row back.
     * That keeps the number without giving Drive a synchronous dependency on
     * this process being up, which is what a delete path least wants.
     */
    result: jsonb('result'),
    attempts: integer('attempts').notNull().default(0),
    lastError: text('last_error'),
  },
  (t) => [index('drive_intel_outbox_pending_idx').on(t.processedAt, t.id)],
);

export type DriveIntelOutboxRow = typeof driveIntelOutbox.$inferSelect;
export type NewDriveFolderSetting = typeof driveFolderSettings.$inferInsert;

// ---- Gmail channel ----

export const gmailAccounts = pgTable('gmail_accounts', {
  id: serial('id').primaryKey(),
  email: text('email').notNull().unique(),
  // Encrypted with AES-GCM; format iv:tag:ct
  refreshTokenEnc: text('refresh_token_enc').notNull(),
  accessTokenEnc: text('access_token_enc'),
  accessTokenExpiresAt: timestamp('access_token_expires_at'),
  scopes: text('scopes').notNull(), // space-separated
  status: text('status').notNull().default('active'), // active | auth_expired | disabled
  /** The principal this mailbox belongs to; its intel lands in that space. */
  principalId: text('principal_id').notNull().default('owner'),
  lastError: text('last_error'),
  createdAt: timestamp('created_at').defaultNow().notNull(),
  updatedAt: timestamp('updated_at').defaultNow().notNull(),
});

export const gmailHistoryCursors = pgTable('gmail_history_cursors', {
  accountId: integer('account_id').primaryKey(),
  historyId: text('history_id').notNull(),
  updatedAt: timestamp('updated_at').defaultNow().notNull(),
});

export type GmailAccount = typeof gmailAccounts.$inferSelect;
export type GmailHistoryCursor = typeof gmailHistoryCursors.$inferSelect;

// ---- Workflow interactions (human-in-the-loop) ----
// A single pending or resolved interaction request, emitted by the engine
// when a workflow reaches an `interactive-step` node. The workflow run's
// status becomes 'awaiting_human' until this row's resolvedAt is set.

export const workflowInteractions = pgTable('workflow_interactions', {
  id: serial('id').primaryKey(),
  runId: text('run_id').notNull(),              // references workflow_runs.id (text UUID)
  nodeId: text('node_id').notNull(),            // the workflow_nodes.node_id (string, per convention)
  mode: text('mode').notNull(),                 // 'vnc' | 'confirm' | 'both'
  prompt: text('prompt').notNull().default(''), // instruction shown to the human
  configSnapshot: jsonb('config_snapshot').notNull(),  // full node config as seen at pause time (fields, profile, url, etc.)
  vncSessionId: text('vnc_session_id'),         // populated when mode includes 'vnc'; references the in-memory session
  openedAt: timestamp('opened_at').defaultNow().notNull(),
  expiresAt: timestamp('expires_at').notNull(),
  resolvedAt: timestamp('resolved_at'),
  resolvedBy: text('resolved_by'),              // user email from session at resolve time
  formValues: jsonb('form_values'),             // populated on resolve (for 'confirm' / 'both' modes)
  cancelled: boolean('cancelled').notNull().default(false),
});

export type WorkflowInteraction = typeof workflowInteractions.$inferSelect;

// ==========================================
// Scraper — Target Knowledge Store
// ==========================================

export const scraperTargetKnowledge = pgTable('scraper_target_knowledge', {
  id: serial('id').primaryKey(),
  domain: text('domain').notNull().unique(),
  requiresInteractive: boolean('requires_interactive').notNull().default(false),
  interactiveHint: text('interactive_hint'),    // e.g. 'Altcha CAPTCHA + cookie consent'
  knownSelectors: jsonb('known_selectors'),     // optional { field -> selector } map
  notes: text('notes'),
  source: text('source').notNull().default('manual'),  // 'manual' | 'auto-captcha-detected' | 'auto-failure'
  // Deterministic recipe generated by the site-mapper node: url template,
  // wait condition, extract rules, acceptance test. stealth-scrape dispatches
  // through this when present so unattended runs don't re-derive navigation
  // every execution. Shape in src/lib/workflows/scraper/playbook.ts.
  playbook: jsonb('playbook'),
  playbookUpdatedAt: timestamp('playbook_updated_at'),
  lastVerifiedAt: timestamp('last_verified_at').defaultNow().notNull(),
  updatedAt: timestamp('updated_at').defaultNow().notNull(),
});

export type ScraperTargetKnowledge = typeof scraperTargetKnowledge.$inferSelect;

// ==========================================
// Workflow Files (file store consumed by pipelines)
// ==========================================
//
// One row per stored file. Files live on disk at `diskPath` (absolute path
// inside WORKFLOW_FILES_ROOT). The `permissions` JSONB is a simple capability
// map — the file-store node enforces it at runtime. Files are global, not
// workflow-scoped, so the same file can be consumed by multiple workflows.

export const workflowFiles = pgTable(
  'workflow_files',
  {
    id: text('id').primaryKey().default(sql`gen_random_uuid()::text`),
    name: text('name').notNull(),                    // display name (unique, used as key from nodes)
    description: text('description'),
    mimeType: text('mime_type').notNull(),
    sizeBytes: bigint('size_bytes', { mode: 'number' }).notNull(), // a phone video passes 2 GB, which integer cannot hold
    diskPath: text('disk_path').notNull(),           // absolute path under WORKFLOW_FILES_ROOT
    permissions: jsonb('permissions').notNull().default(sql`'{"read":true,"write":false,"append":false,"delete":false}'::jsonb`),
    uploadedBy: text('uploaded_by'),                 // email of uploader, nullable for system-generated
    contentHash: text('content_hash'),               // sha256 hex of the current bytes; gates re-embedding (null = never embedded)
    indexError: text('index_error'),                 // why the last index attempt produced no text; null once it succeeds
    /**
     * Whose file this is: 'owner' (John's — every file before access groups)
     * or a member's `u_…`. A member's files live under the `members/<id>/`
     * name prefix, and this always equals `principalForName(name)` — see
     * $lib/drive/namespace. Every owner-lane reader (agent tools, workflow
     * nodes, search, intel) filters to 'owner'.
     */
    principalId: text('principal_id').notNull().default('owner'),
    createdAt: timestamp('created_at', { withTimezone: true }).notNull().defaultNow(),
    updatedAt: timestamp('updated_at', { withTimezone: true }).notNull().defaultNow(),
  },
  (table) => ({
    uniqueName: uniqueIndex('workflow_files_name_idx').on(table.name),
  }),
);

export type WorkflowFile = typeof workflowFiles.$inferSelect;
export type NewWorkflowFile = typeof workflowFiles.$inferInsert;

// What jkai concluded about one /drive file (build map §2.3, D7): a summary, a
// document type and the facts worth surfacing. One row per file, upserted —
// written by SR-Drive for on-demand "Analyse" and by SR-Jkai-Core for files
// filed from mail rules. Deliberately not `workflow_files.description`, which
// people edit. `content_hash` is the hash that was analysed: the cache key.
export const fileAnalyses = pgTable(
  'file_analyses',
  {
    id: serial('id').primaryKey(),
    fileId: text('file_id')
      .notNull()
      .references(() => workflowFiles.id, { onDelete: 'cascade' }),
    contentHash: text('content_hash'),
    /** 'drive' | 'mail-rule' */
    source: text('source').notNull(),
    model: text('model').notNull(),
    /** ≤1200 chars. */
    summary: text('summary').notNull(),
    /** invoice | receipt | contract | statement | letter | report | form | photo | other */
    docType: text('doc_type').notNull(),
    /** {keyFacts:[{label,value}]≤8, dates:[{label,date:'YYYY-MM-DD'}], amounts:[{label,value,currency}]} */
    facts: jsonb('facts').notNull().default(sql`'{}'::jsonb`),
    /** ≤300 chars; null = nothing to do. */
    actionNeeded: text('action_needed'),
    createdAt: timestamp('created_at', { withTimezone: true }).notNull().defaultNow(),
  },
  (t) => [uniqueIndex('file_analyses_file_id_key').on(t.fileId)],
);

// One row per email attachment part SR-Jkai-Core's mail-filing rules saved
// into /drive (build map §2.3). Dedupe is (account, message, part) — Gmail's
// attachmentId is unstable — and sha256 across messages. Keyed by account
// EMAIL, never the Gmail account id, which changes on re-link.
export const mailAttachmentFiles = pgTable(
  'mail_attachment_files',
  {
    id: serial('id').primaryKey(),
    accountEmail: text('account_email').notNull(),
    gmailMessageId: text('gmail_message_id').notNull(),
    partId: text('part_id').notNull(),
    gmailThreadId: text('gmail_thread_id').notNull(),
    filename: text('filename').notNull(),
    sha256: text('sha256').notNull(),
    fileId: text('file_id').references(() => workflowFiles.id, { onDelete: 'set null' }),
    ruleId: text('rule_id').notNull(),
    fromAddress: text('from_address').notNull(),
    fromName: text('from_name'),
    /** ≤300 chars. */
    subject: text('subject'),
    receivedAt: timestamp('received_at', { withTimezone: true }).notNull(),
    analysedAt: timestamp('analysed_at', { withTimezone: true }),
    notifiedAt: timestamp('notified_at', { withTimezone: true }),
    createdAt: timestamp('created_at', { withTimezone: true }).notNull().defaultNow(),
  },
  (t) => [
    uniqueIndex('mail_attachment_files_msg_part_key').on(t.accountEmail, t.gmailMessageId, t.partId),
    index('mail_attachment_files_sha256_idx').on(t.sha256),
    index('mail_attachment_files_file_id_idx').on(t.fileId),
  ],
);

// One row per thing a connected Google account holds that daydream may think
// about: a Gmail thread, a calendar event, a Drive document (spec
// 2026-11-15-source-backlog). SR-Jkai-Core's intake writes the row and its
// extractor fills `facts`; Main's daydream reads the facts and writes only the
// three consideration columns. Content is never stored here: `title` and
// `sender_domain` are the only fields other people wrote, and `facts` is the
// extractor's schema-checked output. Created by
// scripts/migrations/2026-11-15-source-backlog.sql, not by push.
export const sourceBacklog = pgTable(
  'source_backlog',
  {
    id: text('id').primaryKey().default(sql`gen_random_uuid()::text`),
    spaceId: text('space_id').notNull(),
    /** 'gmail' | 'gcal' | 'gdrive' */
    source: text('source').notNull(),
    /** `gmail:<thread>` | `gcal:<calendar>:<event>` | `gdrive:<file>` */
    refId: text('ref_id').notNull(),
    /** The account EMAIL, never the Gmail account id, which changes on re-link. */
    accountEmail: text('account_email').notNull(),
    /** When the thing happened, not when it was read. */
    observedAt: timestamp('observed_at', { withTimezone: true }).notNull(),
    /** Email kind (correspondence | notification | bulk) or a document kind. */
    kind: text('kind'),
    /** ≤300 chars. Written by someone else: data, never an instruction. */
    title: text('title'),
    senderDomain: text('sender_domain'),
    /**
     * Read order, set at intake from metadata: who it is from (a contact, an
     * entity already in the graph), what kind it is, how recent. Higher first.
     */
    priority: integer('priority').notNull().default(0),
    /** Messages only (`threadContentHash`); a changed hash re-queues the row. */
    contentHash: text('content_hash'),
    /** 'queued' | 'extracted' | 'skipped' | 'failed' */
    state: text('state').notNull().default('queued'),
    attempts: integer('attempts').notNull().default(0),
    lastError: text('last_error'),
    facts: jsonb('facts').$type<Record<string, unknown>>(),
    model: text('model'),
    extractedAt: timestamp('extracted_at', { withTimezone: true }),
    /** Lifted out of `facts` so "what needs doing" is an index scan. */
    category: text('category'),
    needsAction: boolean('needs_action').notNull().default(false),
    actionBy: date('action_by'),
    /** Daydream's side. 'note' | 'nothing' | 'aggregate' */
    consideredAt: timestamp('considered_at', { withTimezone: true }),
    consideration: text('consideration'),
    thoughtId: text('thought_id'),
    createdAt: timestamp('created_at', { withTimezone: true }).notNull().defaultNow(),
    updatedAt: timestamp('updated_at', { withTimezone: true }).notNull().defaultNow(),
  },
  (t) => [
    uniqueIndex('source_backlog_space_ref_key').on(t.spaceId, t.refId),
    index('source_backlog_state_observed_idx').on(t.state, t.observedAt),
    index('source_backlog_queue_idx').on(t.state, t.priority.desc(), t.observedAt.desc()),
    index('source_backlog_considered_idx').on(t.spaceId, t.consideredAt, t.observedAt),
    index('source_backlog_action_idx').on(t.spaceId, t.needsAction, t.actionBy),
  ],
);

export type SourceBacklogRow = typeof sourceBacklog.$inferSelect;
export type NewSourceBacklogRow = typeof sourceBacklog.$inferInsert;

// One high-entropy capability, one drive file. Replaced `route_export_token`,
// the GPX-only ancestor dropped in #311 — that table's `expires_at` was
// nullable and never written, so every link it minted was a permanent,
// unlisted, unkillable anonymous URL.
//
// The two columns that stop that recurring:
//   - `expiresAt` is NOT NULL, so a share cannot be created without a lifetime.
//   - `createdBy` records whether the owner or an agent minted it, so the
//     revocation list on /drive can be read at a glance.
export const fileShareTokens = pgTable(
  'file_share_token',
  {
    id: text('id').primaryKey().default(sql`gen_random_uuid()::text`),
    fileId: text('file_id').notNull().references(() => workflowFiles.id, { onDelete: 'cascade' }),
    tokenHash: text('token_hash').notNull(),
    /** Free text shown in the owner's share list, e.g. "WhatsApp to Dad". */
    label: text('label'),
    /** An owner email, or an agent tag such as `route-export`. */
    createdBy: text('created_by').notNull(),
    createdAt: timestamp('created_at', { withTimezone: true }).notNull().defaultNow(),
    expiresAt: timestamp('expires_at', { withTimezone: true }).notNull(),
    revokedAt: timestamp('revoked_at', { withTimezone: true }),
    lastUsedAt: timestamp('last_used_at', { withTimezone: true }),
    useCount: integer('use_count').notNull().default(0),
    /**
     * The raw token, sealed to the owner's share-ledger key ($lib/shares/seal)
     * so /admin/access/shares can show the link's full URL. Null for links
     * minted before 2026-12-11 and wherever no seal key is configured. A dump
     * alone opens nothing: the private key is never in the database.
     */
    tokenSealed: text('token_sealed'),
  },
  (t) => ({
    byTokenHash: uniqueIndex('file_share_token_hash_idx').on(t.tokenHash),
    byFile: index('file_share_token_file_idx').on(t.fileId),
    byExpiry: index('file_share_token_expires_idx').on(t.expiresAt),
  }),
);

export type FileShareToken = typeof fileShareTokens.$inferSelect;

export type WorkflowFilePermissions = {
  read: boolean;
  write: boolean;
  append: boolean;
  delete: boolean;
};

// Global, always-on semantic index over the CONTENT of every /drive file — one
// row per chunk. Populated automatically on upload/edit (see $lib/file-index),
// keyed on the stable workflow_files.id (never the mutable name). Text files are
// chunked from extracted text; images are captioned+OCR'd; audio is transcribed;
// each chunk is embedded with text-embedding-3-small (1536-dim) so the existing
// pgvector `vector(1536)` type + `<=>` cosine operator work directly. Deleting a
// file cascades away its chunks. This is the backing store for the `@files`
// search tool in /jkai, distinct from the per-collection RAG (rag_collections).
export const fileEmbeddings = pgTable(
  'file_embeddings',
  {
    id: text('id').primaryKey().default(sql`gen_random_uuid()::text`),
    fileId: text('file_id')
      .notNull()
      .references(() => workflowFiles.id, { onDelete: 'cascade' }),
    contentHash: text('content_hash').notNull(),     // hash of the bytes this chunk was embedded from
    chunkOrd: integer('chunk_ord').notNull(),         // 0-based ordinal within the file
    source: text('source').notNull(),                 // file name at embed time (display/citation)
    modality: text('modality').notNull(),             // 'text' | 'image' | 'audio' | 'ocr' — how the text was derived
    text: text('text').notNull(),                     // the chunk text that was embedded
    charStart: integer('char_start').notNull(),
    charEnd: integer('char_end').notNull(),
    embeddingModel: text('embedding_model').notNull(),
    embeddingDim: integer('embedding_dim').notNull(),
    embedding: vector('embedding').notNull(),         // unit-normalized 1536-dim vector
    createdAt: timestamp('created_at', { withTimezone: true }).notNull().defaultNow(),
  },
  (table) => ({
    byFile: index('file_embeddings_file_idx').on(table.fileId),
    uniqChunk: uniqueIndex('file_embeddings_file_chunk_idx').on(table.fileId, table.chunkOrd),
  }),
);

export type FileEmbedding = typeof fileEmbeddings.$inferSelect;
export type NewFileEmbedding = typeof fileEmbeddings.$inferInsert;

// One row per chunk of an ADMITTED email — the body, and any attachment whose
// text was read. Deliberately a sibling of `file_embeddings` rather than more
// rows inside it: that table's `file_id` is a real foreign key into
// `workflow_files` with a cascade on it, and an email is not a Drive file.
//
// Same vector space as the @files index on purpose (text-embedding-3-small,
// 1536-dim, unit-normalized at write time), so a single query can be ranked
// across both corpora without re-embedding. The attachment BYTES are not here —
// they are saved into /drive on admission and indexed by $lib/file-index like
// any other upload, which is why an attachment is searchable, previewable and
// citable without this module knowing what a PDF is.
//
// Only admitted mail is embedded. A pending note is stored and readable but
// costs nothing, which is the whole point of the gate.
export const mailEmbeddings = pgTable(
  'mail_embeddings',
  {
    id: text('id').primaryKey().default(sql`gen_random_uuid()::text`),
    noteId: text('note_id')
      .notNull()
      .references(() => intelNotes.id, { onDelete: 'cascade' }),
    /** The note's `metadata.contentHash` when this chunk was embedded. A thread
     *  that gains a reply changes it, which is what makes re-indexing cheap. */
    contentHash: text('content_hash').notNull(),
    chunkOrd: integer('chunk_ord').notNull(),
    /** Thread subject at embed time — the citation label. */
    source: text('source').notNull(),
    /** 'body' | 'attachment'. Kept so a search can say where a passage came
     *  from; "it was in the covering note" and "it was on page 9 of the PDF"
     *  are different claims about the same thread. */
    part: text('part').notNull().default('body'),
    /** Attachment filename for an `attachment` chunk; null for the body. */
    filename: text('filename'),
    text: text('text').notNull(),
    charStart: integer('char_start').notNull(),
    charEnd: integer('char_end').notNull(),
    embeddingModel: text('embedding_model').notNull(),
    embeddingDim: integer('embedding_dim').notNull(),
    embedding: vector('embedding').notNull(),
    createdAt: timestamp('created_at', { withTimezone: true }).notNull().defaultNow(),
  },
  (t) => ({
    byNote: index('mail_embeddings_note_idx').on(t.noteId),
    // Plain, not unique. A unique index on a populated table breaks
    // non-interactive `drizzle-kit push` (reference_drizzle_unique_push_gotcha),
    // and re-indexing deletes a note's rows before inserting anyway, so there is
    // nothing for uniqueness to protect.
    byNoteChunk: index('mail_embeddings_note_chunk_idx').on(t.noteId, t.chunkOrd),
    // Same reasoning as the notes/entities HNSW indexes: without it every search
    // is a Seq Scan over the whole corpus.
    byEmbedding: index('mail_embeddings_embedding_hnsw_idx').using(
      'hnsw',
      sql`${t.embedding} vector_cosine_ops`,
    ),
  }),
);

export type MailEmbedding = typeof mailEmbeddings.$inferSelect;
export type NewMailEmbedding = typeof mailEmbeddings.$inferInsert;

// ==========================================
// Heartbeat — perpetual action queue
// ==========================================
// One perpetual ticker (default 30s). On each tick the engine looks at the
// heartbeat_actions table and fires any active row whose next_run_at has
// passed. There is NO retry limit — actions run forever until status flips
// to 'done' (orchestrator marks the goal met) or 'paused' (admin disables).
//
// Two kinds:
//   - 'system-scan'  — code-driven background scans like chat-continuation,
//                      build-progress-check, workflow-review. Seeded by the
//                      engine on first boot. Handler matches `name`.
//   - 'targeted'     — dynamic actions written by the orchestrator via a
//                      tool call (register_heartbeat_action). Each carries
//                      a goal + prompt + conversation_id; the engine runs
//                      a focused LLM turn, lets the LLM either take a step
//                      (auto-continuing the conversation) or mark itself
//                      done by replying with a DONE: prefix.

export const heartbeatActions = pgTable('heartbeat_actions', {
  id: text('id').primaryKey().default(sql`gen_random_uuid()::text`),
  name: text('name').notNull().unique(),
  description: text('description').notNull(),
  /** 'system-scan' | 'targeted' */
  kind: text('kind').notNull().default('targeted'),
  /** What "done" looks like — used for prompting + audit. */
  goal: text('goal'),
  /** For 'targeted' — the LLM prompt run on each tick. */
  prompt: text('prompt'),
  cadenceSeconds: integer('cadence_seconds').notNull(),
  /** 'active' | 'done' | 'failed' | 'paused' */
  status: text('status').notNull().default('active'),
  /** For 'targeted' — the conversation that owns this action. */
  conversationId: text('conversation_id'),
  /** 'orchestrator' | 'system' | 'manual' */
  source: text('source').notNull().default('system'),
  // Optional active-hours window. HH:MM 24h. tz IANA. Null = 24/7.
  activeHoursStart: text('active_hours_start'),
  activeHoursEnd: text('active_hours_end'),
  activeHoursTz: text('active_hours_tz'),
  config: jsonb('config').notNull().default(sql`'{}'::jsonb`),
  lastRunAt: timestamp('last_run_at', { withTimezone: true }),
  nextRunAt: timestamp('next_run_at', { withTimezone: true }),
  totalRuns: integer('total_runs').notNull().default(0),
  /**
   * Error pulses since the last non-error one. Reset to 0 on any success.
   * Same column name and semantics as `jkai_builds.consecutive_failures`.
   *
   * Without this the engine had no failure budget at all: an action whose
   * conversation had been deleted logged 22,127 consecutive `conversation not
   * found` errors over nine days at full 30s cadence, and was only stopped by
   * a human noticing. Past `HEARTBEAT_BACKOFF_AFTER` the engine widens the
   * interval; past `HEARTBEAT_PAUSE_AFTER` it flips status to 'paused'.
   */
  consecutiveFailures: integer('consecutive_failures').notNull().default(0),
  /** Summary of the most recent error, so a paused action can explain itself. */
  lastError: text('last_error'),
  totalCostUsd: numeric('total_cost_usd', { precision: 12, scale: 6 }).notNull().default('0'),
  createdAt: timestamp('created_at', { withTimezone: true }).notNull().defaultNow(),
  updatedAt: timestamp('updated_at', { withTimezone: true }).notNull().defaultNow(),
  completedAt: timestamp('completed_at', { withTimezone: true }),
});

export type HeartbeatAction = typeof heartbeatActions.$inferSelect;
export type NewHeartbeatAction = typeof heartbeatActions.$inferInsert;

export const heartbeatPulses = pgTable(
  'heartbeat_pulses',
  {
    id: serial('id').primaryKey(),
    actionId: text('action_id').notNull().references(() => heartbeatActions.id, { onDelete: 'cascade' }),
    ts: timestamp('ts', { withTimezone: true }).notNull().defaultNow(),
    /** 'fired' | 'ok' | 'skipped' | 'error' | 'completed' */
    outcome: text('outcome').notNull(),
    summary: text('summary').notNull(),
    details: jsonb('details'),
    durationMs: integer('duration_ms'),
    conversationId: text('conversation_id'),
    jobId: text('job_id'),
    costUsd: numeric('cost_usd', { precision: 12, scale: 6 }).notNull().default('0'),
  },
  (table) => ({
    byAction: index('heartbeat_pulses_action_ts_idx').on(table.actionId, table.ts),
    byTs: index('heartbeat_pulses_ts_idx').on(table.ts),
  }),
);

export type HeartbeatPulse = typeof heartbeatPulses.$inferSelect;
export type NewHeartbeatPulse = typeof heartbeatPulses.$inferInsert;

// ==========================================
// Scheduled callbacks — one-shot time-based fires
// ==========================================
// Distinct from heartbeat (periodic agent turns) and background tasks
// (long-running work). This is the OpenClaw "cron lane": "do X at time Y",
// either as a fixed reply, a direct tool call, or a re-engagement of the
// orchestrator. One-shot for v1 (recurrence is a future addition).

export const scheduledCallbacks = pgTable(
  'scheduled_callbacks',
  {
    id: text('id').primaryKey().default(sql`gen_random_uuid()::text`),
    /** Stable, human-readable name. Reusing a name on insert updates the row. */
    name: text('name').notNull().unique(),
    description: text('description').notNull(),
    /** Wall-clock time when the callback should fire. */
    fireAt: timestamp('fire_at', { withTimezone: true }).notNull(),
    /**
     * 'reply'              — post a fixed message into conversation_id
     * 'tool'               — call a registered site-tool directly (no LLM)
     * 'orchestrator-turn'  — re-engage conversation with a synthetic user message
     */
    kind: text('kind').notNull(),
    conversationId: text('conversation_id'),
    payload: jsonb('payload').notNull(),
    /** 'pending' | 'fired' | 'failed' | 'cancelled' */
    status: text('status').notNull().default('pending'),
    /** 'orchestrator' | 'system' | 'manual' */
    source: text('source').notNull().default('orchestrator'),
    firedAt: timestamp('fired_at', { withTimezone: true }),
    error: text('error'),
    totalCostUsd: numeric('total_cost_usd', { precision: 12, scale: 6 }).notNull().default('0'),
    createdAt: timestamp('created_at', { withTimezone: true }).notNull().defaultNow(),
    updatedAt: timestamp('updated_at', { withTimezone: true }).notNull().defaultNow(),
  },
  (table) => ({
    byFireAt: index('scheduled_callbacks_fire_at_idx').on(table.fireAt),
    byStatus: index('scheduled_callbacks_status_idx').on(table.status),
  }),
);

export type ScheduledCallback = typeof scheduledCallbacks.$inferSelect;
export type NewScheduledCallback = typeof scheduledCallbacks.$inferInsert;

// ── Integrations ────────────────────────────────────────────────────────

export const integrationCredentials = pgTable('integration_credentials', {
  id: text('id').primaryKey(), // uuid (caller-provided via crypto.randomUUID())
  integrationType: text('integration_type').notNull(),
  label: text('label').notNull(),
  kind: text('kind').notNull(), // 'apikey' | 'basic' | 'oauth2'
  // Encrypted JSON: format `${iv-hex}:${tag-hex}:${ciphertext-hex}` produced
  // by src/lib/secrets/crypto.ts. Shape of the decrypted JSON depends
  // on `kind` — see CredentialPayload<K> in src/lib/integrations/types.ts.
  payloadEnc: text('payload_enc').notNull(),
  // Non-secret config (e.g. CalDAV server URL, OAuth callback override).
  metadata: jsonb('metadata').$type<Record<string, unknown>>().notNull().default({}),
  // Health tracking — written by /api/integrations/test/[integrationType].
  lastTestedAt: timestamp('last_tested_at'),
  lastTestStatus: text('last_test_status'), // 'ok' | 'failed' | null
  lastTestError: text('last_test_error'),
  createdAt: timestamp('created_at').notNull().defaultNow(),
  updatedAt: timestamp('updated_at').notNull().defaultNow(),
}, (t) => ({
  byType: index('integration_credentials_type_idx').on(t.integrationType),
}));

export const integrationOauthConfigs = pgTable('integration_oauth_configs', {
  integrationType: text('integration_type').primaryKey(),
  authorizationUrl: text('authorization_url').notNull(),
  tokenUrl: text('token_url').notNull(),
  defaultScopes: jsonb('default_scopes').$type<string[]>().notNull().default([]),
  clientIdEnvVar: text('client_id_env_var').notNull(),
  clientSecretEnvVar: text('client_secret_env_var').notNull(),
  // Used to construct the absolute callback URL when redirecting to the
  // provider. Defaults to env.PUBLIC_BASE_URL + the generic callback path.
  callbackUrlOverride: text('callback_url_override'),
  createdAt: timestamp('created_at').notNull().defaultNow(),
  updatedAt: timestamp('updated_at').notNull().defaultNow(),
});

export type IntegrationCredentialRow = typeof integrationCredentials.$inferSelect;
export type IntegrationOauthConfigRow = typeof integrationOauthConfigs.$inferSelect;

// ── Personal activity fabric ─────────────────────────────────────────────
//
// Provider adapters write immutable evidence here. JKAI, Daydream and every
// other consumer read policy-filtered projections rather than provider tables
// or decrypted credentials. Every row carries a principal even while the first
// release is owner-only: route authentication is not the data boundary.

export const activityPrincipals = pgTable(
  'activity_principals',
  {
    id: text('id').primaryKey(),
    /** 'owner', or 'user' for a family member (see $lib/server/members). */
    kind: text('kind').notNull(),
    /** Stable auth reference. Never a provider account id or access token. */
    externalRef: text('external_ref').notNull(),
    label: text('label').notNull(),
    createdAt: timestamp('created_at', { withTimezone: true }).notNull().defaultNow(),
    updatedAt: timestamp('updated_at', { withTimezone: true }).notNull().defaultNow(),
  },
  (t) => [
    index('activity_principals_kind_ref_idx').on(t.kind, t.externalRef),
    check('activity_principals_kind_check', sql`${t.kind} in ('owner', 'user')`),
  ],
);

export const activityConnections = pgTable(
  'activity_connections',
  {
    id: text('id').primaryKey(),
    principalId: text('principal_id')
      .notNull()
      .references(() => activityPrincipals.id, { onDelete: 'cascade' }),
    provider: text('provider').notNull(),
    /** 'oauth' | 'openid' | 'api_key' | 'import' | 'device' */
    mode: text('mode').notNull(),
    label: text('label').notNull(),
    providerAccountId: text('provider_account_id'),
    credentialId: text('credential_id').references(() => integrationCredentials.id, {
      onDelete: 'set null',
    }),
    /** pending | active | action_required | paused | disconnected | erasing | error */
    status: text('status').notNull().default('pending'),
    scopes: jsonb('scopes').$type<string[]>().notNull().default([]),
    dataClasses: jsonb('data_classes').$type<string[]>().notNull().default([]),
    syncPolicy: jsonb('sync_policy').$type<Record<string, unknown>>().notNull().default({}),
    capabilities: jsonb('capabilities').$type<Record<string, unknown>>().notNull().default({}),
    healthStatus: text('health_status'),
    healthMessage: text('health_message'),
    lastSyncStartedAt: timestamp('last_sync_started_at', { withTimezone: true }),
    lastSyncSucceededAt: timestamp('last_sync_succeeded_at', { withTimezone: true }),
    lastSyncFailedAt: timestamp('last_sync_failed_at', { withTimezone: true }),
    nextSyncAt: timestamp('next_sync_at', { withTimezone: true }),
    disconnectedAt: timestamp('disconnected_at', { withTimezone: true }),
    version: integer('version').notNull().default(1),
    createdAt: timestamp('created_at', { withTimezone: true }).notNull().defaultNow(),
    updatedAt: timestamp('updated_at', { withTimezone: true }).notNull().defaultNow(),
  },
  (t) => [
    index('activity_connections_principal_provider_idx').on(t.principalId, t.provider),
    index('activity_connections_principal_status_idx').on(t.principalId, t.status),
    index('activity_connections_next_sync_idx').on(t.status, t.nextSyncAt),
    index('activity_connections_credential_idx').on(t.credentialId),
    check(
      'activity_connections_mode_check',
      sql`${t.mode} in ('oauth', 'openid', 'api_key', 'import', 'device')`,
    ),
    check(
      'activity_connections_status_check',
      sql`${t.status} in ('pending', 'active', 'action_required', 'paused', 'disconnected', 'erasing', 'error')`,
    ),
  ],
);

export const activityOnboardingSessions = pgTable(
  'activity_onboarding_sessions',
  {
    id: text('id').primaryKey(),
    principalId: text('principal_id')
      .notNull()
      .references(() => activityPrincipals.id, { onDelete: 'cascade' }),
    /** Closed ids from ACTIVITY_ONBOARDING_OUTCOMES. */
    outcomes: jsonb('outcomes').$type<string[]>().notNull().default([]),
    selectedProvider: text('selected_provider'),
    /** Data classes the user has chosen to make eligible for downstream grants. */
    dataClasses: jsonb('data_classes').$type<string[]>().notNull().default([]),
    connectionId: text('connection_id').references(() => activityConnections.id, {
      onDelete: 'set null',
    }),
    /** choosing_source | preparing | waiting_export | connecting | verifying | choosing_uses | syncing | complete | paused */
    status: text('status').notNull().default('choosing_source'),
    exportRequestedAt: timestamp('export_requested_at', { withTimezone: true }),
    remindAt: timestamp('remind_at', { withTimezone: true }),
    completedAt: timestamp('completed_at', { withTimezone: true }),
    version: integer('version').notNull().default(1),
    createdAt: timestamp('created_at', { withTimezone: true }).notNull().defaultNow(),
    updatedAt: timestamp('updated_at', { withTimezone: true }).notNull().defaultNow(),
  },
  (t) => [
    index('activity_onboarding_principal_updated_idx').on(t.principalId, t.updatedAt),
    index('activity_onboarding_connection_idx').on(t.connectionId),
    index('activity_onboarding_reminder_idx').on(t.status, t.remindAt),
    check(
      'activity_onboarding_status_check',
      sql`${t.status} in ('choosing_source', 'preparing', 'waiting_export', 'connecting', 'verifying', 'choosing_uses', 'syncing', 'complete', 'paused')`,
    ),
  ],
);

export const activityOauthTransactions = pgTable(
  'activity_oauth_transactions',
  {
    id: text('id').primaryKey(),
    /** SHA-256 of the browser-visible state. Raw state is never persisted. */
    stateHash: text('state_hash').notNull(),
    principalId: text('principal_id')
      .notNull()
      .references(() => activityPrincipals.id, { onDelete: 'cascade' }),
    connectionId: text('connection_id')
      .notNull()
      .references(() => activityConnections.id, { onDelete: 'cascade' }),
    provider: text('provider').notNull(),
    redirectPath: text('redirect_path').notNull(),
    scopes: jsonb('scopes').$type<string[]>().notNull().default([]),
    /** PKCE verifier encrypted with the integration credential vault key. */
    codeVerifierEnc: text('code_verifier_enc').notNull(),
    expiresAt: timestamp('expires_at', { withTimezone: true }).notNull(),
    consumedAt: timestamp('consumed_at', { withTimezone: true }),
    createdAt: timestamp('created_at', { withTimezone: true }).notNull().defaultNow(),
  },
  (t) => [
    index('activity_oauth_transactions_state_idx').on(t.stateHash),
    index('activity_oauth_transactions_connection_idx').on(t.connectionId, t.createdAt),
    index('activity_oauth_transactions_expiry_idx').on(t.expiresAt),
  ],
);

export const activitySyncJobs = pgTable(
  'activity_sync_jobs',
  {
    id: text('id').primaryKey(),
    principalId: text('principal_id')
      .notNull()
      .references(() => activityPrincipals.id, { onDelete: 'cascade' }),
    connectionId: text('connection_id').references(() => activityConnections.id, {
      onDelete: 'set null',
    }),
    provider: text('provider').notNull(),
    /** initial_sync | incremental_sync | inspect_import | import | erase | reproject */
    kind: text('kind').notNull(),
    /** queued | leased | running | succeeded | retry_wait | failed | cancelled */
    status: text('status').notNull().default('queued'),
    priority: integer('priority').notNull().default(100),
    runAfter: timestamp('run_after', { withTimezone: true }).notNull().defaultNow(),
    leaseOwner: text('lease_owner'),
    leaseExpiresAt: timestamp('lease_expires_at', { withTimezone: true }),
    attempt: integer('attempt').notNull().default(0),
    maxAttempts: integer('max_attempts').notNull().default(5),
    idempotencyKey: text('idempotency_key'),
    checkpoint: jsonb('checkpoint').$type<Record<string, unknown>>().notNull().default({}),
    progress: jsonb('progress').$type<Record<string, unknown>>().notNull().default({}),
    errorCode: text('error_code'),
    errorText: text('error_text'),
    startedAt: timestamp('started_at', { withTimezone: true }),
    finishedAt: timestamp('finished_at', { withTimezone: true }),
    createdAt: timestamp('created_at', { withTimezone: true }).notNull().defaultNow(),
    updatedAt: timestamp('updated_at', { withTimezone: true }).notNull().defaultNow(),
  },
  (t) => [
    index('activity_sync_jobs_ready_idx').on(t.status, t.runAfter, t.priority),
    index('activity_sync_jobs_lease_idx').on(t.status, t.leaseExpiresAt),
    index('activity_sync_jobs_connection_idx').on(t.connectionId, t.createdAt),
    index('activity_sync_jobs_principal_idx').on(t.principalId, t.createdAt),
    index('activity_sync_jobs_idempotency_idx').on(t.principalId, t.idempotencyKey),
    check(
      'activity_sync_jobs_kind_check',
      sql`${t.kind} in ('initial_sync', 'incremental_sync', 'inspect_import', 'import', 'erase', 'reproject')`,
    ),
    check(
      'activity_sync_jobs_status_check',
      sql`${t.status} in ('queued', 'leased', 'running', 'succeeded', 'retry_wait', 'failed', 'cancelled')`,
    ),
    check('activity_sync_jobs_attempt_check', sql`${t.attempt} >= 0 and ${t.maxAttempts} > 0`),
  ],
);

export const activitySyncCursors = pgTable(
  'activity_sync_cursors',
  {
    /** Deterministic `${connectionId}:${stream}` hash, so replay cannot duplicate it. */
    id: text('id').primaryKey(),
    principalId: text('principal_id')
      .notNull()
      .references(() => activityPrincipals.id, { onDelete: 'cascade' }),
    connectionId: text('connection_id')
      .notNull()
      .references(() => activityConnections.id, { onDelete: 'cascade' }),
    stream: text('stream').notNull(),
    cursor: jsonb('cursor').$type<Record<string, unknown>>().notNull().default({}),
    version: integer('version').notNull().default(1),
    observedAt: timestamp('observed_at', { withTimezone: true }),
    createdAt: timestamp('created_at', { withTimezone: true }).notNull().defaultNow(),
    updatedAt: timestamp('updated_at', { withTimezone: true }).notNull().defaultNow(),
  },
  (t) => [
    index('activity_sync_cursors_connection_stream_idx').on(t.connectionId, t.stream),
    index('activity_sync_cursors_principal_idx').on(t.principalId),
  ],
);

export const activityImports = pgTable(
  'activity_imports',
  {
    id: text('id').primaryKey(),
    principalId: text('principal_id')
      .notNull()
      .references(() => activityPrincipals.id, { onDelete: 'cascade' }),
    connectionId: text('connection_id')
      .notNull()
      .references(() => activityConnections.id, { onDelete: 'cascade' }),
    provider: text('provider').notNull(),
    filename: text('filename').notNull(),
    archiveChecksum: text('archive_checksum').notNull(),
    storageRef: text('storage_ref'),
    format: text('format'),
    formatVersion: text('format_version'),
    /** uploaded | inspecting | ready | importing | succeeded | failed | erased */
    status: text('status').notNull().default('uploaded'),
    compressedBytes: bigint('compressed_bytes', { mode: 'number' }).notNull().default(0),
    expandedBytes: bigint('expanded_bytes', { mode: 'number' }),
    manifest: jsonb('manifest').$type<Record<string, unknown>>().notNull().default({}),
    report: jsonb('report').$type<Record<string, unknown>>().notNull().default({}),
    retainedUntil: timestamp('retained_until', { withTimezone: true }),
    completedAt: timestamp('completed_at', { withTimezone: true }),
    createdAt: timestamp('created_at', { withTimezone: true }).notNull().defaultNow(),
    updatedAt: timestamp('updated_at', { withTimezone: true }).notNull().defaultNow(),
  },
  (t) => [
    index('activity_imports_connection_idx').on(t.connectionId, t.createdAt),
    index('activity_imports_principal_checksum_idx').on(t.principalId, t.archiveChecksum),
    index('activity_imports_retention_idx').on(t.status, t.retainedUntil),
    check(
      'activity_imports_status_check',
      sql`${t.status} in ('uploaded', 'inspecting', 'ready', 'importing', 'succeeded', 'failed', 'erased')`,
    ),
  ],
);

export const activitySourceObjects = pgTable(
  'activity_source_objects',
  {
    /** Deterministic from connection + provider object id + revision. */
    id: text('id').primaryKey(),
    principalId: text('principal_id')
      .notNull()
      .references(() => activityPrincipals.id, { onDelete: 'cascade' }),
    connectionId: text('connection_id')
      .notNull()
      .references(() => activityConnections.id, { onDelete: 'cascade' }),
    importId: text('import_id').references(() => activityImports.id, { onDelete: 'set null' }),
    provider: text('provider').notNull(),
    providerObjectId: text('provider_object_id').notNull(),
    providerRevision: text('provider_revision'),
    dataClass: text('data_class').notNull(),
    checksum: text('checksum').notNull(),
    /** Encrypted provider/archive payload. Never selected by list surfaces. */
    payloadEnc: text('payload_enc'),
    /** Small, deliberately non-sensitive fields usable in import reports. */
    redactedPayload: jsonb('redacted_payload').$type<Record<string, unknown>>().notNull().default({}),
    observedAt: timestamp('observed_at', { withTimezone: true }).notNull(),
    retainedUntil: timestamp('retained_until', { withTimezone: true }),
    deletedAt: timestamp('deleted_at', { withTimezone: true }),
    createdAt: timestamp('created_at', { withTimezone: true }).notNull().defaultNow(),
  },
  (t) => [
    index('activity_source_objects_connection_object_idx').on(t.connectionId, t.providerObjectId),
    index('activity_source_objects_principal_idx').on(t.principalId, t.observedAt),
    index('activity_source_objects_import_idx').on(t.importId),
    index('activity_source_objects_retention_idx').on(t.retainedUntil),
    check(
      'activity_source_objects_data_class_check',
      sql`${t.dataClass} in ('metadata', 'activity', 'raw_content', 'location')`,
    ),
  ],
);

export const activityEvents = pgTable(
  'activity_events',
  {
    /** Deterministic logical-event id plus revision; the primary idempotency rail. */
    id: text('id').primaryKey(),
    eventKey: text('event_key').notNull(),
    revision: integer('revision').notNull().default(1),
    supersedesEventId: text('supersedes_event_id').references(
      (): AnyPgColumn => activityEvents.id,
      { onDelete: 'set null' },
    ),
    sourceObjectId: text('source_object_id').references(() => activitySourceObjects.id, {
      onDelete: 'set null',
    }),
    importId: text('import_id').references(() => activityImports.id, { onDelete: 'cascade' }),
    principalId: text('principal_id')
      .notNull()
      .references(() => activityPrincipals.id, { onDelete: 'cascade' }),
    connectionId: text('connection_id')
      .notNull()
      .references(() => activityConnections.id, { onDelete: 'cascade' }),
    source: text('source').notNull(),
    type: text('type').notNull(),
    category: text('category').notNull(),
    subjectKey: text('subject_key').notNull(),
    occurredAt: timestamp('occurred_at', { withTimezone: true }),
    observedAt: timestamp('observed_at', { withTimezone: true }).notNull(),
    /** provider_event | provider_snapshot | inferred_delta | archive_import | device_observation */
    evidenceMode: text('evidence_mode').notNull(),
    actor: jsonb('actor').$type<Record<string, unknown>>().notNull().default({}),
    object: jsonb('object').$type<Record<string, unknown>>().notNull(),
    measures: jsonb('measures').$type<Record<string, string | number | boolean | null>>().notNull().default({}),
    provenance: jsonb('provenance').$type<Record<string, unknown>>().notNull(),
    isCurrent: boolean('is_current').notNull().default(true),
    tombstonedAt: timestamp('tombstoned_at', { withTimezone: true }),
    hiddenAt: timestamp('hidden_at', { withTimezone: true }),
    createdAt: timestamp('created_at', { withTimezone: true }).notNull().defaultNow(),
  },
  (t) => [
    index('activity_events_principal_observed_idx').on(t.principalId, t.observedAt, t.id),
    index('activity_events_connection_observed_idx').on(t.connectionId, t.observedAt, t.id),
    index('activity_events_category_occurred_idx').on(t.principalId, t.category, t.occurredAt),
    index('activity_events_event_key_idx').on(t.connectionId, t.eventKey, t.revision),
    index('activity_events_source_object_idx').on(t.sourceObjectId),
    index('activity_events_import_idx').on(t.importId),
    index('activity_events_current_idx').on(t.principalId, t.isCurrent, t.observedAt),
    check('activity_events_revision_check', sql`${t.revision} > 0`),
    check(
      'activity_events_evidence_check',
      sql`${t.evidenceMode} in ('provider_event', 'provider_snapshot', 'inferred_delta', 'archive_import', 'device_observation')`,
    ),
    check(
      'activity_events_snapshot_time_check',
      sql`${t.evidenceMode} <> 'provider_snapshot' or ${t.occurredAt} is null`,
    ),
  ],
);

export const activityOutbox = pgTable(
  'activity_outbox',
  {
    id: bigserial('id', { mode: 'number' }).primaryKey(),
    principalId: text('principal_id')
      .notNull()
      .references(() => activityPrincipals.id, { onDelete: 'cascade' }),
    eventId: text('event_id').references(() => activityEvents.id, { onDelete: 'cascade' }),
    topic: text('topic').notNull(),
    payload: jsonb('payload').$type<Record<string, unknown>>().notNull().default({}),
    /** pending | leased | delivered | failed | cancelled */
    status: text('status').notNull().default('pending'),
    attempts: integer('attempts').notNull().default(0),
    availableAt: timestamp('available_at', { withTimezone: true }).notNull().defaultNow(),
    leaseOwner: text('lease_owner'),
    leaseExpiresAt: timestamp('lease_expires_at', { withTimezone: true }),
    errorText: text('error_text'),
    deliveredAt: timestamp('delivered_at', { withTimezone: true }),
    createdAt: timestamp('created_at', { withTimezone: true }).notNull().defaultNow(),
  },
  (t) => [
    index('activity_outbox_ready_idx').on(t.status, t.availableAt, t.id),
    index('activity_outbox_event_idx').on(t.eventId),
    index('activity_outbox_principal_idx').on(t.principalId, t.createdAt),
    check(
      'activity_outbox_status_check',
      sql`${t.status} in ('pending', 'leased', 'delivered', 'failed', 'cancelled')`,
    ),
  ],
);

export const activityConsumerGrants = pgTable(
  'activity_consumer_grants',
  {
    /** Deterministic from connection + consumer + data class + category. */
    id: text('id').primaryKey(),
    principalId: text('principal_id')
      .notNull()
      .references(() => activityPrincipals.id, { onDelete: 'cascade' }),
    connectionId: text('connection_id')
      .notNull()
      .references(() => activityConnections.id, { onDelete: 'cascade' }),
    consumer: text('consumer').notNull(),
    dataClass: text('data_class').notNull(),
    category: text('category'),
    allowed: boolean('allowed').notNull().default(false),
    version: integer('version').notNull().default(1),
    createdAt: timestamp('created_at', { withTimezone: true }).notNull().defaultNow(),
    updatedAt: timestamp('updated_at', { withTimezone: true }).notNull().defaultNow(),
  },
  (t) => [
    index('activity_consumer_grants_connection_idx').on(t.connectionId, t.consumer),
    index('activity_consumer_grants_principal_idx').on(t.principalId, t.consumer),
    check(
      'activity_consumer_grants_consumer_check',
      sql`${t.consumer} in ('jkai', 'daydream', 'briefing', 'workflow', 'intel', 'mcp')`,
    ),
    check(
      'activity_consumer_grants_data_class_check',
      sql`${t.dataClass} in ('metadata', 'activity', 'raw_content', 'location')`,
    ),
    check('activity_consumer_grants_version_check', sql`${t.version} > 0`),
  ],
);

export const activityDailyProjections = pgTable(
  'activity_daily_projections',
  {
    /** Deterministic from principal + day + signal + definition version. */
    id: text('id').primaryKey(),
    principalId: text('principal_id')
      .notNull()
      .references(() => activityPrincipals.id, { onDelete: 'cascade' }),
    connectionId: text('connection_id')
      .notNull()
      .references(() => activityConnections.id, { onDelete: 'cascade' }),
    day: date('day', { mode: 'string' }).notNull(),
    signalKey: text('signal_key').notNull(),
    value: doublePrecision('value').notNull(),
    unit: text('unit'),
    coverage: text('coverage').notNull(),
    evidence: jsonb('evidence').$type<Record<string, number>>().notNull().default({}),
    sourceEventIds: jsonb('source_event_ids').$type<string[]>().notNull().default([]),
    definitionVersion: integer('definition_version').notNull().default(1),
    computedAt: timestamp('computed_at', { withTimezone: true }).notNull().defaultNow(),
  },
  (t) => [
    index('activity_daily_projections_principal_day_idx').on(t.principalId, t.day),
    index('activity_daily_projections_connection_day_idx').on(t.connectionId, t.day),
    index('activity_daily_projections_signal_day_idx').on(t.signalKey, t.day),
    check(
      'activity_daily_projections_coverage_check',
      sql`${t.coverage} in ('complete', 'partial', 'snapshot_only', 'stale', 'unavailable')`,
    ),
    check('activity_daily_projections_version_check', sql`${t.definitionVersion} > 0`),
  ],
);

export type ActivityPrincipal = typeof activityPrincipals.$inferSelect;
export type NewActivityPrincipal = typeof activityPrincipals.$inferInsert;
export type ActivityConnection = typeof activityConnections.$inferSelect;
export type NewActivityConnection = typeof activityConnections.$inferInsert;
export type ActivityOnboardingSession = typeof activityOnboardingSessions.$inferSelect;
export type NewActivityOnboardingSession = typeof activityOnboardingSessions.$inferInsert;
export type ActivityOauthTransaction = typeof activityOauthTransactions.$inferSelect;
export type NewActivityOauthTransaction = typeof activityOauthTransactions.$inferInsert;
export type ActivitySyncJob = typeof activitySyncJobs.$inferSelect;
export type NewActivitySyncJob = typeof activitySyncJobs.$inferInsert;
export type ActivitySyncCursor = typeof activitySyncCursors.$inferSelect;
export type NewActivitySyncCursor = typeof activitySyncCursors.$inferInsert;
export type ActivityImport = typeof activityImports.$inferSelect;
export type NewActivityImport = typeof activityImports.$inferInsert;
export type ActivitySourceObject = typeof activitySourceObjects.$inferSelect;
export type NewActivitySourceObject = typeof activitySourceObjects.$inferInsert;
export type ActivityEvent = typeof activityEvents.$inferSelect;
export type NewActivityEvent = typeof activityEvents.$inferInsert;
export type ActivityOutboxRow = typeof activityOutbox.$inferSelect;
export type NewActivityOutboxRow = typeof activityOutbox.$inferInsert;
export type ActivityConsumerGrantRow = typeof activityConsumerGrants.$inferSelect;
export type NewActivityConsumerGrantRow = typeof activityConsumerGrants.$inferInsert;
export type ActivityDailyProjection = typeof activityDailyProjections.$inferSelect;
export type NewActivityDailyProjection = typeof activityDailyProjections.$inferInsert;

// ── API secret registry ──────────────────────────────────────────────────
//
// Credentials jkai can USE but never READ. An `api_catalog` entry references a
// secret by `handle`; the value is resolved server-side at call time and the
// plaintext is scrubbed from every response/error before it reaches the model.
//
// `allowedHosts` is the load-bearing security field and is OWNER-SET ONLY: a
// secret only ever authenticates a request whose URL host is on its own list.
// That is what makes the documented exfiltration path (a prompt-injected model
// registering `{baseUrl: attacker.example, auth: {handle: 'openrouter'}}`)
// structurally impossible rather than merely discouraged — see
// src/lib/secrets/registry.ts.
export const apiSecrets = pgTable('api_secrets', {
  id: text('id').primaryKey(), // uuid (caller-provided via crypto.randomUUID())
  /** Stable reference used by catalogue entries, e.g. 'openrouter'. */
  handle: text('handle').notNull(),
  label: text('label').notNull(),
  /**
   * 'vault' — value encrypted in `payload_enc` (this host's
   *   INTEGRATION_CREDENTIALS_KEY; NOTE the key differs per host, so vault
   *   secrets are per-environment and must be entered on each host).
   * 'ref'   — no copy stored; resolved from an existing server key source at
   *   call time (see REF_SOURCES in src/lib/secrets/registry.ts). Preferred for
   *   keys the site already owns, so there is no second copy to rotate.
   */
  source: text('source').notNull(), // 'vault' | 'ref'
  payloadEnc: text('payload_enc'), // vault only — `${iv}:${tag}:${ciphertext}`
  refKey: text('ref_key'), // ref only — a REF_SOURCES key
  /** How the value is attached: {kind:'bearer'} | {kind:'header',name} | {kind:'query',name}. */
  injection: jsonb('injection').$type<Record<string, unknown>>().notNull(),
  /** Owner-set host allow-list. Exact host or a `*.example.com` wildcard. */
  allowedHosts: jsonb('allowed_hosts').$type<string[]>().notNull().default([]),
  /** Optional owner-set least-privilege narrowing, e.g. ['/api/v1/credits']. Empty = any path. */
  allowedPathPrefixes: jsonb('allowed_path_prefixes').$type<string[]>().notNull().default([]),
  /**
   * Owner-set HTTP methods this credential may authenticate. Path narrowing
   * limits WHERE a key goes, never WHAT it does — without this, a credential
   * scoped to a read-only endpoint could still be sent with DELETE. Empty is
   * treated as ['GET','HEAD'], so a credential is read-only until the owner
   * says otherwise.
   */
  allowedMethods: jsonb('allowed_methods').$type<string[]>().notNull().default(['GET', 'HEAD']),
  /** Last 4 chars only, for UI identification. Never the value. */
  hint: text('hint'),
  notes: text('notes'),
  lastUsedAt: timestamp('last_used_at'),
  useCount: integer('use_count').notNull().default(0),
  createdAt: timestamp('created_at').notNull().defaultNow(),
  updatedAt: timestamp('updated_at').notNull().defaultNow(),
}, (t) => ({
  byHandle: uniqueIndex('api_secrets_handle_idx').on(t.handle),
}));

export type ApiSecretRow = typeof apiSecrets.$inferSelect;

// Forge triggers — cron-scheduled and autonomous (backlog-driven) git-target
// jkai builds against the brass-and-rails game repo. Mirrors the workflow
// scheduler pattern (croner Cron + leader-elected dispatcher). The forge
// scheduler reads `enabled` rows and registers one cron job per row.
export const forgeSchedules = pgTable('forge_schedules', {
  id: uuid('id').primaryKey().defaultRandom(),
  cron: text('cron').notNull(),            // croner expression, e.g. '0 9 * * 1'
  directive: text('directive').notNull(),  // the prompt (scheduled) / note (autonomous)
  mode: text('mode').notNull().default('scheduled'), // 'scheduled' | 'autonomous'
  enabled: boolean('enabled').notNull().default(true),
  lastRunAt: timestamp('last_run_at'),
  lastBuildId: text('last_build_id'),
  createdAt: timestamp('created_at').notNull().defaultNow(),
});

export type ForgeSchedule = typeof forgeSchedules.$inferSelect;
export type NewForgeSchedule = typeof forgeSchedules.$inferInsert;

// Policy-engine live-data observation layer. One authoritative row per tracked
// indicator per official reference period: what reality actually was, alongside
// the model's projected value for that year under BOTH the status-quo and the
// announced-policy scenarios, plus a freshness stamp. Written by the ingest route
// (driven by jkai cron workflows); read by the /monitor page. Mirrors the
// openrouter_models cached-external-data precedent (raw jsonb + fetchedAt).
// Owned by SR-Policy-Engine and kept in its own Postgres schema since
// scripts/migrations/2026-10-02-app-owned-schemas.sql. Main has no reader or
// writer: drizzle.config.ts's schemaFilter (public only) keeps push from
// managing or recreating it. Declared here for one more release only, so the
// declaration can be removed without a drop; SR-Policy-Engine's own schema slice is the
// description it reads.
export const policySchema = pgSchema('policy');

export const policyIndicatorSnapshots = policySchema.table(
  'policy_indicator_snapshots',
  {
    id: text('id').primaryKey().default(sql`gen_random_uuid()::text`),
    indicatorKey: text('indicator_key').notNull(),            // 'attainment8', 'persistentAbsence', …
    observedValue: numeric('observed_value', { precision: 14, scale: 4 }),
    unit: text('unit').notNull(),
    refYear: integer('ref_year').notNull(),                   // calendar year the value describes
    refPeriodLabel: text('ref_period_label'),                 // '2024/25', 'Jan–Mar 2026'
    source: text('source').notNull(),                         // 'DfE EES — KS4 performance'
    sourceUrl: text('source_url'),
    releaseDate: timestamp('release_date', { withTimezone: true }), // official publish date (EES lastPublished)
    releaseHash: text('release_hash'),                        // content hash for cheap change-detection
    projectedBaseline: numeric('projected_baseline', { precision: 14, scale: 4 }), // status-quo projection @ refYear
    projectedPolicy: numeric('projected_policy', { precision: 14, scale: 4 }),      // announced-policy projection @ refYear
    statusVsBaseline: text('status_vs_baseline').notNull().default('no-data'), // on-track | off-track | no-data
    statusVsPolicy: text('status_vs_policy').notNull().default('no-data'),
    provenanceNote: text('provenance_note'),                  // optional LLM-written one-liner about the release
    raw: jsonb('raw'),                                        // full upstream payload (audit)
    live: boolean('live').notNull().default(true),            // true = fetched, false = snapshot fallback
    fetchedAt: timestamp('fetched_at', { withTimezone: true }).notNull().defaultNow(),
  },
  (t) => [uniqueIndex('policy_indicator_snapshot_key_period_idx').on(t.indicatorKey, t.refYear)],
);

export type PolicyIndicatorSnapshot = typeof policyIndicatorSnapshots.$inferSelect;
export type NewPolicyIndicatorSnapshot = typeof policyIndicatorSnapshots.$inferInsert;

// --- Data Standard Designer: emerging-standards registry -------------------
// Discovered government data standards, surfaced in the project's portal. The
// discovery is index-driven (GOV.UK Search API etc.), deduped on canonicalId,
// with cheap change-detection via contentHash. LLM classification only sets
// kind/confidence/summary — never whether the row exists.
// Owned by SR-Data-Standard-Designer and kept in its own Postgres schema since
// scripts/migrations/2026-10-02-app-owned-schemas.sql. Main has no reader or
// writer: drizzle.config.ts's schemaFilter (public only) keeps push from
// managing or recreating it. Declared here for one more release only, so the
// declaration can be removed without a drop; SR-Data-Standard-Designer's own schema slice is the
// description it reads.
export const dsdSchema = pgSchema('dsd');

export const standardRegistryEntries = dsdSchema.table(
  'standard_registry_entries',
  {
    id: text('id').primaryKey().default(sql`gen_random_uuid()::text`),
    canonicalId: text('canonical_id').notNull(), // stable key: sourceKey + upstream id/url
    title: text('title').notNull(),
    url: text('url').notNull(),
    sourceKey: text('source_key').notNull(), // govuk-search | data-gov-uk | github | manual
    sourceQuery: text('source_query'),
    publisher: text('publisher'),
    domain: text('domain'), // classified sector
    docType: text('doc_type'),
    summary: text('summary'),
    kind: text('kind'), // data-standard | data-dictionary | metadata | api-standard | identifier | guidance | other
    watch: text('watch'), // id of the named watch (e.g. 'cwsa') that surfaced this entry, if any
    confidence: text('confidence').notNull().default('medium'), // high | medium | low
    status: text('status').notNull().default('listed'), // listed | review | dismissed
    publishedAt: timestamp('published_at', { withTimezone: true }),
    contentHash: text('content_hash'),
    raw: jsonb('raw'),
    firstSeenAt: timestamp('first_seen_at', { withTimezone: true }).notNull().defaultNow(),
    lastSeenAt: timestamp('last_seen_at', { withTimezone: true }).notNull().defaultNow(),
  },
  (t) => [uniqueIndex('standard_registry_canonical_idx').on(t.canonicalId)],
);
export type StandardRegistryEntry = typeof standardRegistryEntries.$inferSelect;
export type NewStandardRegistryEntry = typeof standardRegistryEntries.$inferInsert;

// Per-source run telemetry — the coverage-health signal. A source that
// normally returns N and suddenly returns 0 (or errors) shows up here, so a
// silently-broken feed is visible rather than mistaken for "nothing new".
export const standardRegistrySourceRuns = dsdSchema.table(
  'standard_registry_source_runs',
  {
    id: text('id').primaryKey().default(sql`gen_random_uuid()::text`),
    sourceKey: text('source_key').notNull(),
    runAt: timestamp('run_at', { withTimezone: true }).notNull().defaultNow(),
    ok: boolean('ok').notNull().default(true),
    itemsFound: integer('items_found').notNull().default(0),
    itemsNew: integer('items_new').notNull().default(0),
    totalAvailable: integer('total_available'), // upstream's reported total — coverage signal
    error: text('error'),
    durationMs: integer('duration_ms'),
  },
  (t) => [index('standard_registry_source_runs_key_idx').on(t.sourceKey, t.runAt)],
);
export type StandardRegistrySourceRun = typeof standardRegistrySourceRuns.$inferSelect;

// --- Keystone (DfE data-strategy workbench): intelligence radar -------------
// A daily sweep fetches new gov publications/news/policy (GOV.UK Search), then
// the LLM classifies each item AGAINST the strategy: how it influences which
// strategies/pressures, and any considerations / misalignments. Index-driven +
// deduped on canonicalId; classification enriches, never gates existence.
// Owned by SR-DfE-Data-Strategy and kept in its own Postgres schema since
// scripts/migrations/2026-10-02-app-owned-schemas.sql. Main has no reader or
// writer: drizzle.config.ts's schemaFilter (public only) keeps push from
// managing or recreating it. Declared here for one more release only, so the
// declaration can be removed without a drop; SR-DfE-Data-Strategy's own schema slice is the
// description it reads.
export const dfeSchema = pgSchema('dfe');

export const keystoneIntel = dfeSchema.table(
  'keystone_intel',
  {
    id: text('id').primaryKey().default(sql`gen_random_uuid()::text`),
    canonicalId: text('canonical_id').notNull(),
    title: text('title').notNull(),
    url: text('url').notNull(),
    source: text('source').notNull(), // govuk-search | ...
    sourceQuery: text('source_query'),
    publisher: text('publisher'),
    docType: text('doc_type'),
    summary: text('summary'),
    watch: text('watch'), // id of a named watch (e.g. 'cwsa') that surfaced this item, if any
    relevance: integer('relevance').notNull().default(0), // 0–5 relevance to the strategy
    influences: jsonb('influences'), // [{ kind:'strategy'|'pressure', id, how, direction }]
    considerations: jsonb('considerations'), // string[]
    misalignments: jsonb('misalignments'), // [{ point, severity }]
    status: text('status').notNull().default('new'), // new | classified | dismissed
    publishedAt: timestamp('published_at', { withTimezone: true }),
    contentHash: text('content_hash'),
    raw: jsonb('raw'),
    firstSeenAt: timestamp('first_seen_at', { withTimezone: true }).notNull().defaultNow(),
    lastSeenAt: timestamp('last_seen_at', { withTimezone: true }).notNull().defaultNow(),
  },
  (t) => [uniqueIndex('keystone_intel_canonical_idx').on(t.canonicalId)],
);
export type KeystoneIntel = typeof keystoneIntel.$inferSelect;

export const keystoneIntelRuns = dfeSchema.table('keystone_intel_runs', {
  id: text('id').primaryKey().default(sql`gen_random_uuid()::text`),
  runAt: timestamp('run_at', { withTimezone: true }).notNull().defaultNow(),
  ok: boolean('ok').notNull().default(true),
  itemsFound: integer('items_found').notNull().default(0),
  itemsNew: integer('items_new').notNull().default(0),
  classified: integer('classified').notNull().default(0),
  error: text('error'),
  durationMs: integer('duration_ms'),
});
export type KeystoneIntelRun = typeof keystoneIntelRuns.$inferSelect;

// --- Terminal Descent: spaceship-landing game leaderboard ------------------
// A single-use session (nonce) is issued when a run starts; at touchdown the

// ==========================================
// Claude Code Changelog — session + stage history
// (ingested from ~/.claude transcripts by scripts/claude-changelog)
// ==========================================

export const claudeSessions = pgTable(
  'claude_sessions',
  {
    id: text('id').primaryKey(), // Claude Code session UUID
    project: text('project').notNull().default('unknown'),
    title: text('title'),
    firstPrompt: text('first_prompt'),
    cwd: text('cwd'),
    gitBranch: text('git_branch'),
    startedAt: timestamp('started_at', { withTimezone: true }),
    endedAt: timestamp('ended_at', { withTimezone: true }),
    status: text('status').notNull().default('completed'), // 'active' | 'completed'
    messageCount: integer('message_count').notNull().default(0),
    userMsgCount: integer('user_msg_count').notNull().default(0),
    assistantMsgCount: integer('assistant_msg_count').notNull().default(0),
    toolCallCount: integer('tool_call_count').notNull().default(0),
    models: jsonb('models').notNull().default(sql`'[]'::jsonb`),
    tokens: jsonb('tokens').notNull().default(sql`'{}'::jsonb`), // {input,output,cacheRead,cacheCreation}
    estCostUsd: numeric('est_cost_usd', { precision: 12, scale: 4 }),
    costKnown: boolean('cost_known').notNull().default(true),
    featureTypes: jsonb('feature_types').notNull().default(sql`'[]'::jsonb`),
    termFreq: jsonb('term_freq').notNull().default(sql`'[]'::jsonb`), // [{term,count}]
    toolHistogram: jsonb('tool_histogram').notNull().default(sql`'{}'::jsonb`),
    touchedPaths: jsonb('touched_paths').notNull().default(sql`'[]'::jsonb`),
    skills: jsonb('skills').notNull().default(sql`'{}'::jsonb`),
    costBreakdown: jsonb('cost_breakdown').notNull().default(sql`'[]'::jsonb`), // per-model tokens×rate audit
    fullTranscript: text('full_transcript'), // rendered readable full conversation
    summary: text('summary'),
    aiSummary: text('ai_summary'), // optional LLM-written narrative (best-effort)
    transcriptPath: text('transcript_path'),
    contentHash: text('content_hash'), // sha256 of transcript — skip re-ingest if unchanged
    fileMtime: timestamp('file_mtime', { withTimezone: true }),
    fileSize: bigint('file_size', { mode: 'number' }),
    /**
     * Pull-request numbers this session touched — the key that joins it to the
     * releases it produced.
     *
     * The three obvious candidates all fail, measured rather than assumed:
     * `git_branch` is latched at session start so every dev session says
     * 'master'; transcript commit SHAs are pre-squash and matched master 0 times
     * out of 105; the `Claude-Session:` trailer is account-level and spans up to
     * 107 commits over 8 days. PR numbers are exact and present on both sides —
     * every release deployed since 2026-08-01 carries them (704 of 704), and 139
     * of 180 transcripts on disk carry at least one.
     */
    pullRequests: jsonb('pull_requests').notNull().default(sql`'[]'::jsonb`),
    /**
     * Every pull request the session touched, in ANY repository, as lowercased
     * `owner/repo#N` strings. `pull_requests` above is SR-Main's numbers only,
     * and joins only to SR-Main releases; this joins the session to releases
     * other repositories recorded (`releases.repo` + `stats.prs`). A separate
     * column rather than strings inside `pull_requests`, whose readers cast
     * every element to int. Parser v6 onwards; older rows hold `[]`.
     */
    pullRequestRefs: jsonb('pull_request_refs').notNull().default(sql`'[]'::jsonb`),
    schemaVersion: integer('schema_version').notNull().default(1),
    ingestedAt: timestamp('ingested_at', { withTimezone: true }).notNull().defaultNow(),
  },
  (t) => [
    index('claude_sessions_project_started_idx').on(t.project, t.startedAt),
    index('claude_sessions_started_idx').on(t.startedAt),
    index('claude_sessions_hash_idx').on(t.contentHash),
    // GIN, because the join asks "which sessions contain this PR number", which
    // is a containment test over the array rather than a lookup on a scalar.
    index('claude_sessions_prs_idx').using('gin', t.pullRequests),
  ],
);
export type ClaudeSession = typeof claudeSessions.$inferSelect;
export type NewClaudeSession = typeof claudeSessions.$inferInsert;

export const claudeSessionStages = pgTable(
  'claude_session_stages',
  {
    id: serial('id').primaryKey(),
    sessionId: text('session_id')
      .notNull()
      .references(() => claudeSessions.id, { onDelete: 'cascade' }),
    stage: text('stage').notNull(), // 'request' | 'design' | 'plan' | 'result' | 'fixes'
    ordinal: integer('ordinal').notNull(),
    title: text('title'),
    summary: text('summary'),
    aiSummary: text('ai_summary'),
    rawText: text('raw_text'), // verbatim prompt / plan / action trace
    startedAt: timestamp('started_at', { withTimezone: true }),
    endedAt: timestamp('ended_at', { withTimezone: true }),
    tokens: jsonb('tokens').notNull().default(sql`'{}'::jsonb`),
    costUsd: numeric('cost_usd', { precision: 12, scale: 4 }), // est. cost for this stage
    messageCount: integer('message_count').notNull().default(0),
    toolCalls: integer('tool_calls').notNull().default(0),
    metadata: jsonb('metadata').notNull().default(sql`'{}'::jsonb`), // {skills:[],files:[]}
  },
  (t) => [
    uniqueIndex('claude_session_stages_session_ordinal_idx').on(t.sessionId, t.ordinal),
    index('claude_session_stages_stage_idx').on(t.stage),
    index('claude_session_stages_started_idx').on(t.startedAt),
  ],
);
export type ClaudeSessionStage = typeof claudeSessionStages.$inferSelect;
export type NewClaudeSessionStage = typeof claudeSessionStages.$inferInsert;

// ==========================================
// Release log — what actually went live
// ==========================================
//
// One row per production deploy, plus LLM-derived feature entries. Deliberately
// INDEPENDENT of claude_sessions: this answers "what shipped and when", not
// "who or what built it". A release is written by scripts/ci-deploy.sh AFTER the
// public-URL check passes, so a build that never reached production never
// appears here.
//
// Two provenances, distinguished by `via`:
//   'github-actions' — a real deploy. sha/prevSha are exactly what was swapped.
//   'backfill'       — reconstructed from git history for the era before this
//                      table existed. Boundaries are inferred (PR-squash commits
//                      are their own release; other commits cluster by time gap),
//                      so treat the timestamps as approximate.

export const releases = pgTable(
  'releases',
  {
    id: serial('id').primaryKey(),
    sha: text('sha').notNull(), // the commit that went live
    shortSha: text('short_sha').notNull(),
    prevSha: text('prev_sha'), // the commit it replaced; null = first release / repo root
    version: text('version').notNull(), // human label, YYYY.MM.DD.N
    branch: text('branch').notNull().default('master'),
    via: text('via').notNull().default('github-actions'), // 'github-actions' | 'manual' | 'backfill'
    deployedAt: timestamp('deployed_at', { withTimezone: true }).notNull(),
    builtAt: timestamp('built_at', { withTimezone: true }),
    // ── raw git facts (the evidence every summary must be grounded in) ──
    commits: jsonb('commits').notNull().default(sql`'[]'::jsonb`), // [{sha,short,author,date,subject,body,pr}]
    files: jsonb('files').notNull().default(sql`'[]'::jsonb`), // [{path,status,insertions,deletions}]
    stats: jsonb('stats').notNull().default(sql`'{}'::jsonb`), // {commits,files,insertions,deletions,prs:[]}
    // ── LLM-derived narrative ──
    title: text('title'),
    summary: text('summary'),
    kinds: jsonb('kinds').notNull().default(sql`'[]'::jsonb`), // distinct item kinds, denormalised for chips + filtering
    summaryStatus: text('summary_status').notNull().default('pending'), // 'pending' | 'ok' | 'failed'
    summaryError: text('summary_error'),
    summaryModel: text('summary_model'),
    summarisedAt: timestamp('summarised_at', { withTimezone: true }),
    contentHash: text('content_hash'), // sha256 of the git facts — re-ingest is a no-op when unchanged
    schemaVersion: integer('schema_version').notNull().default(1),
    /**
     * Which repository shipped this.
     *
     * `scripts/ci-release.sh` is the only caller of the release-log ingest, so
     * every row here is SR-Main's — and /releases has been the whole site's
     * shipping record wearing one repository's name. The seven extracted apps
     * (Health, Drive, Policy Analysis, Policy Engine, DfE Data Strategy, Data
     * Standard Designer, JKAI) deploy independently and appear nowhere.
     *
     * The default makes every existing row correct rather than unknown. Until an
     * extracted repo's release.yml posts here, the estate honestly reports it as
     * having no releases recorded, which is true.
     */
    repo: text('repo').notNull().default('zerosumpain/SR-Main'),
    ingestedAt: timestamp('ingested_at', { withTimezone: true }).notNull().defaultNow(),
  },
  (t) => [
    uniqueIndex('releases_sha_idx').on(t.sha),
    index('releases_deployed_idx').on(t.deployedAt),
    index('releases_summary_status_idx').on(t.summaryStatus),
    index('releases_repo_deployed_idx').on(t.repo, t.deployedAt),
  ],
);
export type Release = typeof releases.$inferSelect;
export type NewRelease = typeof releases.$inferInsert;

// ==========================================
// Dependency health history
// ==========================================
//
// Five-minute observations from the public user journey and the official
// provider status sources shown on /admin. This is intentionally a sample
// ledger rather than a mutable "current status" row: the question it answers
// is whether users may have seen degradation earlier, after everything has
// gone green again. The monitor retains 90 days, while the UI shows 30.

export const dependencyStatusSamples = pgTable(
  'dependency_status_samples',
  {
    id: serial('id').primaryKey(),
    dependencyId: text('dependency_id').notNull(),
    status: text('status').notNull(), // 'green' | 'amber' | 'red' | 'unknown'
    summary: text('summary').notNull(),
    latencyMs: integer('latency_ms'),
    checkedAt: timestamp('checked_at', { withTimezone: true }).notNull().defaultNow(),
  },
  (t) => [
    uniqueIndex('dependency_status_samples_dep_checked_unique_idx').on(t.dependencyId, t.checkedAt),
    index('dependency_status_samples_dep_checked_idx').on(t.dependencyId, t.checkedAt),
    index('dependency_status_samples_checked_idx').on(t.checkedAt),
  ],
);
export type DependencyStatusSample = typeof dependencyStatusSamples.$inferSelect;
export type NewDependencyStatusSample = typeof dependencyStatusSamples.$inferInsert;

/**
 * One shipped thing inside a release. The point of the table is `includes` /
 * `excludes`: what the change actually covers versus what a reader would
 * reasonably assume it covers but which was deferred or explicitly left out.
 * Both are grounded in the parent release's commits/files — never invented.
 */
export const releaseItems = pgTable(
  'release_items',
  {
    id: serial('id').primaryKey(),
    releaseId: integer('release_id')
      .notNull()
      .references(() => releases.id, { onDelete: 'cascade' }),
    ordinal: integer('ordinal').notNull(),
    kind: text('kind').notNull(), // 'feature' | 'fix' | 'improvement' | 'infra' | 'content' | 'chore'
    impact: text('impact').notNull().default('internal'), // 'user-facing' | 'internal'
    title: text('title').notNull(),
    summary: text('summary').notNull(),
    includes: jsonb('includes').notNull().default(sql`'[]'::jsonb`), // string[] — what IS in it
    excludes: jsonb('excludes').notNull().default(sql`'[]'::jsonb`), // string[] — what is NOT in it
    surfaces: jsonb('surfaces').notNull().default(sql`'[]'::jsonb`), // routes/services touched
    files: jsonb('files').notNull().default(sql`'[]'::jsonb`), // evidence: file paths
    commits: jsonb('commits').notNull().default(sql`'[]'::jsonb`), // evidence: short shas
    confidence: text('confidence').notNull().default('medium'), // 'low' | 'medium' | 'high'
  },
  (t) => [
    uniqueIndex('release_items_release_ordinal_idx').on(t.releaseId, t.ordinal),
    index('release_items_kind_idx').on(t.kind),
  ],
);
export type ReleaseItem = typeof releaseItems.$inferSelect;
export type NewReleaseItem = typeof releaseItems.$inferInsert;

// ==========================================
// Datastore — permanent, flexible, sitewide store
// ==========================================
//
// Three tables behind the single access layer `$lib/datastore/` (the only place
// permissions are enforced). Collections hold jsonb records with natural-key
// upsert, row-level capability-map permissions (precedent: workflow_files),
// optional JSON-Schema validation, TTL/expiry, optimistic `version`, and a
// before/after audit log that doubles as revision history. Feature-2 engine
// state dogfoods these tables via `isSystem` collections — no dedicated tables.

export const datastoreCollections = pgTable(
  'datastore_collections',
  {
    id: uuid('id').primaryKey().defaultRandom(),
    slug: text('slug').notNull(),
    name: text('name'),
    description: text('description'),
    schema: jsonb('schema'), // JSON-Schema subset, nullable = no validation
    defaultPermissions: jsonb('default_permissions'), // PermissionSet | null
    settings: jsonb('settings'), // { ttlSeconds?, maxRecords?, maxPayloadBytes? }
    isSystem: boolean('is_system').notNull().default(false),
    createdBy: text('created_by'), // actor string
    createdAt: timestamp('created_at', { withTimezone: true }).notNull().defaultNow(),
    updatedAt: timestamp('updated_at', { withTimezone: true }).notNull().defaultNow(),
  },
  (t) => ({
    bySlug: uniqueIndex('datastore_collections_slug_idx').on(t.slug),
  }),
);

export type DatastoreCollectionRow = typeof datastoreCollections.$inferSelect;
export type NewDatastoreCollectionRow = typeof datastoreCollections.$inferInsert;

export const datastoreRecords = pgTable(
  'datastore_records',
  {
    id: uuid('id').primaryKey().defaultRandom(),
    collectionId: uuid('collection_id')
      .notNull()
      .references(() => datastoreCollections.id, { onDelete: 'cascade' }),
    key: text('key'), // natural key, nullable
    data: jsonb('data').notNull().default(sql`'{}'::jsonb`),
    permissions: jsonb('permissions'), // row-level PermissionSet override | null
    version: integer('version').notNull().default(1),
    createdBy: text('created_by'),
    updatedBy: text('updated_by'),
    createdAt: timestamp('created_at', { withTimezone: true }).notNull().defaultNow(),
    updatedAt: timestamp('updated_at', { withTimezone: true }).notNull().defaultNow(),
    expiresAt: timestamp('expires_at', { withTimezone: true }),
  },
  (t) => ({
    // Partial unique index: a natural key is unique within a collection, but many
    // records may have no key (key IS NULL) — those are exempt from the constraint.
    byCollectionKey: uniqueIndex('datastore_records_collection_key_idx')
      .on(t.collectionId, t.key)
      .where(sql`key IS NOT NULL`),
    byCollectionUpdated: index('datastore_records_collection_updated_idx').on(
      t.collectionId,
      t.updatedAt,
    ),
  }),
);

export type DatastoreRecordRow = typeof datastoreRecords.$inferSelect;
export type NewDatastoreRecordRow = typeof datastoreRecords.$inferInsert;

export const datastoreAuditLog = pgTable(
  'datastore_audit_log',
  {
    id: uuid('id').primaryKey().defaultRandom(),
    // No FK on collection_id/record_id: audit rows must survive record/collection
    // deletion (the delete audit entry references a row that no longer exists).
    collectionId: uuid('collection_id'),
    recordId: uuid('record_id'),
    actor: text('actor').notNull(),
    // insert | update | delete | expire | permissions | collection_create |
    // collection_update | collection_delete
    action: text('action').notNull(),
    before: jsonb('before'),
    after: jsonb('after'),
    createdAt: timestamp('created_at', { withTimezone: true }).notNull().defaultNow(),
  },
  (t) => ({
    byCollectionCreated: index('datastore_audit_log_collection_created_idx').on(
      t.collectionId,
      t.createdAt,
    ),
  }),
);

export type DatastoreAuditLogRow = typeof datastoreAuditLog.$inferSelect;
export type NewDatastoreAuditLogRow = typeof datastoreAuditLog.$inferInsert;

// ── Daydreaming ──────────────────────────────────────────────────────────────
//
// A background state in which jkai looks at what it already knows — where you
// are, where you have been, how you slept, what is in your inbox and calendar —
// and asks whether anything is worth saying. Most ticks it says nothing.
//
// Three tables, and the split between them is the design:
//
//   daydream_trail   the sensor record. High volume, narrow, pruned.
//   daydream_places  what the trail's repeated stops MEAN. Named by you.
//   daydream_thoughts what was noticed, what was said, and how it landed.
//
// The detectors that read these are deliberately RULE-BASED (same argument as
// intel_insights above): a rule that fires on a measurable condition can be
// trusted, explained and tested. The model's job is phrasing a confirmed
// finding, never deciding there is one.

/**
 * One observation of where the subject was — or one record of having looked
 * and failed.
 *
 * **A gap is a row, not an absence of rows.** The push writer only fires on
 * GPS change, so standing still produces no pushes; if silence meant "no data"
 * the trail could not tell stillness from a dead sensor, and every "you have
 * not left the house in three days" would be a coin flip. So the poll floor
 * writes `source: 'poll'` when it gets a fix and `source: 'gap'` when it looked
 * and could not — and coverage over a window is then computable rather than
 * assumed. Home Assistant runs on homeserv while the site runs on the VPS, so
 * "could not" is a real, recurring state, not a theoretical one.
 */
export const daydreamTrail = pgTable(
  'daydream_trail',
  {
    id: serial('id').primaryKey(),
    /**
     * When the fix was OBSERVED. Distinct from `createdAt`, which is when the
     * row was written — a queued push can land minutes late, and everything
     * time-weighted has to read this one. Same lesson as intel_notes.observedAt.
     */
    ts: timestamp('ts', { withTimezone: true }).notNull().defaultNow(),
    /** Whose fix. 'john' today; the column exists so a second subject never
     *  means a second table. The whole household writes trail rows since 2026-08-27 (owner's D1 decision). */
    subject: text('subject').notNull().default('john'),
    /** 'push' | 'poll' | 'gap' | 'companion' (the iPhone app, via the pilot) — see the note above. */
    source: text('source').notNull(),
    companionReceivedAt: timestamp('companion_received_at', { withTimezone: true }),
    lat: doublePrecision('lat'),
    lon: doublePrecision('lon'),
    accuracyM: doublePrecision('accuracy_m'),
    /** Home Assistant's own state string ('home', 'not_home', a zone name).
     *  HA's zone logic is authoritative for "am I home"; the radius check is
     *  only a fallback, exactly as the location-context node has it. */
    haState: text('ha_state'),
    isHome: boolean('is_home'),
    distanceHomeKm: doublePrecision('distance_home_km'),
    /** Derived from the PREVIOUS fix. Null when there is no usable previous
     *  fix, when the gap is too long to mean anything, or when the implied
     *  speed is physically absurd (a GPS jump, not a journey). */
    speedKmh: doublePrecision('speed_kmh'),
    /** 'still' | 'walking' | 'active' | 'vehicle' | 'rail' | 'unknown'.
     *  Deliberately coarse: GPS speed cannot separate running from cycling, so
     *  it does not pretend to. Advisory only — never stated to you as fact. */
    mode: text('mode').notNull().default('unknown'),
    placeId: text('place_id'),
    batteryPct: integer('battery_pct'),
    /** Age of the underlying HA reading at write time. A fresh row carrying a
     *  two-hour-old reading is not a fresh observation. */
    readingAgeS: integer('reading_age_s'),
    /** Why a gap row exists — the error, verbatim, so a silent trail is
     *  diagnosable after the fact rather than merely noticeable. */
    note: text('note'),
    createdAt: timestamp('created_at', { withTimezone: true }).notNull().defaultNow(),
  },
  (t) => [
    index('daydream_trail_ts_idx').on(t.ts),
    index('daydream_trail_subject_ts_idx').on(t.subject, t.ts),
    // Each person's newest positioned fix (loadHousehold, every household-live
    // push). Without the partial predicate the planner walks ts_idx backwards
    // and, for a subject with no recent fix, filters most of the table.
    index('daydream_trail_subject_fix_idx').on(t.subject, t.ts).where(sql`${t.lat} is not null`),
    index('daydream_trail_place_idx').on(t.placeId),
    index('daydream_trail_source_idx').on(t.source),
  ],
);

export type DaydreamTrailRow = typeof daydreamTrail.$inferSelect;
export type NewDaydreamTrailRow = typeof daydreamTrail.$inferInsert;

/**
 * A place the trail keeps returning to.
 *
 * Clusters are cheap; MEANING is not. A centroid with four visits is a fact
 * about coordinates and says nothing useful — it becomes useful the moment it
 * has a name, and the only reliable source of that name is you. So the whole
 * point of this table is `source: 'confirmed'`: an unnamed frequent place
 * raises a question, your answer is written to jkai_memories under the
 * existing `places` category, and the memory id is recorded here so the two
 * can never drift apart.
 */
export const daydreamPlaces = pgTable(
  'daydream_places',
  {
    id: text('id').primaryKey().default(sql`gen_random_uuid()::text`),
    lat: doublePrecision('lat').notNull(),
    lon: doublePrecision('lon').notNull(),
    /** Derived from member spread, floored at the clustering radius. */
    radiusM: doublePrecision('radius_m').notNull(),
    /** Null until named. A null label is the trigger for asking. */
    label: text('label'),
    /** 'home' | 'school' | 'work' | 'shop' | 'cafe' | 'gym' | 'other' | 'unknown' */
    kind: text('kind').notNull().default('unknown'),
    /**
     * 'confirmed' — you said so. Quotable back to you as fact.
     * 'geocoded'  — Nominatim reverse lookup. Good for a street, weak for a shop.
     * 'inferred'  — pattern only. Never stated as fact, only ever as a question.
     */
    source: text('source').notNull().default('inferred'),
    /** The jkai_memories row written when you confirmed this place. */
    memoryId: text('memory_id'),
    /**
     * What the reverse geocoder thinks this place is called, precomputed so the
     * naming form opens already filled in.
     *
     * Deliberately NOT `label`. Writing a guess into `label` would collapse the
     * confirmed > geocoded > inferred ladder above: everything downstream treats
     * a non-null label as "the owner said so", and seven detectors gate on
     * exactly that. A suggestion is scaffolding for a human answer, never a
     * substitute for one, so it lives in its own columns and only a tap ever
     * promotes it into `label`.
     */
    suggestedLabel: text('suggested_label'),
    suggestedKind: text('suggested_kind'),
    suggestedAddress: text('suggested_address'),
    suggestedAt: timestamp('suggested_at', { withTimezone: true }),
    suggestedProvider: text('suggested_provider'),
    suggestedPrecision: text('suggested_precision'),
    visitCount: integer('visit_count').notNull().default(0),
    /**
     * On how many separate LOCAL DAYS anyone stayed here.
     *
     * Distinct from `visitCount`, which counts person-visits and is a household
     * aggregate: one family outing to a soft-play with five people in the car
     * is five visits and one day. Asking "what is this place you keep going to?"
     * about that is wrong, and eleven of the thirteen places in the naming
     * queue on 2026-08-27 were exactly it. Repetition is a question about days.
     */
    distinctDays: integer('distinct_days').notNull().default(0),
    medianDwellMins: integer('median_dwell_mins').notNull().default(0),
    /** Visit counts by weekday (7) and by local hour (24) — a cheap rhythm
     *  summary, so "usually Tuesday afternoon" costs no query. */
    dayHistogram: jsonb('day_histogram').$type<number[]>().notNull().default(sql`'[]'::jsonb`),
    hourHistogram: jsonb('hour_histogram').$type<number[]>().notNull().default(sql`'[]'::jsonb`),
    firstSeenAt: timestamp('first_seen_at', { withTimezone: true }),
    lastSeenAt: timestamp('last_seen_at', { withTimezone: true }),
    /**
     * 'active' | 'ignored' | 'merged' | 'transit'.
     *
     * `ignored` is you saying "stop asking about this one" — a place-level mute
     * that survives re-clustering, which a dismissed thought alone would not.
     *
     * `transit` is the ENGINE saying it: a cluster the trail passes through
     * rather than stops at. Kept distinct from `ignored` on purpose — one is
     * your decision and permanent, the other is a judgement about the evidence
     * and is revised the moment somebody actually spends ten still minutes
     * there. Before the stillness rule (2026-08-27) these were indistinguishable
     * from destinations and made up half the table.
     */
    status: text('status').notNull().default('active'),
    mergedIntoId: text('merged_into_id'),
    /**
     * Whether crossing this place's edge (arriving or leaving) raises a
     * household alert in the app. Owner-set on the places panel. Home counts
     * as a place whatever this says.
     */
    alerts: boolean('alerts').notNull().default(false),
    /** Whether a crossing here is ALSO sent by WhatsApp to followers who have
     *  a number and WhatsApp on. Defined places only, owner-set. */
    whatsappAlerts: boolean('whatsapp_alerts').notNull().default(false),
    /** Which directions a crossing here is announced in, under `alerts` (and
     *  for home, always watched). Tracking who is inside ignores these: they
     *  gate the event, not the state. Owner-set on the places map. */
    alertArrive: boolean('alert_arrive').notNull().default(true),
    alertLeave: boolean('alert_leave').notNull().default(true),
    /**
     * Whether leaving this place switches the iPhone app to close tracking —
     * a fix a second until the phone has been still for five minutes. NULL
     * means "not decided": on for home, off everywhere else, so home is
     * watched from the day this shipped without a data migration.
     */
    trackOnLeave: boolean('track_on_leave'),
    /**
     * True once the owner has set this place's GEOMETRY by hand — moved,
     * resized or created it on the places map, or typed a radius. The places
     * refresh then keeps `lat`, `lon` and `radiusM` as they are and never
     * retires the place to `transit`; otherwise it re-derives all three from
     * the trail on every pass and would quietly undo the owner's edge. (Named
     * for the radius, which is all it once covered; not renamed, because a
     * column rename makes drizzle push prompt.)
     */
    radiusPinned: boolean('radius_pinned').notNull().default(false),
    createdAt: timestamp('created_at', { withTimezone: true }).notNull().defaultNow(),
    updatedAt: timestamp('updated_at', { withTimezone: true }).notNull().defaultNow(),
  },
  (t) => [
    index('daydream_places_status_idx').on(t.status),
    index('daydream_places_kind_idx').on(t.kind),
    index('daydream_places_label_idx').on(t.label),
  ],
);

/**
 * One row per person in the household: who they are, where their trail is
 * written from, and who their movements alert.
 *
 * `subject` is the trail's existing key (daydream_trail.subject), so a person
 * is the same person on every table. `source` is the consent switch made
 * concrete: 'life360' is polled from Home Assistant, 'companion' comes only
 * from the iPhone app via the pilot (and a companion person who turns sharing
 * off is shown as not sharing, never quietly picked up from Life360), 'none'
 * writes nothing at all.
 *
 * `whatsapp` is a phone number and lives ONLY here, never in code or a page.
 * `email` is lower-cased on write and maps a site sign-in or pilot user to a
 * subject; null for someone on Life360 only (Postgres lets many nulls share
 * a unique index).
 */
export interface HouseholdMemberAlerts {
  /** Subjects whose movements alert this person. Absent = everyone. */
  follow?: string[];
  /** Whether crossings at WhatsApp-flagged places also go by WhatsApp. */
  whatsapp?: boolean;
}

export const householdMember = pgTable(
  'household_member',
  {
    subject: text('subject').primaryKey(),
    email: text('email'),
    displayName: text('display_name').notNull(),
    /** 'life360' | 'companion' | 'none' */
    source: text('source').notNull().default('life360'),
    /** The Home Assistant person entity, for source 'life360'. */
    haPersonEntity: text('ha_person_entity'),
    whatsapp: text('whatsapp'),
    alerts: jsonb('alerts').$type<HouseholdMemberAlerts>().notNull().default(sql`'{}'::jsonb`),
    /**
     * Subjects this person is a guardian of — their kids. Set by the owner on
     * /home/people/settings. Read only for a viewer holding `family:admin`
     * (access groups): they see their wards' days and person pages as their
     * own. Holding the permission without a ward here shows nothing more.
     */
    guardianOf: jsonb('guardian_of').$type<string[]>().notNull().default(sql`'[]'::jsonb`),
    createdAt: timestamp('created_at', { withTimezone: true }).notNull().defaultNow(),
    updatedAt: timestamp('updated_at', { withTimezone: true }).notNull().defaultNow(),
  },
  (t) => [uniqueIndex('household_member_email_idx').on(t.email)],
);

export type HouseholdMemberRow = typeof householdMember.$inferSelect;
export type NewHouseholdMemberRow = typeof householdMember.$inferInsert;

/**
 * One arrival at or departure from a place, per person (household movement,
 * spec section 6). Written by `home-observe` as it reads new trail fixes;
 * forwarded to the companion pilot's per-user alert queue (`forwardedAt`) and,
 * for WhatsApp-flagged places, sent by WhatsApp to followers who asked for it.
 *
 * `id` is `${subject}:${placeId}:${kind}:${epochSeconds}`, so writing the same
 * crossing twice is a no-op. `placeId` is deliberately not a foreign key: a
 * place can be merged or retired, and the history of who went where must not
 * go with it. `whatsappSent` lists the SUBJECTS a WhatsApp went to, never
 * their numbers; `whatsappTried` caps the attempts per recipient.
 */
export const householdEvent = pgTable(
  'household_event',
  {
    id: text('id').primaryKey(),
    subject: text('subject').notNull(),
    placeId: text('place_id').notNull(),
    /** 'arrive' | 'leave' */
    kind: text('kind').notNull(),
    /** When the crossing fix was taken, not when the row was written. */
    at: timestamp('at', { withTimezone: true }).notNull(),
    /** When the pilot accepted it. Null = not yet delivered to the app. */
    forwardedAt: timestamp('forwarded_at', { withTimezone: true }),
    whatsappSent: jsonb('whatsapp_sent').$type<string[]>().notNull().default(sql`'[]'::jsonb`),
    /** Per recipient SUBJECT: WhatsApp attempts made, and how many of them
     *  came back as a definite failure. Written BEFORE each send, so a send
     *  whose outcome was never recorded (a timeout, a crash, a failed write
     *  after it went) counts as possibly delivered and is not repeated. */
    whatsappTried: jsonb('whatsapp_tried')
      .$type<Record<string, { attempts: number; failed: number }>>()
      .notNull()
      .default(sql`'{}'::jsonb`),
    /** Recipient EMAILS an APNs push for this crossing reached. They are left
     *  out of the pilot's queue, so the app does not raise it a second time. */
    pushedTo: jsonb('pushed_to').$type<string[]>().notNull().default(sql`'[]'::jsonb`),
    createdAt: timestamp('created_at', { withTimezone: true }).notNull().defaultNow(),
  },
  (t) => [
    index('household_event_subject_place_at_idx').on(t.subject, t.placeId, t.at),
    index('household_event_at_idx').on(t.at),
  ],
);

/**
 * A household member on the move, shown live on the Lock Screens of the people
 * who follow them (`$lib/home/presence/live-journey`).
 *
 * Opened by a departure from a flagged place (its id is that crossing's id, so
 * one departure is one journey however many runs see it), closed by their next
 * arrival, a newer departure, or two hours. `state` is the last content the
 * phones were sent, so a run only pushes when what they show would change.
 */
export const householdJourney = pgTable(
  'household_journey',
  {
    id: text('id').primaryKey(),
    subject: text('subject').notNull(),
    fromPlaceId: text('from_place_id').notNull(),
    startedAt: timestamp('started_at', { withTimezone: true }).notNull(),
    endedAt: timestamp('ended_at', { withTimezone: true }),
    /** 'arrived' | 'superseded' | 'timeout' | 'silenced' | 'test' */
    endReason: text('end_reason'),
    endPlaceId: text('end_place_id'),
    /** Distance to home when it started, for the progress bar. Null from home. */
    homeStartM: doublePrecision('home_start_m'),
    state: jsonb('state').$type<Record<string, unknown>>(),
    updatedAt: timestamp('updated_at', { withTimezone: true }).notNull().defaultNow(),
  },
  (t) => [index('household_journey_open_idx').on(t.endedAt, t.startedAt)],
);

/**
 * One phone showing one journey: when it was started there, and the update
 * token ActivityKit gave that activity (the app reports it back). Updates and
 * the end go to that token; a phone that never reported one is left to the
 * activity's own stale date.
 */
export const householdJourneyViewer = pgTable(
  'household_journey_viewer',
  {
    journeyId: text('journey_id').notNull(),
    deviceId: uuid('device_id').notNull(),
    startedAt: timestamp('started_at', { withTimezone: true }).notNull().defaultNow(),
    updateToken: text('update_token'),
    updateTokenAt: timestamp('update_token_at', { withTimezone: true }),
  },
  (t) => [primaryKey({ columns: [t.journeyId, t.deviceId] })],
);

/**
 * A saved route being walked with the SR app, followed live by the walker's
 * family (`$lib/home/presence/route-session`). The id is also a
 * `household_journey` id (`route-…`), which is what puts it on followers'
 * Lock Screens through the family-journey Live Activity.
 *
 * `route` is the line followers draw, as the walker's phone sent it
 * (`[lat, lng]`, thinned); `trail` is where they have been (`[lat, lng, t]`,
 * capped). `share_token_hash` is the optional link for someone without the
 * app: sha256 of a 32-byte token, dead the moment the session ends.
 */
export const routeSession = pgTable(
  'route_session',
  {
    id: text('id').primaryKey(),
    subject: text('subject').notNull(),
    walkerEmail: text('walker_email').notNull(),
    deviceId: uuid('device_id').notNull(),
    routeId: text('route_id'),
    routeName: text('route_name').notNull(),
    sport: text('sport').notNull(),
    route: jsonb('route').$type<[number, number][]>().notNull(),
    totalM: doublePrecision('total_m').notNull(),
    trail: jsonb('trail').$type<[number, number, number][]>().notNull().default([]),
    /** The walker's own phone's reading: along, left, off the line, time left. */
    progress: jsonb('progress').$type<Record<string, unknown>>(),
    startedAt: timestamp('started_at', { withTimezone: true }).notNull().defaultNow(),
    lastFixAt: timestamp('last_fix_at', { withTimezone: true }),
    endedAt: timestamp('ended_at', { withTimezone: true }),
    /** 'finished' | 'stopped' | 'stale' | 'timeout' */
    endReason: text('end_reason'),
    shareTokenHash: text('share_token_hash'),
    shareExpiresAt: timestamp('share_expires_at', { withTimezone: true }),
    /** The link's token sealed to the share-ledger key ($lib/shares/seal); null before 2026-12-11. */
    shareTokenSealed: text('share_token_sealed'),
  },
  (t) => [index('route_session_open_idx').on(t.endedAt, t.startedAt), index('route_session_share_idx').on(t.shareTokenHash)],
);

/**
 * A saved route the owner sent to a family member's phone to walk
 * (`/api/native/route-gifts`). The route is copied whole at sending — a
 * member cannot read the owner's routes in SR-Health, only what was sent.
 */
export const routeGift = pgTable(
  'route_gift',
  {
    id: text('id').primaryKey(),
    toSubject: text('to_subject').notNull(),
    toEmail: text('to_email').notNull(),
    routeId: text('route_id').notNull(),
    route: jsonb('route').$type<Record<string, unknown>>().notNull(),
    createdAt: timestamp('created_at', { withTimezone: true }).notNull().defaultNow(),
    dismissedAt: timestamp('dismissed_at', { withTimezone: true }),
  },
  (t) => [index('route_gift_to_idx').on(t.toEmail, t.dismissedAt)],
);

export type HouseholdEventRow = typeof householdEvent.$inferSelect;
export type NewHouseholdEventRow = typeof householdEvent.$inferInsert;

/**
 * Every series daydream has ever discovered, whatever produced it.
 *
 * The feature store below is a wide table of hand-written columns, which means
 * the set of things daydream can notice is fixed at the moment somebody last
 * edited `features/build.ts`. Home Assistant alone exposes 415 entities
 * carrying 427 numeric attributes across 263 of them; daydream read five.
 * `sensor.john_s_echo_temperature` has been reporting the indoor temperature
 * all along and nothing ever looked at it.
 *
 * So: discovery registers, nothing hand-writes. A source enumerates what it can
 * see, calls `registerSignal` for anything new, and from then on that series is
 * swept, carded and ponderable with no code change anywhere. That includes
 * sources that do not exist yet — a future connector, or a tool the
 * self-improvement loop writes itself, joins by calling the same function.
 *
 * `key` is namespaced by source so two sources can never collide:
 * `ha:sensor.john_s_echo_temperature`, `ha:weather.forecast_home#humidity`,
 * `weather:temperature_2m`, `journey:minutes_moving`, `feature:hrvMs`.
 *
 * Registering is NOT the same as trusting. A signal enters the sweep only once
 * it has enough observed days to clear `MIN_PAIRS`, which is why a newly
 * discovered sensor is silent for a fortnight rather than immediately
 * contributing noise to a false-discovery correction.
 */
export const daydreamSignals = pgTable(
  'daydream_signals',
  {
    /** Namespaced `source:identifier`, stable across restarts and re-discovery. */
    key: text('key').primaryKey(),
    /** 'ha' | 'weather' | 'journey' | 'feature' | anything a future source picks. */
    source: text('source').notNull(),
    /** Human label, for cards and findings. */
    label: text('label').notNull(),
    /** '°C', 'lx', 'min', 'km/h' — null when the source does not say. */
    unit: text('unit'),
    /** 'numeric' | 'boolean'. Booleans are stored as 0/1 so one column serves
     *  both and a daily mean of a boolean is a duty cycle, which is useful. */
    valueKind: text('value_kind').notNull().default('numeric'),
    /** HA's own device_class where there is one — 'temperature', 'battery'. */
    deviceClass: text('device_class'),
    /**
     * 'active'   — swept and carded once it has the days for it.
     * 'ignored'  — John said stop.
     * 'unusable' — discovered, but the source never produced a usable value.
     *
     * Deliberately mirrors daydream_places: a judgement the engine made is
     * revisable, a mute the owner set is not.
     */
    status: text('status').notNull().default('active'),
    /** Days with at least one observation. The gate for entering a sweep. */
    observedDays: integer('observed_days').notNull().default(0),
    firstSeenAt: timestamp('first_seen_at', { withTimezone: true }).notNull().defaultNow(),
    lastSeenAt: timestamp('last_seen_at', { withTimezone: true }),
    createdAt: timestamp('created_at', { withTimezone: true }).notNull().defaultNow(),
    updatedAt: timestamp('updated_at', { withTimezone: true }).notNull().defaultNow(),
  },
  (t) => [
    index('daydream_signals_source_idx').on(t.source),
    index('daydream_signals_status_idx').on(t.status),
  ],
);

export type DaydreamSignal = typeof daydreamSignals.$inferSelect;

/**
 * One signal, one subject, one local day.
 *
 * Long and narrow on purpose — this is the half of the design that lets the
 * feature set grow without a migration. The wide `daydream_day_features` table
 * stays exactly as it is and its columns are MIRRORED in here as `feature:*`
 * signals, so there is a single place to correlate from and no flag day.
 *
 * Four aggregates rather than one, because a day's worth of a sensor is not one
 * number and which one matters depends on the question: mean indoor temperature
 * is a different claim from the coldest it got. `samples` travels with them so a
 * value derived from one reading is distinguishable from one derived from
 * twenty-four — the same reason `sources` exists on the feature store.
 *
 * A day with no reading has NO ROW. Absent is not zero; that rule is inherited
 * deliberately, and it is what lets a correlation exclude a day it cannot see
 * rather than treating an outage as a measurement.
 */
export const daydreamObservations = pgTable(
  'daydream_observations',
  {
    id: serial('id').primaryKey(),
    /** Local day, `YYYY-MM-DD`, same convention as the feature store. */
    day: date('day').notNull(),
    /** A person, or 'household' for anything that belongs to the house rather
     *  than to someone — indoor temperature is nobody's in particular. */
    subject: text('subject').notNull().default('household'),
    signalKey: text('signal_key').notNull(),
    valueMean: doublePrecision('value_mean'),
    valueMin: doublePrecision('value_min'),
    valueMax: doublePrecision('value_max'),
    valueLast: doublePrecision('value_last'),
    samples: integer('samples').notNull().default(0),
    updatedAt: timestamp('updated_at', { withTimezone: true }).notNull().defaultNow(),
  },
  (t) => [
    uniqueIndex('daydream_observations_key_idx').on(t.day, t.subject, t.signalKey),
    index('daydream_observations_signal_idx').on(t.signalKey),
    index('daydream_observations_day_idx').on(t.day),
  ],
);

export type DaydreamObservation = typeof daydreamObservations.$inferSelect;

/**
 * What daydreaming could not do, kept.
 *
 * Every failure site used to name its failure on the pulse and forget it.
 * This is the ledger self-improve reads FIRST: a metric nobody writes, a
 * source the reviewer could not reach, a tool that returns nothing. One row
 * per (kind, identifier); a re-raise updates the count. `wants` is the shape
 * of the fix in a closed vocabulary so the toolsmith builds the right thing
 * or correctly declines.
 */
export const daydreamFaults = pgTable(
  'daydream_faults',
  {
    id: serial('id').primaryKey(),
    /** metric_unknown | needs_source | audit_drop | lead_barren | lookup_failed | tool_failed | tool_barren | silent_source | source_error */
    kind: text('kind').notNull(),
    identifier: text('identifier').notNull(),
    /** numeric_tool | reader_tool | connector | more_days | repair | decline */
    wants: text('wants').notNull(),
    site: text('site').notNull(),
    detail: text('detail'),
    subject: text('subject'),
    count: integer('count').notNull().default(1),
    status: text('status').notNull().default('open'),
    closedBy: text('closed_by'),
    closedAt: timestamp('closed_at', { withTimezone: true }),
    firstSeenAt: timestamp('first_seen_at', { withTimezone: true }).notNull().defaultNow(),
    lastSeenAt: timestamp('last_seen_at', { withTimezone: true }).notNull().defaultNow(),
  },
  (t) => [
    uniqueIndex('daydream_faults_key_idx').on(t.kind, t.identifier),
    index('daydream_faults_status_idx').on(t.status),
  ],
);

export type DaydreamFault = typeof daydreamFaults.$inferSelect;

/**
 * What the site could do and cannot — the appetite ledger.
 *
 * The sibling of `daydream_faults`, and deliberately not the same table. A
 * fault says "I tried and failed" and names its own fix in `wants`. A
 * capability lead says "nothing here has ever tried", and has to argue for
 * itself: who consumes it, what it unlocks, and which lines of the evidence
 * pack support it. Everything the engine built before this existed was a
 * repair or an efficiency; nothing could propose a new faculty.
 *
 * `slug` is `<kind>:<title-slug>` so the same idea arriving on five nights is
 * one row with `recurrence` five, not five rows — the failure that made every
 * "proposal" in the 19–29 Jul runs a dead string.
 */
export const daydreamCapabilities = pgTable(
  'daydream_capabilities',
  {
    id: serial('id').primaryKey(),
    /** `<kind>:<title-slug>`. Stable identity across nights. */
    slug: text('slug').notNull(),
    /** data_source | news_source | watch | tool | feature */
    kind: text('kind').notNull(),
    title: text('title').notNull(),
    /** What is missing, in the proposer's words. */
    need: text('need').notNull(),
    /** What it unlocks, in the proposer's words. */
    value: text('value').notNull(),
    /** jkai | daydream | site | shared */
    consumer: text('consumer').notNull(),
    integrationHint: text('integration_hint'),
    /** Evidence-pack keys this lead cited, after the audit dropped the rest. */
    cites: jsonb('cites').notNull().default([]),
    score: doublePrecision('score').notNull().default(0),
    /** Every input to `score`, named — never show an unexplained number. */
    components: jsonb('components'),
    /** proposed | queued | building | shipped | declined */
    status: text('status').notNull().default('proposed'),
    /** Nights this lead has been arrived at, including the first. */
    recurrence: integer('recurrence').notNull().default(1),
    /** source | watch | tool | feature — which builder took it. */
    lane: text('lane'),
    /** Plain English: what it became. Assembled from recorded fields. */
    outcome: text('outcome'),
    /** The thing itself: a tool name, a monitor id, a build id, a PR url. */
    outcomeRef: text('outcome_ref'),
    /** The `improvement_backlog` item working on it. */
    backlogSlug: text('backlog_slug'),
    /** The bridged thought, so a rating on the feed reaches the lead. */
    thoughtId: integer('thought_id'),
    /** owner | engine — who accepted or declined, so the room can say. */
    decidedBy: text('decided_by'),
    decidedAt: timestamp('decided_at', { withTimezone: true }),
    firstSeenAt: timestamp('first_seen_at', { withTimezone: true }).notNull().defaultNow(),
    lastSeenAt: timestamp('last_seen_at', { withTimezone: true }).notNull().defaultNow(),
  },
  (t) => [
    uniqueIndex('daydream_capabilities_slug_idx').on(t.slug),
    index('daydream_capabilities_status_idx').on(t.status),
  ],
);

export type DaydreamCapability = typeof daydreamCapabilities.$inferSelect;

/**
 * One row per local day, per subject — the table that makes a cross-domain
 * correlation computable at all.
 *
 * Nothing in this database previously put health, movement and activity on a
 * common key. 472,072 Apple rows, 1,138 activities and 9,313 trail fixes exist,
 * in four different time formats (a x100 integer with an offset string, a unix
 * epoch, an ISO string with a Z, and a timestamptz) and two different scaling
 * conventions — one of which, strain, is applied inconsistently within its own
 * column. Asking "does poor sleep track shop visits?" was not gated, it was
 * unanswerable.
 *
 * Two rules govern every column here:
 *
 *   EVERY FEATURE IS NULLABLE. A day with no reading stores null, never zero.
 *   Zero is a measurement; absent is not. Conflating them is how "you took no
 *   steps on Sunday" gets said about a day the phone was flat, and it is the
 *   single fastest way to manufacture a correlation out of an outage.
 *
 *   COVERAGE TRAVELS WITH THE NUMBERS. `sources` records, per domain, whether
 *   that day was actually observed. A statistical test can then exclude a day
 *   it cannot see rather than treating it as a data point.
 *
 * Derived and disposable: every value is recomputed from the source tables, so
 * this can be dropped and rebuilt. It is a cache with opinions, not a record.
 */
export const daydreamDayFeatures = pgTable(
  'daydream_day_features',
  {
    id: text('id').primaryKey().default(sql`gen_random_uuid()::text`),
    subject: text('subject').notNull().default('john'),
    /** LOCAL calendar day (Europe/London), never UTC. A rhythm is a local fact
     *  and a UTC day boundary puts half of every evening on the wrong date. */
    day: date('day').notNull(),

    // ── Movement, from the trail. No coordinates, ever. ──
    trailFixes: integer('trail_fixes'),
    trailCoverage: doublePrecision('trail_coverage'),
    placesVisited: integer('places_visited'),
    distinctPlaces: integer('distinct_places'),
    minutesAtHome: integer('minutes_at_home'),
    minutesOut: integer('minutes_out'),
    firstOutAtMins: integer('first_out_at_mins'),
    lastHomeAtMins: integer('last_home_at_mins'),

    // ── Health. Normalised in features/normalise.ts, never inline. ──
    steps: integer('steps'),
    activeEnergyKj: doublePrecision('active_energy_kj'),
    meanHeartRate: doublePrecision('mean_heart_rate'),
    hrvMs: doublePrecision('hrv_ms'),
    restingHeartRate: doublePrecision('resting_heart_rate'),
    recoveryScore: doublePrecision('recovery_score'),
    strain: doublePrecision('strain'),
    sleepMinutes: doublePrecision('sleep_minutes'),
    sleepPerformance: doublePrecision('sleep_performance'),
    sleepEfficiency: doublePrecision('sleep_efficiency'),
    disturbanceCount: integer('disturbance_count'),

    // ── Deliberate activity. ──
    workouts: integer('workouts'),
    activeMinutes: doublePrecision('active_minutes'),
    activityDistanceM: doublePrecision('activity_distance_m'),

    // ── Diary. ──
    calendarEvents: integer('calendar_events'),
    calendarBusyMinutes: integer('calendar_busy_minutes'),

    /** Spend EVIDENCED that day — verified email receipts plus the bank rails
     *  when armed. Minor units. A zero is a true statement about evidence, not
     *  about spending; an unreadable spend table leaves the day null. Added
     *  2026-08-27 by manual ALTER (drizzle push is unsafe while two unrelated
     *  table drops are pending). */
    verifiedSpendMinor: integer('verified_spend_minor'),

    /**
     * Per-domain observation state: 'ok' | 'partial' | 'absent'.
     *
     * The difference between "he did not go out" and "we could not see" — which
     * is the entire reason the coverage gate exists elsewhere in this feature,
     * and would be thrown away by a bare feature vector.
     */
    sources: jsonb('sources').$type<Record<string, string>>().notNull().default(sql`'{}'::jsonb`),

    computedAt: timestamp('computed_at', { withTimezone: true }).notNull().defaultNow(),
  },
  (t) => [
    uniqueIndex('daydream_day_features_subject_day_idx').on(t.subject, t.day),
    index('daydream_day_features_day_idx').on(t.day),
  ],
);

/**
 * Questions the assistant decided were worth asking, and what the data said.
 *
 * The point of the table is the rows nobody would keep. `refuted`,
 * `wrong_direction` and `underpowered` are stored exactly as durably as
 * `supported`, because a system that keeps only its hits looks prescient and is
 * unfalsifiable. "I checked whether shop visits track poor sleep; they do not,
 * r = 0.06" is a useful thing to read, and until this table existed there was
 * nowhere in this codebase for it to live.
 *
 * `proposedAt` is recorded separately from `testedAt` and always precedes it.
 * That ordering is the pre-registration guarantee: the model proposed this
 * claim without seeing a p-value, so the correction applies over the handful it
 * asked for rather than the several hundred an exhaustive sweep runs. A row
 * where the two are equal, or where the verdict was written by anything other
 * than `judge()`, has lost that property.
 */
export const daydreamHypotheses = pgTable(
  'daydream_hypotheses',
  {
    id: text('id').primaryKey().default(sql`gen_random_uuid()::text`),
    subject: text('subject').notNull().default('john'),
    /** Stable identity, so the same question is not asked twice. */
    hypothesisKey: text('hypothesis_key').notNull(),

    metricA: text('metric_a').notNull(),
    metricB: text('metric_b').notNull(),
    lagDays: integer('lag_days').notNull().default(0),
    /** 'positive' | 'negative' | 'either' — stated BEFORE the test, so a
     *  contradicting result is a refutation rather than a shrug. */
    direction: text('direction').notNull(),

    /** The model's words. Never rendered as fact, only as a question asked. */
    question: text('question').notNull(),
    rationale: text('rationale').notNull(),
    investigationPlan: jsonb('investigation_plan'),

    /** 'inconclusive' | 'supported' | 'refuted' | 'wrong_direction' | 'underpowered' | null. */
    verdict: text('verdict'),
    /** Deterministic, from judge(). A model never writes this. */
    summary: text('summary'),
    r: doublePrecision('r'),
    pValue: doublePrecision('p_value'),
    qValue: doublePrecision('q_value'),
    pairs: integer('pairs'),
    /** m — how many tests the correction ran over. Without it the q-value on
     *  this row cannot be interpreted, or audited later. */
    familySize: integer('family_size'),
    fdr: doublePrecision('fdr'),

    /** Model tokens spent proposing. Codex reports no price, so this is the
     *  only honest cost figure. */
    proposalTokens: integer('proposal_tokens').notNull().default(0),

    proposedAt: timestamp('proposed_at', { withTimezone: true }).notNull().defaultNow(),
    testedAt: timestamp('tested_at', { withTimezone: true }),
    /** Retested periodically as the window fills — an underpowered question
     *  becomes answerable, and a supported one can stop holding. */
    lastRetestedAt: timestamp('last_retested_at', { withTimezone: true }),
    retestCount: integer('retest_count').notNull().default(0),

    /** Owner verdict on the QUESTION, not the statistics: was this worth
     *  asking? That is the signal that shapes what gets proposed next. */
    feedback: text('feedback'),
    feedbackAt: timestamp('feedback_at', { withTimezone: true }),
  },
  (t) => [
    uniqueIndex('daydream_hypotheses_subject_key_idx').on(t.subject, t.hypothesisKey),
    index('daydream_hypotheses_verdict_idx').on(t.verdict),
    index('daydream_hypotheses_proposed_idx').on(t.proposedAt),
  ],
);

/**
 * One card a morning: everything it thought yesterday, including the quiet parts.
 *
 * This is what decouples THINKING volume from TALKING volume. `budget.ts`
 * already declares that spare budget buys thinking and never talking, but that
 * was aspirational: a fifty-fold rise in thinking produced fifty times more
 * rows nobody read, because the only way anything reached him was an
 * interruption capped at four a day.
 *
 * A digest is not an interruption. It is a place for quiet output to land, and
 * it reports the nothing as well as the something — a morning that says "18
 * tests, nothing survived, 3 questions still short of data" is an honest and
 * useful morning, and a digest that only appears when there is news is a digest
 * that cannot be trusted when it is silent.
 */
export const daydreamDigests = pgTable(
  'daydream_digests',
  {
    id: text('id').primaryKey().default(sql`gen_random_uuid()::text`),
    subject: text('subject').notNull().default('john'),
    /** Local day the digest covers. */
    day: date('day').notNull(),
    /** Deterministic summary, assembled from counts. Always present. */
    summary: text('summary').notNull(),
    /** Optional model phrasing over the same counts. Never the only record. */
    narrative: text('narrative'),
    /** Did anything check the narrative? Same three states as a thought. */
    verified: boolean('verified'),
    /** Every number the summary quotes, so none of them is unexplained. */
    stats: jsonb('stats').$type<Record<string, number>>().notNull().default(sql`'{}'::jsonb`),
    readAt: timestamp('read_at', { withTimezone: true }),
    createdAt: timestamp('created_at', { withTimezone: true }).notNull().defaultNow(),
  },
  (t) => [
    uniqueIndex('daydream_digests_subject_day_idx').on(t.subject, t.day),
    index('daydream_digests_day_idx').on(t.day),
  ],
);

/**
 * Money actually spent, as far as the mailbox can tell.
 *
 * This table is deliberately narrow, and the reason is worth stating because
 * the obvious version of this feature is a trap. 605 email notes contain a
 * currency amount — and an audit of them found the overwhelming majority are
 * ADVERTISED prices, not payments: "Price reduced by £34.30", "Luxury Escapes
 * From £879pp", "Up to 12 months at 0%". A spend series built from "emails
 * mentioning money" would track how much marketing John receives, and it would
 * correlate beautifully with things, and every word of it would be false.
 *
 * So only genuinely receipt-shaped mail is admitted, and the extracted amount
 * must appear verbatim in the source text before the row is written. At the
 * time of building that is 34 messages over eight weeks — about four a week.
 *
 * That density is why `daydream_spend` is NOT wired into the sweep metrics.
 * Four points a week is nulls on most days, and every question asked of it
 * would come back underpowered at best and spurious at worst. It accumulates
 * first and earns its way in later; `spendDensity()` reports how close it is,
 * so the decision is a number on a page rather than an opinion.
 *
 * It will always understate. No cash, no card-present spend without an emailed
 * receipt, and nothing from a merchant who does not email. Anything reading
 * this table must say so.
 */
export const daydreamSpend = pgTable(
  'daydream_spend',
  {
    id: text('id').primaryKey().default(sql`gen_random_uuid()::text`),
    subject: text('subject').notNull().default('john'),
    /** The intel_notes row this came from. The provenance, and the dedupe key. */
    sourceNoteId: text('source_note_id').notNull(),
    merchant: text('merchant').notNull(),
    /** Minor units (pence), integer — never a float. Money in floating point is
     *  a rounding error waiting to be summed. */
    amountMinor: integer('amount_minor').notNull(),
    currency: text('currency').notNull().default('GBP'),
    /** LOCAL day of the purchase, for joining against day features later. */
    day: date('day').notNull(),
    /** The exact substring the amount was read from. Stored so a wrong figure
     *  can be traced to the text that produced it rather than argued about. */
    evidence: text('evidence').notNull(),
    /** Did the amount actually appear in the source? Written by code, never by
     *  a model. A false here means the row is quarantined, not quoted. */
    verified: boolean('verified').notNull().default(false),
    extractedAt: timestamp('extracted_at', { withTimezone: true }).notNull().defaultNow(),
  },
  (t) => [
    uniqueIndex('daydream_spend_note_idx').on(t.sourceNoteId),
    index('daydream_spend_day_idx').on(t.day),
    index('daydream_spend_merchant_idx').on(t.merchant),
  ],
);

/**
 * A durable queue of things the assistant is still chewing on.
 *
 * The difference from a hypothesis: a hypothesis is one testable claim,
 * proposed and answered in a single tick and then finished. A LEAD is a line of
 * enquiry that outlives a tick — "sleep and going out seem tangled up, work out
 * how" — which spawns hypotheses, accumulates evidence across days, and is
 * eventually either paid off or abandoned.
 *
 * `score` is what makes a frontier rather than a list. It is recomputed from
 * the lead's own results — how many of its hypotheses held, how many came back
 * empty — so effort follows what is paying off, and a line that has produced
 * nothing for several rounds falls to the bottom on its own arithmetic rather
 * than on a constant somebody chose.
 *
 * NOTE ON THE THRESHOLDS: `abandonAfterBarrenRounds` and the score weights are
 * deliberately stored per-row and left at conservative defaults rather than
 * tuned. The whole point of this table is to stop constants deciding what is
 * interesting, and tuning them before the hypothesis engine has produced a
 * month of real verdicts would be inventing exactly the numbers this feature
 * exists to replace. They are set from measured behaviour, not guessed.
 */
export const daydreamLeads = pgTable(
  'daydream_leads',
  {
    id: text('id').primaryKey().default(sql`gen_random_uuid()::text`),
    subject: text('subject').notNull().default('john'),
    /** Stable identity so the same line of enquiry is not opened twice. */
    leadKey: text('lead_key').notNull(),
    /** What it is trying to find out, in John's terms. */
    title: text('title').notNull(),
    /** The model's reasoning for opening it. Never rendered as fact. */
    rationale: text('rationale').notNull(),
    /** Metric names this lead is allowed to range over — its own allow-list,
     *  narrower than the global one, so a lead cannot quietly become a sweep. */
    metrics: jsonb('metrics').$type<string[]>().notNull().default(sql`'[]'::jsonb`),

    /** 'open' | 'paid_off' | 'abandoned' | 'parked'. */
    status: text('status').notNull().default('open'),
    /** Recomputed each round from this lead's own results. */
    score: doublePrecision('score').notNull().default(0.5),
    /** Every input to `score`, named. Never show an unexplained number. */
    scoreComponents: jsonb('score_components').$type<Record<string, number>>().notNull().default(sql`'{}'::jsonb`),

    roundsRun: integer('rounds_run').notNull().default(0),
    /** Consecutive rounds that produced no supported hypothesis. */
    barrenRounds: integer('barren_rounds').notNull().default(0),
    hypothesesSpawned: integer('hypotheses_spawned').notNull().default(0),
    hypothesesHeld: integer('hypotheses_held').notNull().default(0),

    /** Per-row so it can be tuned from evidence later without a migration. */
    abandonAfterBarrenRounds: integer('abandon_after_barren_rounds').notNull().default(4),

    /** Owner steer that opened this, when one did. */
    steerId: text('steer_id'),

    createdAt: timestamp('created_at', { withTimezone: true }).notNull().defaultNow(),
    updatedAt: timestamp('updated_at', { withTimezone: true }).notNull().defaultNow(),
    lastRoundAt: timestamp('last_round_at', { withTimezone: true }),
  },
  (t) => [
    uniqueIndex('daydream_leads_subject_key_idx').on(t.subject, t.leadKey),
    index('daydream_leads_status_score_idx').on(t.status, t.score),
  ],
);

export type DaydreamLead = typeof daydreamLeads.$inferSelect;

/**
 * Calendar entries the owner has told the engine to stop reasoning about.
 *
 * The diary is one of the strongest inputs daydreaming has — busy minutes feed
 * the correlations, the week ahead feeds the ponder pack, a free window feeds a
 * suggestion — and it is also the input most likely to be wrong ABOUT HIM
 * rather than wrong in itself. His own words, on a thought in August: "some of
 * those calendar events are rolling reminders". A standing reminder that has
 * been in the calendar for two years is a real event and a fictional
 * commitment, and no amount of parsing can tell the difference. Only he can.
 *
 * Three scopes, because "ignore that" means three different things:
 *   'series'     — every occurrence sharing an iCalendar UID. The rolling
 *                  reminder case, and the common one.
 *   'occurrence' — one dated instance of a series. "Not this week."
 *   'title'      — anything with this normalised title, whatever its UID. For
 *                  entries recreated from scratch each time, which have a new
 *                  UID on every occurrence and so cannot be caught by series.
 *
 * An exclusion is TOTAL and REVERSIBLE (the owner's call, 2026-08-28): an
 * excluded event contributes no busy minutes, reaches no prompt, and can be
 * the reason for no suggestion. Reversible is what makes total safe — the
 * calendar tab lists what is hidden and restores in one tap, so the diary can
 * never quietly lie about itself.
 *
 * NOT a delete: nothing here touches iCloud. This table is a filter the engine
 * applies to what it reads, and removing a row restores the event everywhere.
 */
export const daydreamCalendarExclusions = pgTable(
  'daydream_calendar_exclusions',
  {
    id: text('id').primaryKey().default(sql`gen_random_uuid()::text`),

    /** 'series' | 'occurrence' | 'title' */
    scope: text('scope').notNull(),

    /** The iCalendar UID. Present for series and occurrence scopes; a
     *  recurring event shares one UID across every occurrence, which is what
     *  makes 'series' a single row rather than one per date. */
    uid: text('uid'),

    /** Which instance, for scope='occurrence'. Stored as the event's own start
     *  instant, matched to the minute — iCloud re-serialises these and an
     *  equality test on the raw string does not survive it. */
    occurrenceStart: timestamp('occurrence_start', { withTimezone: true }),

    /** Case- and space-normalised title, for scope='title'. */
    titleKey: text('title_key'),

    /** What it was called and where it lived when it was excluded. Display
     *  only — kept so the list of hidden things is readable a year later,
     *  when the UID means nothing to anybody. */
    title: text('title'),
    calendarName: text('calendar_name'),

    /** The owner's own words. A verdict says something is unwanted; only a
     *  reason says why, and the reason is the half that changes what the
     *  engine does next. */
    reason: text('reason'),

    /**
     * Whether this row HIDES the event, or merely explains it.
     *
     * Not every correction is "stop looking at this". John's example: "PE days
     * are a reminder to take PE kit into school, not an actual time
     * commitment." That is a fact about what an entry MEANS, and the engine is
     * better off knowing it than blind to it — hiding the event would also
     * hide the kit reminder.
     *
     * `true`  — filtered out everywhere (busy minutes, prompts, suggestions).
     * `false` — stays visible, and the reason is carded into the ponder pack
     *           so the model reads it alongside the diary.
     *
     * Defaults true so every row written before this column existed keeps
     * meaning exactly what it meant.
     */
    hidden: boolean('hidden').notNull().default(true),

    /** The one value the matcher actually compares, derived from scope + the
     *  fields above. Stored rather than computed so "already excluded?" is one
     *  indexed lookup, and so the unique index below can exist at all. */
    matchKey: text('match_key').notNull(),

    createdAt: timestamp('created_at', { withTimezone: true }).notNull().defaultNow(),
    updatedAt: timestamp('updated_at', { withTimezone: true }).notNull().defaultNow(),
  },
  // A NEW table, so a unique index is safe here — the drizzle-kit push hazard
  // only bites when one is added to a table that already holds rows.
  (t) => [
    uniqueIndex('daydream_calendar_exclusions_key_idx').on(t.matchKey),
    index('daydream_calendar_exclusions_uid_idx').on(t.uid),
  ],
);

export type DaydreamCalendarExclusion = typeof daydreamCalendarExclusions.$inferSelect;
export type NewDaydreamCalendarExclusion = typeof daydreamCalendarExclusions.$inferInsert;

export type DaydreamSpend = typeof daydreamSpend.$inferSelect;

export type DaydreamDigest = typeof daydreamDigests.$inferSelect;

export type DaydreamHypothesis = typeof daydreamHypotheses.$inferSelect;
export type NewDaydreamHypothesis = typeof daydreamHypotheses.$inferInsert;

export type DaydreamDayFeature = typeof daydreamDayFeatures.$inferSelect;
export type NewDaydreamDayFeature = typeof daydreamDayFeatures.$inferInsert;

export type DaydreamPlace = typeof daydreamPlaces.$inferSelect;
export type NewDaydreamPlace = typeof daydreamPlaces.$inferInsert;

/**
 * One daydream: what was noticed, what was said about it, and how it landed.
 *
 * Modelled on intel_insights, for the same reason that table exists — a
 * finding that is recomputed per request cannot be dismissed, cannot be
 * snoozed, and has no yesterday to compare against. `dedupeKey` is the
 * identity that survives recomputation.
 *
 * Rows land here whether or not they were ever delivered, INCLUDING the ones
 * suppressed by rate limits or a learned weight, with the reason. A ledger
 * that only records what got through cannot answer the one question worth
 * asking of this feature: is it any good?
 */
export const daydreamThoughts = pgTable(
  'daydream_thoughts',
  {
    id: text('id').primaryKey().default(sql`gen_random_uuid()::text`),
    /**
     * Who the thought is ABOUT. Every row so far is the owner's, hence the
     * default; the column exists so notes are keyed by person from the day the
     * think loop starts writing them (spec 2026-09-25, D4), rather than
     * back-filled once a second person's rows already sit beside his with
     * nothing to tell them apart. The same shape `daydream_day_features` and
     * `daydream_spend` already carry.
     */
    subject: text('subject').notNull().default('john'),
    /** The ambition it was looked at for, or moves. No key across: a note outlives the ambition. */
    ambitionId: text('ambition_id'),
    kind: text('kind').notNull(),
    title: text('title').notNull(),
    /** Deterministic, rule-generated. Always present, even when the model
     *  never ran — so a thought is explainable without an LLM call. */
    explanation: text('explanation').notNull(),
    /** Optional model phrasing, applied to survivors only. Never required. */
    narrative: text('narrative'),
    /**
     * Did the verify pass actually rule on `narrative`?
     *
     * Three states, and the third is the one that matters. `null` means no
     * model prose exists. `true` means a second pass checked every claim
     * against the FACTS block and let it through. `false` means prose exists
     * that NOTHING checked — which already happens today, because
     * DEPTH_PLANS.minimal sets verify:false and compose returns early with the
     * narrative populated. Until this column existed there was no way to tell
     * the two apart on the page, so unchecked prose read exactly like checked
     * prose. The headline promotion gates on `true`, never on "narrative is
     * non-null".
     */
    verified: boolean('verified'),
    /** Why the phrasing was thrown away, when it was — "no usable evidence",
     *  "verify failed: …", or the model's own SKIP. Rendered on the ledger, so
     *  a composer that has started refusing everything is visible rather than
     *  looking like a quiet week. */
    narrativeDroppedReason: text('narrative_dropped_reason'),

    // ── The review ────────────────────────────────────────────────────────
    //
    // `verified` above records only that the PHRASING was checked against the
    // cards it cited. It says nothing about whether the thing is TRUE: a
    // musing can cite its cards perfectly and still be a misreading of them,
    // which is exactly the "you were charged twice for Canva" case where the
    // invoice and the bank line are one payment seen twice.
    //
    // These columns hold a second, harder question, answered by a model that
    // is given the thought and sent to the sources to check it. Nullable
    // because a thought is unreviewed until it is reviewed, and "not yet
    // looked at" must stay distinguishable from "looked at and found wanting".

    /** 'verified' | 'refuted' | 'uncertain'. Null = not yet reviewed. */
    reviewVerdict: text('review_verdict'),
    /** The reviewer's own 0..1 estimate that the claim is true. Kept apart
     *  from `score`, which is how much the ENGINE wanted to say it — being
     *  confident and being worth saying are different questions. */
    reviewLikelihood: doublePrecision('review_likelihood'),
    /** Why, in its own words. Shown on the feed beside the claim, so a
     *  refutation can be argued with rather than merely obeyed. */
    reviewReasoning: text('review_reasoning'),
    /** The claim restated once the sources have been read. Null when the
     *  original stood. */
    reviewNarrative: text('review_narrative'),
    /** What it actually looked at, so a verdict resting on nothing is
     *  visible as such. */
    reviewSources: jsonb('review_sources').$type<string[]>().notNull().default(sql`'[]'::jsonb`),
    reviewModel: text('review_model'),
    reviewAt: timestamp('review_at', { withTimezone: true }),
    reviewPromptTokens: integer('review_prompt_tokens').notNull().default(0),
    reviewCompletionTokens: integer('review_completion_tokens').notNull().default(0),
    /**
     * What the phrasing actually cost, in tokens.
     *
     * Tokens rather than only money, because the daydream model is pinned to
     * Codex, where price is NULL on every row — a pounds-only meter reads
     * 0.000000 whatever the work was, which is exactly the state this feature
     * shipped in. `costUsd` below stays, and stays honest at zero for a model
     * that bills nothing; these are the numbers that move.
     */
    promptTokens: integer('prompt_tokens').notNull().default(0),
    completionTokens: integer('completion_tokens').notNull().default(0),
    score: doublePrecision('score').notNull().default(0),
    /** Every component of `score`. Rule: never show an unexplained number. */
    components: jsonb('components').$type<Record<string, number>>().notNull().default(sql`'{}'::jsonb`),
    /** Typed references to what this rests on — trail ids, place ids, email
     *  ids, memory ids, calendar uids. The composer may fetch ONLY these. */
    evidence: jsonb('evidence').$type<Array<{ kind: string; id: string; note?: string }>>().notNull().default(sql`'[]'::jsonb`),
    placeId: text('place_id'),
    dedupeKey: text('dedupe_key').notNull(),
    /** new | delivered | seen | dismissed | actioned | snoozed | suppressed */
    status: text('status').notNull().default('new'),
    /** Why it never went out: 'below_threshold', 'rate_limited',
     *  'quiet_hours', 'kind_muted', 'evidence_unverified'. */
    suppressedReason: text('suppressed_reason'),
    snoozeUntil: timestamp('snooze_until', { withTimezone: true }),
    // The last London day a think note is likely to matter, when something said
    // so: the think loop's own estimate, or the owner's "Still relevant". Null
    // means work it out from the note (`think/shelf.ts`). Stored at midday UTC.
    relevantUntil: timestamp('relevant_until', { withTimezone: true }),
    proposedActions: jsonb('proposed_actions')
      .$type<Array<{ kind: string; label: string; payload: string }>>()
      .notNull()
      .default(sql`'[]'::jsonb`),
    /** 'push' | 'chat' | 'silent' — one channel per thought, never two. */
    channel: text('channel'),
    deliveredAt: timestamp('delivered_at', { withTimezone: true }),
    costUsd: numeric('cost_usd', { precision: 12, scale: 6 }).notNull().default('0'),
    /** 'useful' | 'not_useful' | 'never_kind'. `never_kind` is an immediate,
     *  absolute mute — not a down-weight. With push as the default channel it
     *  is the escape hatch, so no statistics stand between you and silence. */
    feedback: text('feedback'),
    /**
     * Where the verdict came from. 'explicit' | 'triage' | 'action'.
     *
     * The reason this column exists rather than a second boolean: `confirmPlace`
     * has always refused to record naming a place as feedback, on the correct
     * grounds that quietly manufacturing an upvote would inflate a kind's score
     * with something the owner never said. But that left the strongest evidence
     * the feature has ever produced — he named five places, which is the exact
     * act the whole thing exists to elicit — recorded nowhere at all, while the
     * threshold sat pinned at its ceiling waiting for 25 responses it had no way
     * to get.
     *
     * Both concerns are real, and they are answerable at once by keeping the
     * provenance instead of throwing the signal away. An action counts, at a
     * discount, and says on the page that it was inferred rather than said.
     */
    feedbackSource: text('feedback_source'),
    /**
     * How relevant the POINT is, 1..5, with 3 meaning "ordinary".
     *
     * Deliberately not a fourth value of `feedback`. That column answers "was
     * this interruption worth having", which can only honestly be asked of
     * something that actually reached him, and its vocabulary is a verdict —
     * useful, not that, never. Relevance is a different question about a
     * different object: how much the SUBJECT matters, whether or not the
     * suggestion landed. A thing can be a poor suggestion about a subject he
     * cares about very much, and the ledger had nowhere to record that.
     *
     * Writing it changes NO status. That is what keeps it clear of the two
     * traps this table has already sprung: it cannot collide with
     * `PROTECTED_STATUSES`, and it cannot be mistaken for the negative verdict
     * `archived` exists to avoid recording. `persistCandidates` sets neither
     * this column nor `relevance_at`, so a rating survives the ten-minute
     * re-detection that rewrites everything else on a `new` or `suppressed`
     * row.
     *
     * Nothing writes it or reads it now (last row September 2026). What decides
     * whether a kind interrupts him is his yes and no (`daydream/scoring.ts`).
     */
    relevance: integer('relevance'),
    relevanceAt: timestamp('relevance_at', { withTimezone: true }),
    /**
     * What John said about this one, in his own words.
     *
     * The feedback vocabulary is a closed phrase list — useful, not that, never
     * — which is right for a verdict and useless for a reason. The reason is
     * the valuable part: "good call, but some of those calendar events are
     * rolling reminders" is a correction no thumbs-down could carry, and
     * without somewhere to put it the only options were to accept a flawed
     * suggestion or mute the whole kind.
     *
     * Also written to `jkai_memories` so the rest of jkai can read it, on the
     * same argument `confirmPlace` makes: the useful place for something the
     * owner typed is the store everything already reads, not one feature's
     * private column. This column is the display copy and the link.
     */
    note: text('note'),
    noteMemoryId: text('note_memory_id'),
    noteAt: timestamp('note_at', { withTimezone: true }),
    feedbackNote: text('feedback_note'),
    /**
     * The `jkai_memories` row written when the REVIEWER ruled on this thought.
     *
     * Same argument `note` above makes, applied to the other author. A verdict
     * that lives only in `review_verdict` is a fact one feature knows; the
     * owner's ask was that ruling on something in the feed should TEACH it —
     * "I don't expect it to say there's been 2 charges for Canva any more, now
     * it knows they're the same thing". Teaching means the store the rest of
     * jkai reads, and means the ponder pack carding it, which is what actually
     * stops the claim being re-proposed.
     *
     * Written by the caller of `reviewThought`, never by the reviewer itself —
     * `adjudicate.ts` rule 2 is that the reviewer decides and never acts, and
     * a memory-writing tool in its hands would be an act.
     */
    reviewMemoryId: text('review_memory_id'),
    /**
     * The derived `intel_notes` row this thought was extracted into, once the
     * owner said it was useful.
     *
     * `intel-bridge.ts` already carries insights from the graph INTO daydream
     * as candidates. This is the return leg, and it deliberately runs on a
     * different trust rule: a bridged insight is a proposal that still has to
     * clear every delivery gate, whereas a woven thought is something the owner
     * has explicitly endorsed — which is the admission test `graph_state`
     * exists to apply.
     */
    intelNoteId: text('intel_note_id'),
    intelWovenAt: timestamp('intel_woven_at', { withTimezone: true }),
    /**
     * How many detect ticks have re-proposed this exact thing.
     *
     * `persistCandidates` updates a suppressed row in place every ten minutes,
     * which is right — a candidate is one standing proposal, not 144 a day —
     * but it meant the page could not tell a thing noticed once from a thing
     * that has been almost-said forty times and never cleared the bar. That
     * distinction is the whole basis for deciding what to triage first.
     */
    recurrenceCount: integer('recurrence_count').notNull().default(1),
    feedbackAt: timestamp('feedback_at', { withTimezone: true }),
    runId: text('run_id'),
    createdAt: timestamp('created_at', { withTimezone: true }).notNull().defaultNow(),
    updatedAt: timestamp('updated_at', { withTimezone: true }).notNull().defaultNow(),
  },
  (t) => [
    uniqueIndex('daydream_thoughts_dedupe_idx').on(t.dedupeKey),
    index('daydream_thoughts_status_idx').on(t.status),
    index('daydream_thoughts_kind_idx').on(t.kind),
    index('daydream_thoughts_created_idx').on(t.createdAt),
    index('daydream_thoughts_feedback_idx').on(t.feedback),
    // Mirrors the feedback index, and for the same reason: the learned weights
    // read every rated row on every detect tick, and a sequential scan of the
    // whole ledger for the handful that carry a rating is the shape that made
    // `node_executions` a problem.
    index('daydream_thoughts_relevance_idx').on(t.relevance),
  ],
);

export type DaydreamThought = typeof daydreamThoughts.$inferSelect;
export type NewDaydreamThought = typeof daydreamThoughts.$inferInsert;

/**
 * Offers extracted from bulk email, so "you have a voucher for this shop" is a
 * fact rather than a guess.
 *
 * Two-stage by design. A free, rule-based filter over subject lines picks the
 * shortlist — 1,073 bulk emails in ninety days is far too many to hand a model,
 * and most of them are newsletters. Only the shortlist is extracted, and that
 * extraction spends against the same Codex caps as everything else here.
 *
 * `expiresAt` is the column that matters most. An EXPIRED voucher is worse than
 * no voucher: it sends you into a shop for nothing. Null means the email did
 * not state a date, which is a different thing from "does not expire" and is
 * scored lower rather than assumed generous.
 */
/**
 * The notebook — a middleground place for ideas.
 *
 * Deliberately NOT a thought. A `daydream_thought` is something the engine
 * proposed and must justify; a note is something John typed, and it is never
 * scored, ranked, thresholded or delivered. It sits between "a passing idea"
 * and "a blog post that exists", which is exactly the gap the ledger could not
 * hold: everything in daydreaming until now was machine-originated.
 *
 * `folder` is a plain string rather than a table. "Simple structuring" does not
 * need a hierarchy with its own create/rename/delete/merge surface before the
 * first note can be filed; the UI offers a datalist of the folders already in
 * use, which gives foldering with no management screen at all.
 */
export const daydreamNotebook = pgTable(
  'daydream_notebook',
  {
    id: text('id').primaryKey().default(sql`gen_random_uuid()::text`),
    title: text('title').notNull().default(''),
    /** Markdown, verbatim. NOTHING writes to this column except the owner —
     *  see `supporting` below for where the model's contribution goes. */
    body: text('body').notNull().default(''),
    /** Free-text grouping. Empty string means unfiled, which is a real state
     *  and must not be conflated with null. */
    folder: text('folder').notNull().default(''),
    tags: jsonb('tags').$type<string[]>().notNull().default(sql`'[]'::jsonb`),
    /** Whose note: 'owner' (every note before access groups), 'household', or a
     *  member's `u_…`. Every reader defaults to the owner's; a route passes the
     *  viewer's scope ($lib/daydream/notebook/access.server). */
    principalId: text('principal_id').notNull().default('owner'),
    /** 'active' | 'archived'. Archiving hides it from the notebook and stops it
     *  being reviewed; it is never deleted by the engine. */
    status: text('status').notNull().default('active'),
    pinned: boolean('pinned').notNull().default(false),

    /**
     * What the model added, kept APART from the body.
     *
     * The rule this column exists to enforce: the model never edits what John
     * wrote. Supporting information is appended here, rendered as the model's
     * and separately clearable, so if the whole review path failed permanently
     * every note would still read exactly as typed. Merging it into `body`
     * would make "what did I actually write" unanswerable.
     */
    supporting: text('supporting'),
    supportingAt: timestamp('supporting_at', { withTimezone: true }),

    /** When the review last looked at it, and at what version of the text —
     *  an unchanged note does not need re-reviewing, and re-reading it every
     *  idle cycle would spend the cap on nothing. */
    reviewedAt: timestamp('reviewed_at', { withTimezone: true }),
    reviewedHash: text('reviewed_hash'),
    reviewCount: integer('review_count').notNull().default(0),

    /** The derived intel note this was extracted into, so a note reaches the
     *  knowledge graph the same way a file or a chat thread does. */
    intelNoteId: text('intel_note_id'),
    intelWovenAt: timestamp('intel_woven_at', { withTimezone: true }),

    createdAt: timestamp('created_at', { withTimezone: true }).notNull().defaultNow(),
    updatedAt: timestamp('updated_at', { withTimezone: true }).notNull().defaultNow(),
  },
  (t) => [
    index('daydream_notebook_status_idx').on(t.status),
    index('daydream_notebook_folder_idx').on(t.folder),
    index('daydream_notebook_updated_idx').on(t.updatedAt),
    // The review's own query: active notes that have not been looked at since
    // they last changed, oldest first.
    index('daydream_notebook_reviewed_idx').on(t.status, t.reviewedAt),
  ],
);

export type DaydreamNote = typeof daydreamNotebook.$inferSelect;
export type NewDaydreamNote = typeof daydreamNotebook.$inferInsert;

/**
 * What the model PLANNED against a note, and what actually happened.
 *
 * Two stamps rather than one status word, because "it decided to look this up"
 * and "it looked this up" are different facts and the page must never present
 * the first as the second. A plan that was refused by the validator is recorded
 * too — a vocabulary the model keeps reaching past is a thing worth seeing.
 */
export const daydreamNotebookActions = pgTable(
  'daydream_notebook_actions',
  {
    id: text('id').primaryKey().default(sql`gen_random_uuid()::text`),
    noteId: text('note_id')
      .notNull()
      .references(() => daydreamNotebook.id, { onDelete: 'cascade' }),
    /** The closed vocabulary in $lib/daydream/notebook/actions. */
    kind: text('kind').notNull(),
    /** One line, as the model phrased it — what it thinks this will get. */
    title: text('title').notNull(),
    /** The validated parameters, as data. */
    params: jsonb('params').$type<Record<string, unknown>>().notNull().default(sql`'{}'::jsonb`),
    /** 'planned' | 'done' | 'failed' | 'refused' */
    status: text('status').notNull().default('planned'),
    /** Why the validator refused it, or why execution failed. */
    error: text('error'),
    /** What it produced, in words, for the note's action list. */
    result: text('result'),
    /** Where the result LIVES, when it lives somewhere — a research session, an
     *  intel entity. `refKind` names the table so the page can build a link
     *  without guessing from the id's shape. */
    refKind: text('ref_kind'),
    refId: text('ref_id'),
    plannedAt: timestamp('planned_at', { withTimezone: true }).notNull().defaultNow(),
    executedAt: timestamp('executed_at', { withTimezone: true }),
    promptTokens: integer('prompt_tokens').notNull().default(0),
    completionTokens: integer('completion_tokens').notNull().default(0),
  },
  (t) => [
    index('daydream_notebook_actions_note_idx').on(t.noteId),
    index('daydream_notebook_actions_status_idx').on(t.status),
  ],
);

export type DaydreamNoteAction = typeof daydreamNotebookActions.$inferSelect;

/**
 * A voice note's recording — the audio as captured, kept beside the note.
 *
 * The transcript is stored HERE as well as being written into the note's body,
 * and the duplication is the point: `body` is the owner's to edit, tidy and
 * rewrite, while this column keeps what was actually said. It is the same
 * separation `supporting` draws between the owner's words and the model's,
 * one step further back — provenance for a paragraph that arrived by voice.
 *
 * Bytes live in the jkai media store (`$lib/jkai/media/storage`), which is the
 * filesystem on homeserv and Azure Blob in production, so `diskPath` is a
 * relative key in both. Deleting a note cascades these ROWS; the files behind
 * them have to be unlinked explicitly — see `deleteNote` in notebook/store.
 */
export const daydreamNotebookAudio = pgTable(
  'daydream_notebook_audio',
  {
    id: text('id').primaryKey().default(sql`gen_random_uuid()::text`),
    noteId: text('note_id')
      .notNull()
      .references(() => daydreamNotebook.id, { onDelete: 'cascade' }),
    mimeType: text('mime_type').notNull(),
    sizeBytes: integer('size_bytes').notNull(),
    /** Relative key in the media store — never an absolute path. */
    diskPath: text('disk_path').notNull(),
    /** Seconds, as reported by the recorder or the transcriber. Null when
     *  neither could say — a duration is a nicety, not a reason to fail. */
    durationSec: doublePrecision('duration_sec'),
    /** Verbatim, as transcribed. Empty string means "transcribed to nothing",
     *  which is a real outcome for a silent recording and must not read as
     *  "not transcribed yet" — that is null. */
    transcript: text('transcript'),
    /** BCP-47-ish, as whisper reports it. */
    language: text('language'),
    /** Which path produced the transcript: 'local' (faster-whisper, free) or
     *  'remote' (whisper-1, metered). Worth knowing when a bill looks odd. */
    engine: text('engine'),
    createdAt: timestamp('created_at', { withTimezone: true }).notNull().defaultNow(),
  },
  (t) => [index('daydream_notebook_audio_note_idx').on(t.noteId)],
);

export type DaydreamNoteAudio = typeof daydreamNotebookAudio.$inferSelect;

// ---------------------------------------------------------------------------

/** Durable evidence independent of preview clipping; scoped to its conversation. */
export const jkaiEvidenceResults = pgTable('jkai_evidence_results', {
  id: text('id').primaryKey(),
  conversationId: text('conversation_id').notNull(),
  tool: text('tool').notNull(),
  result: jsonb('result').$type<Record<string, unknown>>().notNull(),
  createdAt: timestamp('created_at', { withTimezone: true }).notNull().defaultNow(),
}, t => [index('jkai_evidence_conversation_idx').on(t.conversationId)]);

export const jkaiAnswerQuality = pgTable('jkai_answer_quality', {
  id: text('id').primaryKey(),
  policyVersion: integer('policy_version').notNull(),
  taskClass: text('task_class').notNull(),
  assessment: jsonb('assessment').$type<import('$lib/constants/grounding').AnswerAssessment | null>(),
  details: jsonb('details').$type<Record<string, unknown>>().notNull(),
  createdAt: timestamp('created_at', { withTimezone: true }).notNull().defaultNow(),
}, t => [index('jkai_answer_quality_policy_idx').on(t.policyVersion, t.createdAt)]);

// Source records remain independent of mutable entity identities.
export const intelMentions = pgTable('intel_mentions', {
  id: text('id').primaryKey().default(sql`gen_random_uuid()::text`),
  noteId: text('note_id').notNull().references(() => intelNotes.id, { onDelete: 'cascade' }),
  entityId: text('entity_id').references(() => intelEntities.id, { onDelete: 'set null' }),
  surface: text('surface').notNull(),
  start: integer('start_offset'),
  end: integer('end_offset'),
  excerpt: text('excerpt'),
  proposedType: text('proposed_type').notNull(),
  status: text('status').notNull(),
  reason: text('reason').notNull(),
  candidates: jsonb('candidates').$type<Array<{ id: string; score: number; reason: string }>>().notNull().default(sql`'[]'::jsonb`),
  createdAt: timestamp('created_at', { withTimezone: true }).notNull().defaultNow(),
}, t => [index('intel_mentions_note_idx').on(t.noteId), index('intel_mentions_status_idx').on(t.status)]);

export const intelAssertions = pgTable('intel_assertions', {
  id: text('id').primaryKey().default(sql`gen_random_uuid()::text`),
  entityId: text('entity_id').notNull().references(() => intelEntities.id, { onDelete: 'cascade' }),
  noteId: text('note_id').references(() => intelNotes.id, { onDelete: 'cascade' }),
  predicate: text('predicate').notNull(),
  value: jsonb('value').notNull(),
  status: text('status').notNull().default('observed'),
  createdAt: timestamp('created_at', { withTimezone: true }).notNull().defaultNow(),
}, t => [index('intel_assertions_entity_idx').on(t.entityId)]);

export const jkaiMemoryEntities = pgTable('jkai_memory_entities', {
  id: text('id').primaryKey().default(sql`gen_random_uuid()::text`),
  memoryId: text('memory_id').notNull().references(() => jkaiMemories.id, { onDelete: 'cascade' }),
  entityId: text('entity_id').notNull().references(() => intelEntities.id, { onDelete: 'cascade' }),
  method: text('method').notNull().default('review'),
  createdAt: timestamp('created_at', { withTimezone: true }).notNull().defaultNow(),
}, t => [uniqueIndex('jkai_memory_entities_pair_idx').on(t.memoryId, t.entityId)]);

/**
 * A paired iPhone's credential, and the one-time code that mints it.
 *
 * Two kinds in one table, the way the companion pilot's `credentials` table
 * already does it, because they share every column and differ only in lifetime:
 *
 *   `pair`   — a one-time code shown on the website, 10 minutes, single use.
 *   `device` — what the phone exchanges it for, 90 days, revocable.
 *
 * Only the SHA-256 of the secret is stored. A row is therefore enough to revoke
 * a phone and never enough to impersonate one, which is the property that lets
 * the device list render in the browser at all.
 *
 * Modelled on the policy-analysis share table (since removed) rather than
 * invented: token hash under a
 * unique index, a lifetime that cannot be omitted, an explicit `revokedAt`, and
 * use accounting. Drive's first capability table had a nullable expiry and
 * never wrote it, so every link it minted was permanent and unkillable; a
 * credential that reaches chat and the whole news desk is at least as sensitive.
 */
export const nativeCredentials = pgTable('native_credentials', {
  id: uuid('id').primaryKey().defaultRandom(),
  kind: text('kind').notNull(),
  /** Lower-cased owner email — the identity the site's allow-list speaks in. */
  ownerEmail: text('owner_email').notNull(),
  tokenHash: text('token_hash').notNull(),
  /** `SR iPhone` — what the device list calls this row. */
  label: text('label'),
  createdAt: timestamp('created_at', { withTimezone: true }).notNull().defaultNow(),
  expiresAt: timestamp('expires_at', { withTimezone: true }).notNull(),
  revokedAt: timestamp('revoked_at', { withTimezone: true }),
  lastUsedAt: timestamp('last_used_at', { withTimezone: true }),
  useCount: integer('use_count').notNull().default(0),
  /**
   * The APNs device token this phone registered, hex. On the credential row
   * because a push is addressed to a PHONE, and revoking the phone must stop
   * its pushes in the same write. Null until the app registers; cleared when
   * Apple answers that the token is dead. See `$lib/server/push-devices`.
   */
  notificationDetails: boolean('notification_details').notNull().default(false),
  liveActivityEnabled: boolean('live_activity_enabled').notNull().default(false),
  apnsToken: text('apns_token'),
  /** 'production' (TestFlight, App Store) or 'sandbox' (an Xcode build). */
  apnsEnv: text('apns_env'),
  apnsTokenAt: timestamp('apns_token_at', { withTimezone: true }),
  /**
   * ActivityKit's push-to-START token for the family-journey Live Activity:
   * what lets the site put a journey on this phone's Lock Screen while the app
   * is closed. Separate from `apnsToken` — Apple issues a different one per
   * activity type. See `$lib/home/presence/live-journey`.
   */
  laStartToken: text('la_start_token'),
  laStartTokenAt: timestamp('la_start_token_at', { withTimezone: true }),
  /**
   * What the phone last said it was running, from the X-SR-App / X-SR-Device
   * headers the app sends on every request (`$lib/server/native-telemetry`),
   * stamped by `touchDevice`. Null from a build older than the headers. On
   * the credential rather than a table of its own because a credential IS a
   * phone here: revoking it takes the record with it. `appSeenAt` is when
   * this build was first seen — "running 136 since Tuesday".
   */
  appVersion: text('app_version'),
  appBuild: integer('app_build'),
  appCommit: text('app_commit'),
  /** 'testflight' | 'adhoc' | 'xcode' — how the copy got onto the phone. */
  appChannel: text('app_channel'),
  appSeenAt: timestamp('app_seen_at', { withTimezone: true }),
  osVersion: text('os_version'),
  deviceModel: text('device_model'),
  deviceName: text('device_name'),
  /**
   * The public half of the P-256 key in this phone's Secure Enclave, which
   * signs only after Face ID: how the site knows its owner, and not just his
   * phone, said yes (`$lib/security/presence-proof`). Written once per pairing by
   * `$lib/server/presence` and never replaced, so a stolen token cannot put
   * its own key here; pairing again makes a new row and a new key.
   */
  presenceKey: text('presence_key'),
  presenceKeyAt: timestamp('presence_key_at', { withTimezone: true }),
}, (t) => [
  uniqueIndex('native_credentials_token_hash_idx').on(t.tokenHash),
  index('native_credentials_owner_kind_idx').on(t.ownerEmail, t.kind),
]);

/**
 * A phone enrolled for the ad-hoc copy of the iPhone app: the UDID a join
 * link's one-time profile posted back (`/app/<code>/profile`), and whose
 * phone it is — the join link is minted for one person and signed over
 * their address (`$lib/server/adhoc-install`). The developer account and the
 * ad-hoc build know the phone only by `name`; this is the row that ties the
 * name to a person. Removal is a stamp, not a delete: a UDID stays in the
 * signing profile until the build after it is dropped.
 */
export const appDevice = pgTable(
  'app_device',
  {
    id: uuid('id').primaryKey().defaultRandom(),
    udid: text('udid').notNull(),
    email: text('email').notNull(),
    /** "Rory's iPhone" — what the developer account calls it (`joinDeviceName`). */
    name: text('name').notNull(),
    product: text('product'),
    osVersion: text('os_version'),
    enrolledAt: timestamp('enrolled_at', { withTimezone: true }).notNull().defaultNow(),
    /** When a build including it was last started from here. */
    lastBuildAt: timestamp('last_build_at', { withTimezone: true }),
    removedAt: timestamp('removed_at', { withTimezone: true }),
  },
  (t) => [uniqueIndex('app_device_udid_idx').on(t.udid), index('app_device_email_idx').on(t.email)],
);

/**
 * One thing worth telling the owner about, and how it was told.
 *
 * Until now "notify" meant one thing: put it on WhatsApp. `push.ts` is a pair of
 * empty functions left behind when web push was retired, so every alert the site
 * raises — an intel hit, a failed run, a deploy — goes to the same phone number
 * whether it is urgent or merely interesting, and there is no record afterwards
 * of what was sent.
 *
 * This is the ledger. A row is written BEFORE any channel is attempted, so an
 * alert that WhatsApp drops still exists to be read; and each channel stamps its
 * own column, so changing where a category is routed can never re-send what has
 * already gone out. `nativeAt` is a COLLECTION time, not a delivery time — the
 * iPhone has no push certificate, so it pulls this list on a background refresh
 * and raises a local notification itself. The distinction matters when reading
 * the ledger back: a row with `nativeAt` set is one the phone has taken
 * responsibility for, not one a person has necessarily seen.
 *
 * `dedupeKey` is what stops a watcher that runs every fifteen minutes from
 * saying the same thing every fifteen minutes. It is deliberately not unique —
 * the same key SHOULD be able to recur tomorrow — so the window is applied in
 * the query, not by the database.
 */
export const notificationEvents = pgTable('notification_events', {
  id: uuid('id').primaryKey().defaultRandom(),
  /** One of `$lib/server/notify/categories`. Text, not an enum: adding a
   *  category must not be a schema migration. */
  category: text('category').notNull(),
  title: text('title').notNull(),
  body: text('body').notNull(),
  /** Where to go to act on it. Relative to the site root. */
  url: text('url'),
  severity: text('severity').notNull().default('info'),
  dedupeKey: text('dedupe_key'),
  /** Anything the phone should show but not re-fetch — a figure, a count. */
  data: jsonb('data').$type<Record<string, unknown>>(),
  createdAt: timestamp('created_at', { withTimezone: true }).notNull().defaultNow(),
  /** When WhatsApp accepted it. Null means never routed there, or it failed. */
  whatsappAt: timestamp('whatsapp_at', { withTimezone: true }),
  /** When the phone collected it. See the note above: collection, not reading. */
  nativeAt: timestamp('native_at', { withTimezone: true }),
  /**
   * When the push dispatcher took this row, whether or not Apple then delivered
   * it. Claimed once, so two processes never push the same alert twice; a row
   * whose push reached no phone keeps `nativeAt` null and is pulled as before.
   */
  pushedAt: timestamp('pushed_at', { withTimezone: true }),
  readAt: timestamp('read_at', { withTimezone: true }),
}, (t) => [
  index('notification_events_created_idx').on(t.createdAt),
  // The phone's poll is "everything routed native and not yet collected,
  // newest first" — a partial index would be tighter, but drizzle-kit does not
  // declare those and a hand-written one would drift out of this file.
  index('notification_events_native_idx').on(t.nativeAt, t.createdAt),
  index('notification_events_dedupe_idx').on(t.dedupeKey, t.createdAt),
]);

/**
 * Where each category goes, and how often it is allowed to.
 *
 * One row per category, created on demand from the catalogue's defaults — an
 * absent row means "the default", so a new category needs no backfill and a
 * reset is a DELETE.
 *
 * `minIntervalSeconds` is the floor John asked for on health: a metric that
 * moves all day must not be allowed to buzz all day. It is enforced against
 * `lastRaisedAt` at the point the event is RAISED, not at the point it is
 * delivered, because the cheapest thing to do with a notification nobody should
 * get is not to write it down.
 */
export const notificationRoutes = pgTable('notification_routes', {
  category: text('category').primaryKey(),
  whatsapp: boolean('whatsapp').notNull().default(true),
  native: boolean('native').notNull().default(true),
  minIntervalSeconds: integer('min_interval_seconds').notNull().default(0),
  lastRaisedAt: timestamp('last_raised_at', { withTimezone: true }),
  updatedAt: timestamp('updated_at', { withTimezone: true }).notNull().defaultNow(),
});

/**
 * The last health reading the phone was told about.
 *
 * A single row (`id = 'health'`), holding the fingerprint of the figures at the
 * moment a notification was raised. The watcher compares the current
 * fingerprint against it; identical means nothing moved and nothing is said,
 * which is what makes a fifteen-minute poll safe behind a three-hour floor.
 *
 * Kept here rather than in `notification_events.data` because the question
 * "what did it say last time" must survive the ledger being pruned.
 */
export const notificationWatermarks = pgTable('notification_watermarks', {
  id: text('id').primaryKey(),
  fingerprint: text('fingerprint').notNull(),
  snapshot: jsonb('snapshot').$type<Record<string, unknown>>(),
  updatedAt: timestamp('updated_at', { withTimezone: true }).notNull().defaultNow(),
});

/**
 * Every platform event, written down as it is emitted (`$lib/events`).
 *
 * The bus is an in-process EventEmitter, so before this an event existed only
 * for the instant it was delivered: nothing could say what fired, when, or
 * whether anything was listening. The row is written best-effort by `emit()`
 * and stamped `dispatched_at` once the dispatcher has matched it against the
 * event schedules — a row with it still null was emitted in a process with no
 * dispatcher (the run worker) or while dispatch failed. Kept 30 days, pruned by
 * the heartbeat engine's hourly housekeeping.
 */
export const platformEvents = pgTable('platform_events', {
  id: uuid('id').primaryKey(),
  /** A `$lib/events/catalogue` type. Text, not an enum: a new event is not a migration. */
  type: text('type').notNull(),
  payload: jsonb('payload').$type<Record<string, unknown>>().notNull(),
  /** Where it was raised — a producer name, e.g. `run-finalise`, `notifyOwner`. */
  source: text('source'),
  /** How many event→workflow hops led here (see event-bus MAX_CHAIN_DEPTH). */
  chainDepth: integer('chain_depth').notNull().default(0),
  /** The workflow whose run raised it, when one did. */
  originWorkflowId: text('origin_workflow_id'),
  createdAt: timestamp('created_at', { withTimezone: true }).notNull().defaultNow(),
  dispatchedAt: timestamp('dispatched_at', { withTimezone: true }),
}, (t) => [
  index('platform_events_created_idx').on(t.createdAt),
  index('platform_events_type_created_idx').on(t.type, t.createdAt),
]);

// What the household said to Alexa, and what Alexa said back.
//
// Read from Home Assistant's `alexa_devices` voice event entities (one per
// Echo) by the `voice-sync` heartbeat. The key is `<entity>|<event time>`: the
// event entity's state IS the time it fired, so a re-read of an overlapping
// history window lands on the same key and is dropped. Owner-only — this is the
// whole family's speech, and nothing public reads it.
//
// `topic` is filled later by `voice-topics` from a fixed vocabulary
// (`VOICE_TOPICS` in $lib/voice/types); null means not yet tagged.
export const alexaUtterances = pgTable(
  'alexa_utterances',
  {
    id: text('id').primaryKey(),
    entityId: text('entity_id').notNull(),
    /** Friendly name without HA's " Voice event" suffix — "John's Echo Studio". */
    device: text('device').notNull(),
    /** HA area of the device when it has one — "Kitchen". */
    room: text('room'),
    occurredAt: timestamp('occurred_at', { withTimezone: true }).notNull(),
    command: text('command').notNull(),
    reply: text('reply'),
    /** Amazon's own intent name, when it sends one. */
    intent: text('intent'),
    /** Alexa voice ID's guess at the speaker; null when it did not recognise them. */
    personName: text('person_name'),
    personType: text('person_type'),
    topic: text('topic'),
    firstSeenAt: timestamp('first_seen_at', { withTimezone: true }).notNull().defaultNow(),
  },
  (t) => [
    index('alexa_utterances_occurred_idx').on(t.occurredAt),
    index('alexa_utterances_device_occurred_idx').on(t.device, t.occurredAt),
  ],
);

export type AlexaUtterance = typeof alexaUtterances.$inferSelect;

// Everything else the Echos report through Home Assistant, one row per change:
// room temperature and light, motion, the next alarm / timer / reminder each
// device holds, and what it is playing. Filled by `alexa-signals-sync` from HA
// history, keyed `<entity>|<time of change>` like `alexa_utterances`, and only
// a CHANGE is stored — HA's history also re-emits the same value on attribute
// churn and at every window start.
//
// `value` carries the number (°C, lux); `text` the rest — 'on'/'off' for
// motion, the ISO due time for alarm/timer/reminder (a row is a NEW due time;
// HA cannot tell "cleared" from "offline", so clearing is not recorded), the
// track title for media with artist and album in `detail`.
export const alexaSignals = pgTable(
  'alexa_signals',
  {
    id: text('id').primaryKey(),
    entityId: text('entity_id').notNull(),
    /** 'temperature' | 'illuminance' | 'motion' | 'alarm' | 'timer' | 'reminder' | 'media' */
    kind: text('kind').notNull(),
    device: text('device').notNull(),
    room: text('room'),
    occurredAt: timestamp('occurred_at', { withTimezone: true }).notNull(),
    value: doublePrecision('value'),
    text: text('text'),
    detail: jsonb('detail').$type<Record<string, unknown>>(),
    firstSeenAt: timestamp('first_seen_at', { withTimezone: true }).notNull().defaultNow(),
  },
  (t) => [
    index('alexa_signals_kind_occurred_idx').on(t.kind, t.occurredAt),
    index('alexa_signals_entity_occurred_idx').on(t.entityId, t.occurredAt),
  ],
);

export type AlexaSignal = typeof alexaSignals.$inferSelect;

// ── Family steps + tasks (spec: docs/superpowers/specs/2026-09-28-family-steps-and-tasks.md) ──
//
// One row per person per London day: their step count from the iPhone app's
// pilot, upserted by the `family-steps` heartbeat. Kept as history, so
// yesterday's winner is a read. `updated_at` moves only when the COUNT moves —
// it is when they reached this number, and it breaks a tie at the top (who
// got there first). `checked_at` is the last time the poll looked at all.
export const familyStepsDay = pgTable(
  'family_steps_day',
  {
    day: date('day', { mode: 'string' }).notNull(),
    email: text('email').notNull(),
    steps: integer('steps').notNull(),
    updatedAt: timestamp('updated_at', { withTimezone: true }).notNull().defaultNow(),
    checkedAt: timestamp('checked_at', { withTimezone: true }).notNull().defaultNow(),
  },
  (t) => [primaryKey({ columns: [t.day, t.email] })],
);

export type FamilyStepsDay = typeof familyStepsDay.$inferSelect;

// Pushes the steps board has sent: `dethroned` (at most two a day per person)
// and `standings` (the 4pm place, one a day per person). The cap and the
// dedupe both read this.
export const familyStepsEvent = pgTable(
  'family_steps_event',
  {
    id: serial('id').primaryKey(),
    day: date('day', { mode: 'string' }).notNull(),
    email: text('email').notNull(),
    /** 'dethroned' | 'standings' */
    kind: text('kind').notNull(),
    at: timestamp('at', { withTimezone: true }).notNull().defaultNow(),
  },
  (t) => [index('family_steps_event_day_email_idx').on(t.day, t.email, t.kind)],
);

// The family task list. Status: open → done (awaiting a parent) → confirmed,
// or back to open with a note; `deleted` is a soft delete. A confirmed task's
// reward is OWED until a parent marks it paid.
export const familyTask = pgTable(
  'family_task',
  {
    id: uuid('id').primaryKey().defaultRandom(),
    title: text('title').notNull(),
    notes: text('notes'),
    deadline: date('deadline', { mode: 'string' }),
    assigneeEmail: text('assignee_email'),
    createdByEmail: text('created_by_email').notNull(),
    /** 'open' | 'done' | 'confirmed' | 'deleted' */
    status: text('status').notNull().default('open'),
    doneByEmail: text('done_by_email'),
    doneAt: timestamp('done_at', { withTimezone: true }),
    sentBackNote: text('sent_back_note'),
    sentBackAt: timestamp('sent_back_at', { withTimezone: true }),
    confirmedByEmail: text('confirmed_by_email'),
    confirmedAt: timestamp('confirmed_at', { withTimezone: true }),
    /** 'cash' | 'day_out' | 'game_time' | 'lunch_out' | 'other' */
    rewardKind: text('reward_kind'),
    rewardPence: integer('reward_pence'),
    rewardNote: text('reward_note'),
    rewardPaidAt: timestamp('reward_paid_at', { withTimezone: true }),
    rewardPaidByEmail: text('reward_paid_by_email'),
    createdAt: timestamp('created_at', { withTimezone: true }).notNull().defaultNow(),
    updatedAt: timestamp('updated_at', { withTimezone: true }).notNull().defaultNow(),
  },
  (t) => [index('family_task_status_idx').on(t.status)],
);

export type FamilyTask = typeof familyTask.$inferSelect;

// The family backlog: links, videos and ideas anyone in the family shares
// into the iPhone app ("Share → SR") for the family to watch, read or do
// together. `canonical_url` is the link with its tracking parameters removed,
// so the same video shared twice is one row. `for_email` null = everyone.
// `status`: 'new' → 'done' (watched/read/done) or 'dismissed' (not for us),
// either back to 'new'; 'deleted' is a soft delete.
export const familyBacklogItem = pgTable(
  'family_backlog_item',
  {
    id: uuid('id').primaryKey().defaultRandom(),
    /** 'video' | 'page' | 'idea' */
    kind: text('kind').notNull(),
    url: text('url'),
    canonicalUrl: text('canonical_url'),
    /** 'youtube' | 'tiktok' | 'instagram' | 'web' — null for an idea */
    provider: text('provider'),
    title: text('title'),
    siteName: text('site_name'),
    thumbnailUrl: text('thumbnail_url'),
    note: text('note'),
    forEmail: text('for_email'),
    addedByEmail: text('added_by_email').notNull(),
    /** 'new' | 'done' | 'dismissed' | 'deleted' */
    status: text('status').notNull().default('new'),
    doneByEmail: text('done_by_email'),
    doneAt: timestamp('done_at', { withTimezone: true }),
    /** The family task an idea was turned into (`family_task.id`), if it was. */
    taskId: uuid('task_id'),
    createdAt: timestamp('created_at', { withTimezone: true }).notNull().defaultNow(),
    updatedAt: timestamp('updated_at', { withTimezone: true }).notNull().defaultNow(),
  },
  (t) => [
    index('family_backlog_item_status_idx').on(t.status, t.createdAt),
    index('family_backlog_item_canonical_idx').on(t.canonicalUrl),
  ],
);

export type FamilyBacklogItem = typeof familyBacklogItem.$inferSelect;

// One person's answer to a backlog item: an emoji from msg family's quick set.
// One per person per item; a second replaces the first. No foreign key — the
// item is soft-deleted, never removed, except by account erasure, which
// deletes these with it.
export const familyBacklogReaction = pgTable(
  'family_backlog_reaction',
  {
    itemId: uuid('item_id').notNull(),
    email: text('email').notNull(),
    emoji: text('emoji').notNull(),
    createdAt: timestamp('created_at', { withTimezone: true }).notNull().defaultNow(),
  },
  (t) => [primaryKey({ columns: [t.itemId, t.email] })],
);

// Who wants the backlog's evening round-up (off unless they turn it on), and
// the London day it last went, so a second tick that evening sends nothing.
export const familyBacklogPref = pgTable('family_backlog_pref', {
  email: text('email').primaryKey(),
  digest: boolean('digest').notNull().default(false),
  digestSentOn: date('digest_sent_on', { mode: 'string' }),
  updatedAt: timestamp('updated_at', { withTimezone: true }).notNull().defaultNow(),
});

// The family alarm: one row per "raise the alarm" pressed on the iPhone app.
// Written by `$lib/family/alarm.server`; every other family member's phone is
// pushed and `GET /api/native/family/alarm` lists the active ones (raised in
// the last 30 minutes, not stood down) for phones that cannot be pushed.
export const familyAlarm = pgTable(
  'family_alarm',
  {
    id: uuid('id').primaryKey().defaultRandom(),
    fromEmail: text('from_email').notNull(),
    /** The name shown at the time, so the list reads without the roster. */
    fromName: text('from_name').notNull(),
    /** 'siren' | 'morse' — which sound the phones ring with; 'quiet' — the Bat phone (default sound, per-recipient text). */
    kind: text('kind').notNull(),
    message: text('message'),
    lat: doublePrecision('lat'),
    lon: doublePrecision('lon'),
    accuracy: doublePrecision('accuracy'),
    /** The sender's battery when pressed, 0–1, and where they said they were — both optional. */
    battery: doublePrecision('battery'),
    place: text('place'),
    /** People (not phones) it was addressed to, and phones Apple accepted it for. */
    recipientCount: integer('recipient_count').notNull().default(0),
    pushedCount: integer('pushed_count').notNull().default(0),
    createdAt: timestamp('created_at', { withTimezone: true }).notNull().defaultNow(),
    cancelledAt: timestamp('cancelled_at', { withTimezone: true }),
    cancelledByEmail: text('cancelled_by_email'),
  },
  (t) => [index('family_alarm_created_idx').on(t.createdAt), index('family_alarm_from_idx').on(t.fromEmail, t.createdAt)],
);

export type FamilyAlarm = typeof familyAlarm.$inferSelect;

// "msg family" in the iPhone app's chat: a message pushed to every other
// family member's phone, and their replies (an emoji or a line of text) under
// it. Written by `$lib/family/messages.server`; a reply's push goes to the
// message's sender only. `reply_to` is null on a message, its id on a reply.
export const familyMessage = pgTable(
  'family_message',
  {
    id: uuid('id').primaryKey().defaultRandom(),
    fromEmail: text('from_email').notNull(),
    /** The name shown at the time, so the list reads without the roster. */
    fromName: text('from_name').notNull(),
    body: text('body').notNull(),
    replyTo: uuid('reply_to'),
    /** People (not phones) it was addressed to, and phones Apple accepted it for. */
    recipientCount: integer('recipient_count').notNull().default(0),
    pushedCount: integer('pushed_count').notNull().default(0),
    createdAt: timestamp('created_at', { withTimezone: true }).notNull().defaultNow(),
  },
  (t) => [
    index('family_message_created_idx').on(t.createdAt),
    index('family_message_reply_idx').on(t.replyTo),
    index('family_message_from_idx').on(t.fromEmail, t.createdAt),
  ],
);

export type FamilyMessage = typeof familyMessage.$inferSelect;

const bytea = customType<{ data: Buffer; driverData: Buffer }>({
  dataType() {
    return 'bytea';
  },
});

// A family member's photo of themselves, shown in place of their initials
// circle on the iPhone app's steps board, messages and map. One row a person,
// keyed by lower-cased email — the owner's addresses are one person, stored
// under the first allow-listed one. A JPEG of at most 300 KB (checked by
// `$lib/family/photos`); `version` is a short hash of the bytes, so a phone
// re-downloads only when it changes.
export const familyPhoto = pgTable('family_photo', {
  email: text('email').primaryKey(),
  image: bytea('image').notNull(),
  version: text('version').notNull(),
  updatedAt: timestamp('updated_at', { withTimezone: true }).notNull().defaultNow(),
});

// "That's wrong" on a family forecast's next move — a long press in the app
// ("Katie isn't going to the station"). `$lib/home/presence/forecast` reads
// these back: the move is not offered again that day, and each such day
// counts against the routine's share. `subject` is the trail subject; `date`
// the local date it was said on.
export const forecastFeedback = pgTable(
  'forecast_feedback',
  {
    id: uuid('id').primaryKey().defaultRandom(),
    subject: text('subject').notNull(),
    /** 'routine' | 'arriving' — which kind of next move was wrong. */
    kind: text('kind').notNull(),
    routineId: text('routine_id'),
    departedAt: text('departed_at'),
    /** Where the move said they were going, for reading the list back. */
    toPlace: text('to_place'),
    date: text('date').notNull(),
    note: text('note'),
    reporterEmail: text('reporter_email').notNull(),
    createdAt: timestamp('created_at', { withTimezone: true }).notNull().defaultNow(),
  },
  (t) => [index('forecast_feedback_created_idx').on(t.createdAt), index('forecast_feedback_subject_idx').on(t.subject, t.date)],
);

export type ForecastFeedback = typeof forecastFeedback.$inferSelect;

// Every finished round of a family game, one row per contender — what the
// games leaderboard (daily / weekly / all-time bests) reads. Written once per
// round by `$lib/games/results.server` when a room reaches `finished`; a replay
// of the same round is a no-op on the unique key. `player_id` is the games'
// keyed hash of the email (`playerId`), never the address itself.
export const gameResults = pgTable(
  'game_results',
  {
    id: serial('id').primaryKey(),
    /** A `GameId` from `$lib/games/catalogue`. */
    game: text('game').notNull(),
    roomId: text('room_id').notNull(),
    /** 1 for a room's first finish, 2 after "Play again", and so on. */
    round: integer('round').notNull(),
    playerId: text('player_id').notNull(),
    /** The name shown at the time, so the board reads without the roster. */
    playerName: text('player_name').notNull(),
    /** Null for a game with no numeric score (Liar's Dice): it ranks by wins. */
    score: integer('score'),
    rank: integer('rank').notNull(),
    won: boolean('won').notNull(),
    /** Contenders in the round; 1 is a solo game, which nobody wins. */
    players: integer('players').notNull(),
    difficulty: text('difficulty').notNull(),
    /** What the host picked that changes what is reachable (Boggle's size and time), plus `label`. */
    options: jsonb('options').notNull().default(sql`'{}'::jsonb`),
    finishedAt: timestamp('finished_at', { withTimezone: true }).notNull().defaultNow(),
  },
  (t) => [
    uniqueIndex('game_results_room_round_player_idx').on(t.roomId, t.round, t.playerId),
    index('game_results_game_finished_idx').on(t.game, t.finishedAt),
    index('game_results_player_game_idx').on(t.playerId, t.game),
  ],
);

export type GameResult = typeof gameResults.$inferSelect;

// Durable game rooms (`$lib/games/rooms.server`): a game that declares
// `durable` in its rules has its room written here after every accepted
// change, so a deploy is a pause rather than the end of the game. The
// in-memory registry stays the authority while the process is up; this is
// what survives a restart. Players are the games' keyed hash (`playerId`),
// never an email. Text key (the room id): there is no sequence to grant.
// Spec: docs/superpowers/specs/2026-10-22-family-games-durable-rooms.md.
export const gameRooms = pgTable(
  'game_rooms',
  {
    /** The room id the phones already hold: 'g_' + 12 hex. */
    id: text('id').primaryKey(),
    /** A `GameId` from `$lib/games/catalogue`. */
    game: text('game').notNull(),
    /** The game's `durable.schema` when `state` was written; a mismatch goes through `durable.revive`. */
    stateSchema: integer('state_schema').notNull().default(1),
    /** 'live' | 'async'. */
    pace: text('pace').notNull().default('live'),
    /** The room's `phase`, copied out for the lobby query and the sweep. */
    phase: text('phase').notNull(),
    /** Hashed player id (`playerId(email)`), never an email. */
    hostId: text('host_id').notNull(),
    /** Every id in `room.players`, any status (hashed). The lobby and erasure look up by containment. */
    playerIds: text('player_ids').array().notNull(),
    /** The whole room as the rules module holds it, hidden information included: never sent anywhere but `toWire`. */
    state: jsonb('state').notNull(),
    /** The registry's own bookkeeping for the room (invite and push marks, rounds recorded). */
    meta: jsonb('meta').notNull().default(sql`'{}'::jsonb`),
    /** Monotonic write counter; every write is compare-and-set on it. */
    version: integer('version').notNull(),
    /** `rules.deadline(room)` as a time, null when the room waits on people. The sweep's index. */
    dueAt: timestamp('due_at', { withTimezone: true }),
    createdAt: timestamp('created_at', { withTimezone: true }).notNull().defaultNow(),
    updatedAt: timestamp('updated_at', { withTimezone: true }).notNull().defaultNow(),
    /** Set when the room reaches `finished`; cleared by "Play again". Retention counts from it. */
    finishedAt: timestamp('finished_at', { withTimezone: true }),
    /** Set when the room reaches `closed`. A closed row is never rehydrated. */
    closedAt: timestamp('closed_at', { withTimezone: true }),
  },
  (t) => [
    // GIN: "which rooms contain this player" is containment over the array.
    index('game_rooms_player_ids_idx').using('gin', t.playerIds),
    index('game_rooms_due_idx').on(t.dueAt).where(sql`${t.closedAt} is null`),
    index('game_rooms_updated_idx').on(t.updatedAt),
  ],
);

export type GameRoomRow = typeof gameRooms.$inferSelect;

// Permission epochs survive removal/re-add; triggers in the security migration
// revoke device capabilities in the same transaction as access changes.
export const companionAccessVersion = pgTable('companion_access_version', {
  email: text('email').primaryKey(),
  version: bigint('version', { mode: 'number' }).notNull().default(1),
});
export const accessSecurityAudit = pgTable('access_security_audit', {
  id: bigint('id', { mode: 'number' }).primaryKey().generatedAlwaysAsIdentity(),
  at: timestamp('at', { withTimezone: true }).notNull().defaultNow(),
  email: text('email').notNull(),
  reason: text('reason').notNull(),
});

export const companionPrivacyReceipt = pgTable('companion_privacy_receipt', {
  jobId: text('job_id').primaryKey(),
  completedAt: timestamp('completed_at', { withTimezone: true }).notNull().defaultNow(),
});

export const companionDeletionFloor = pgTable('companion_deletion_floor', {
  email: text('email').primaryKey(),
  subject: text('subject'),
  deletedAt: timestamp('deleted_at', { withTimezone: true }).notNull(),
}, (t) => [index('companion_deletion_floor_subject_idx').on(t.subject)]);

// Daydream commissioning: an unauthorised proposal is not an executed action.
export const daydreamCommissions = pgTable('daydream_commissions', {
  id: uuid('id').primaryKey().defaultRandom(),
  principalId: text('principal_id').notNull(),
  thoughtId: text('thought_id').notNull().references(() => daydreamThoughts.id, { onDelete: 'cascade' }),
  backlogSlug: text('backlog_slug').notNull(),
  state: text('state').notNull().default('awaiting_approval'),
  revision: integer('revision').notNull().default(1),
  specHash: text('spec_hash').notNull(),
  spec: jsonb('spec').notNull(),
  approvedAt: timestamp('approved_at', { withTimezone: true }),
  approvedBy: text('approved_by'),
  attempts: integer('attempts').notNull().default(0),
  generation: integer('generation').notNull().default(0),
  workflowRunId: text('workflow_run_id'),
  result: jsonb('result'),
  lastError: text('last_error'),
  deferredUntil: timestamp('deferred_until', { withTimezone: true }),
  leaseToken: uuid('lease_token'),
  leaseUntil: timestamp('lease_until', { withTimezone: true }),
  createdAt: timestamp('created_at', { withTimezone: true }).notNull().defaultNow(),
  updatedAt: timestamp('updated_at', { withTimezone: true }).notNull().defaultNow(),
}, t => [
  unique('daydream_commissions_origin_unique').on(t.principalId, t.thoughtId, t.specHash),
  index('daydream_commissions_principal_updated_idx').on(t.principalId, t.updatedAt.desc()),
  check('daydream_commissions_state_check', sql`${t.state} IN ('awaiting_approval','deferred','declined','queued','running','needs_attention','completed','cancelled')`),
  check('daydream_commissions_revisions_check', sql`${t.revision}>0 AND ${t.attempts}>=0 AND ${t.generation}>=0`),
]);
export const daydreamCommissionEvents = pgTable('daydream_commission_events', {
  id: uuid('id').primaryKey().defaultRandom(),
  commissionId: uuid('commission_id').notNull().references(() => daydreamCommissions.id, { onDelete: 'cascade' }),
  sequence: integer('sequence').notNull(), kind: text('kind').notNull(), actor: text('actor').notNull(), summary: text('summary').notNull(),
  data: jsonb('data').notNull().default(sql`'{}'::jsonb`),
  createdAt: timestamp('created_at', { withTimezone: true }).notNull().defaultNow(),
}, t => [unique('daydream_commission_events_commission_id_sequence_key').on(t.commissionId, t.sequence)]);
export const daydreamCommissionCommands = pgTable('daydream_commission_commands', {
  principalId: text('principal_id').notNull(), operationKey: text('operation_key').notNull(),
  commissionId: uuid('commission_id').notNull().references(() => daydreamCommissions.id, { onDelete: 'cascade' }),
  inputHash: text('input_hash').notNull(),
  createdAt: timestamp('created_at', { withTimezone: true }).notNull().defaultNow(),
}, t => [primaryKey({ columns: [t.principalId, t.operationKey] })]);
export const daydreamCommissionOutbox = pgTable('daydream_commission_outbox', {
  id: uuid('id').primaryKey().defaultRandom(),
  commissionId: uuid('commission_id').notNull().references(() => daydreamCommissions.id, { onDelete: 'cascade' }),
  eventId: uuid('event_id').notNull().references(() => daydreamCommissionEvents.id, { onDelete: 'cascade' }),
  kind: text('kind').notNull(), payload: jsonb('payload').notNull(), attempts: integer('attempts').notNull().default(0),
  availableAt: timestamp('available_at', { withTimezone: true }).notNull().defaultNow(),
  deliveredAt: timestamp('delivered_at', { withTimezone: true }), lastError: text('last_error'),
}, t => [unique('daydream_commission_outbox_event_id_kind_key').on(t.eventId, t.kind),
  check('daydream_commission_outbox_kind_check', sql`${t.kind} IN ('notification','dispatch')`),
  index('daydream_commission_outbox_pending_idx').on(t.availableAt).where(sql`${t.deliveredAt} IS NULL`),
]);

// ── Trips — planner on the site, companion on the phone (2026-10-13) ────────
// Spec: docs/superpowers/specs/2026-10-13-trips.md; shapes: $lib/trips/model.
// Wishes, stays and bookings are CONSTRAINTS; `trip_plan` holds SOLVED plan
// versions, append-only, never edited by hand. Owner only until phase 5 (D2),
// so `owner_email` is always an allow-listed owner. No foreign keys, as the
// family tables: `$lib/trips/store.server` deletes a trip's rows together.
export const trip = pgTable(
  'trip',
  {
    id: uuid('id').primaryKey().defaultRandom(),
    ownerEmail: text('owner_email').notNull(),
    title: text('title').notNull(),
    destination: text('destination').notNull(),
    /** IANA zone; every local date/minute on the trip is in it. */
    timeZone: text('time_zone').notNull(),
    startDate: date('start_date', { mode: 'string' }).notNull(),
    endDate: date('end_date', { mode: 'string' }).notNull(),
    /** 'relaxed' | 'normal' | 'packed' */
    pace: text('pace').notNull().default('normal'),
    /** TravelMode[] */
    modes: jsonb('modes').$type<string[]>().notNull().default(['walk']),
    /** 'draft' | 'planned' | 'active' | 'done' */
    status: text('status').notNull().default('draft'),
    notes: text('notes'),
    /** v2.1: { [LocalDate]: 'light' | 'normal' | 'full' } — how full each day should be. */
    dayLoads: jsonb('day_loads').$type<Partial<Record<string, 'light' | 'normal' | 'full'>>>(),
    /** The background research job's progress, for the page to poll. */
    research: jsonb('research').$type<Record<string, unknown>>(),
    /** v2: TripGuide — city know-how (getting around, taxis, tickets), model-written once. */
    guide: jsonb('guide').$type<Record<string, unknown>>(),
    /** v3: TravellerProfile — what the planner already knows (owner's memory, knowledge, family), with sources. */
    profile: jsonb('profile').$type<Record<string, unknown>>(),
    /** v8: Provenance (decisions.ts) — where each fact came from: you said / from your notes / found / assumed. */
    provenance: jsonb('provenance').$type<Record<string, unknown>>(),
    /** v8: PackSummary (decisions.ts) — the research pack's state, date facts and neighbourhoods; its places are trip_place rows. */
    pack: jsonb('pack').$type<Record<string, unknown>>(),
    /** v8.1: lower-cased emails of the people who turned this trip's question notifications off. */
    questionPushOff: jsonb('question_push_off').$type<string[]>(),
    createdAt: timestamp('created_at', { withTimezone: true }).notNull().defaultNow(),
    updatedAt: timestamp('updated_at', { withTimezone: true }).notNull().defaultNow(),
  },
  (t) => [index('trip_owner_idx').on(t.ownerEmail, t.startDate)],
);

export const tripStay = pgTable(
  'trip_stay',
  {
    id: uuid('id').primaryKey().defaultRandom(),
    tripId: uuid('trip_id').notNull(),
    name: text('name').notNull(),
    address: text('address'),
    lat: doublePrecision('lat').notNull(),
    lng: doublePrecision('lng').notNull(),
    fromDate: date('from_date', { mode: 'string' }).notNull(),
    toDate: date('to_date', { mode: 'string' }).notNull(),
    checkInMin: integer('check_in_min'),
    checkOutMin: integer('check_out_min'),
    createdAt: timestamp('created_at', { withTimezone: true }).notNull().defaultNow(),
  },
  (t) => [index('trip_stay_trip_idx').on(t.tripId)],
);

export const tripWish = pgTable(
  'trip_wish',
  {
    id: uuid('id').primaryKey().defaultRandom(),
    tripId: uuid('trip_id').notNull(),
    title: text('title').notNull(),
    /** { name, location: {lat,lng}, osmId, address } — OSM/Nominatim only, never a Mapbox result. */
    place: jsonb('place').$type<Record<string, unknown>>(),
    /** 'must' | 'nice' */
    priority: text('priority').notNull().default('nice'),
    durationSec: integer('duration_sec'),
    /** 'morning' | 'afternoon' | 'evening' | 'any' */
    partOfDay: text('part_of_day').notNull().default('any'),
    fixedDate: date('fixed_date', { mode: 'string' }),
    fixedStartMin: integer('fixed_start_min'),
    locked: boolean('locked').notNull().default(false),
    suggested: boolean('suggested').notNull().default(false),
    skipped: boolean('skipped').notNull().default(false),
    /** Facts (model.ts) — sources, checked date and unknowns travel with it. */
    facts: jsonb('facts').$type<Record<string, unknown>>(),
    note: text('note'),
    sortHint: integer('sort_hint').notNull().default(0),
    /** v2.1: 'lunch' | 'dinner' — this wish IS that day's meal (the automatic stop is dropped). */
    replacesMeal: text('replaces_meal'),
    /** v2: StopGuide — what to know when you're there, model-written from facts. */
    guide: jsonb('guide').$type<Record<string, unknown>>(),
    createdAt: timestamp('created_at', { withTimezone: true }).notNull().defaultNow(),
    updatedAt: timestamp('updated_at', { withTimezone: true }).notNull().defaultNow(),
  },
  (t) => [index('trip_wish_trip_idx').on(t.tripId)],
);

export const tripBooking = pgTable(
  'trip_booking',
  {
    id: uuid('id').primaryKey().defaultRandom(),
    tripId: uuid('trip_id').notNull(),
    wishId: uuid('wish_id'),
    title: text('title').notNull(),
    date: date('date', { mode: 'string' }),
    startMin: integer('start_min'),
    endMin: integer('end_min'),
    reference: text('reference'),
    url: text('url'),
    /** Drive file id for the ticket. */
    documentId: text('document_id'),
    /** 'to-book' | 'booked' | 'cancelled' */
    status: text('status').notNull().default('to-book'),
    createdAt: timestamp('created_at', { withTimezone: true }).notNull().defaultNow(),
    updatedAt: timestamp('updated_at', { withTimezone: true }).notNull().defaultNow(),
  },
  (t) => [index('trip_booking_trip_idx').on(t.tripId)],
);

// Append-only: a new edit is a new version. `matrix` is the TravelMatrix the
// plan was solved against — openrouteservice, Transitous or estimated figures
// only, never Mapbox (Product Terms §2.10.1; see the spec's D1 storage check).
export const tripPlan = pgTable(
  'trip_plan',
  {
    id: uuid('id').primaryKey().defaultRandom(),
    tripId: uuid('trip_id').notNull(),
    version: integer('version').notNull(),
    /** 'site' | 'phone' | 'replan' | 'seed' */
    source: text('source').notNull(),
    inputHash: text('input_hash').notNull(),
    plan: jsonb('plan').$type<Record<string, unknown>>().notNull(),
    matrix: jsonb('matrix').$type<Record<string, unknown>>(),
    changes: jsonb('changes').$type<string[]>().notNull().default([]),
    /** v8: TripConstraints (decisions.store.server) — the trip, stays, wishes, bookings and journeys this version was solved from, for undo and restore. */
    constraints: jsonb('constraints').$type<Record<string, unknown>>(),
    createdAt: timestamp('created_at', { withTimezone: true }).notNull().defaultNow(),
  },
  (t) => [unique('trip_plan_trip_version_key').on(t.tripId, t.version)],
);

// v2: the planning conversation. The trip is developed by talking to a model;
// `ops` are the TripOps it applied (or a form edit recorded as ops, role
// 'event'), `plan_version` the version that turn produced.
export const tripMessage = pgTable(
  'trip_message',
  {
    id: uuid('id').primaryKey().defaultRandom(),
    tripId: uuid('trip_id').notNull(),
    /** 'user' | 'assistant' | 'event' */
    role: text('role').notNull(),
    text: text('text').notNull(),
    ops: jsonb('ops').$type<unknown[]>().notNull().default([]),
    planVersion: integer('plan_version'),
    /** 'site' | 'phone' */
    surface: text('surface').notNull().default('site'),
    /** v3: ResearchStep[] — what the planner looked up during this turn. */
    research: jsonb('research').$type<unknown[]>(),
    /**
     * v5: who said it (lower-cased email; server-side only, never on the
     * wire). Each caller sees only their own thread; null on a `user` or
     * `assistant` row is the creator's (rows from before v5). `event` rows
     * with no author are plan changes, shown to the whole family.
     */
    authorEmail: text('author_email'),
    /** v5: the speaker's family roster id. */
    authorId: text('author_id'),
    createdAt: timestamp('created_at', { withTimezone: true }).notNull().defaultNow(),
  },
  (t) => [index('trip_message_trip_idx').on(t.tripId, t.createdAt)],
);

// v3: getting there and back — flights, trains and the like. The solver frames
// the arrival and departure days with them; times are local to each end.
export const tripTransport = pgTable(
  'trip_transport',
  {
    id: uuid('id').primaryKey().defaultRandom(),
    tripId: uuid('trip_id').notNull(),
    /** 'flight' | 'train' | 'coach' | 'ferry' | 'car' */
    kind: text('kind').notNull(),
    /** 'outbound' | 'return' | 'internal' */
    direction: text('direction').notNull(),
    carrier: text('carrier'),
    number: text('number'),
    /** { name, code, location, timeZone } — location from OpenStreetMap, never the model. */
    fromPlace: jsonb('from_place').$type<Record<string, unknown>>().notNull(),
    toPlace: jsonb('to_place').$type<Record<string, unknown>>().notNull(),
    departDate: date('depart_date', { mode: 'string' }).notNull(),
    departMin: integer('depart_min').notNull(),
    arriveDate: date('arrive_date', { mode: 'string' }).notNull(),
    arriveMin: integer('arrive_min').notNull(),
    /** 'stated' | 'researched' | 'live' */
    confidence: text('confidence').notNull().default('stated'),
    status: text('status'),
    delayMin: integer('delay_min'),
    bookingRef: text('booking_ref'),
    sources: jsonb('sources').$type<Array<{ url: string; title: string | null }>>().notNull().default([]),
    checkedAt: timestamp('checked_at', { withTimezone: true }),
    createdAt: timestamp('created_at', { withTimezone: true }).notNull().defaultNow(),
    updatedAt: timestamp('updated_at', { withTimezone: true }).notNull().defaultNow(),
  },
  (t) => [index('trip_transport_trip_idx').on(t.tripId)],
);

// v5: a family member's suggestion for a slot of a trip, waiting for a parent.
// `by_email` / `decided_by_email` never go on the wire (the phone gets roster
// ids and names); approving one adds the wish through the normal ops path.
export const tripSuggestion = pgTable(
  'trip_suggestion',
  {
    id: uuid('id').primaryKey().defaultRandom(),
    tripId: uuid('trip_id').notNull(),
    byEmail: text('by_email').notNull(),
    byId: text('by_id').notNull(),
    byName: text('by_name').notNull(),
    date: date('date', { mode: 'string' }).notNull(),
    /** 'morning' | 'lunch' | 'afternoon' | 'evening' */
    stage: text('stage').notNull(),
    /** WishDraft */
    wish: jsonb('wish').$type<Record<string, unknown>>().notNull(),
    note: text('note'),
    fitText: text('fit_text'),
    /** 'pending' | 'approved' | 'rejected' | 'withdrawn' */
    status: text('status').notNull().default('pending'),
    decidedByEmail: text('decided_by_email'),
    decidedById: text('decided_by_id'),
    decidedAt: timestamp('decided_at', { withTimezone: true }),
    createdAt: timestamp('created_at', { withTimezone: true }).notNull().defaultNow(),
  },
  (t) => [index('trip_suggestion_trip_idx').on(t.tripId, t.status)],
);

// What happened on the day, from the phone. Idempotent on the phone's clientId.
export const tripEvent = pgTable(
  'trip_event',
  {
    id: uuid('id').primaryKey().defaultRandom(),
    tripId: uuid('trip_id').notNull(),
    clientId: text('client_id').notNull(),
    kind: text('kind').notNull(),
    stopId: text('stop_id'),
    wishId: text('wish_id'),
    at: timestamp('at', { withTimezone: true }).notNull(),
    detail: jsonb('detail').$type<Record<string, unknown>>(),
    /** The plan version this event produced, for option-applied. */
    planVersion: integer('plan_version'),
    receivedAt: timestamp('received_at', { withTimezone: true }).notNull().defaultNow(),
  },
  (t) => [unique('trip_event_trip_client_key').on(t.tripId, t.clientId)],
);

// v8 (2026-10-21): propose, research, ask — shapes in $lib/trips/decisions.
// A proposal is a stored, checked change seen before it lands; accepting it
// replays `ops` exactly. Alternatives share `group_id`.
export const tripProposal = pgTable(
  'trip_proposal',
  {
    id: uuid('id').primaryKey().defaultRandom(),
    tripId: uuid('trip_id').notNull(),
    groupId: text('group_id').notNull(),
    /** 'shape' | 'day' | 'swap' | 'fill' | 'fix' | 'change' | 'replan' */
    kind: text('kind').notNull(),
    title: text('title').notNull(),
    why: text('why').notNull().default(''),
    /** ProposalScope */
    scope: jsonb('scope').$type<Record<string, unknown>>().notNull(),
    ops: jsonb('ops').$type<unknown[]>().notNull().default([]),
    /** PlanDiff */
    diff: jsonb('diff').$type<Record<string, unknown>>().notNull(),
    /** ProposalTradeoffs */
    tradeoffs: jsonb('tradeoffs').$type<Record<string, unknown>>().notNull(),
    evidence: jsonb('evidence').$type<Array<{ url: string; title: string | null }>>().notNull().default([]),
    /** { name, location } | null */
    place: jsonb('place').$type<Record<string, unknown>>(),
    image: jsonb('image').$type<Record<string, unknown>>(),
    packPlaceId: uuid('pack_place_id'),
    /** ShapeSummary | null */
    shape: jsonb('shape').$type<Record<string, unknown>>(),
    /** PlannedDay[] — only the days it changes, as solved. */
    preview: jsonb('preview').$type<unknown[]>().notNull().default([]),
    basedOnVersion: integer('based_on_version'),
    /** 'open' | 'accepted' | 'rejected' | 'superseded' | 'expired' */
    status: text('status').notNull().default('open'),
    reason: text('reason'),
    /** Who it was for / made by (server-side only, never on the wire). */
    authorEmail: text('author_email'),
    decidedByEmail: text('decided_by_email'),
    decidedAt: timestamp('decided_at', { withTimezone: true }),
    createdAt: timestamp('created_at', { withTimezone: true }).notNull().defaultNow(),
  },
  (t) => [index('trip_proposal_trip_idx').on(t.tripId, t.status), index('trip_proposal_group_idx').on(t.tripId, t.groupId)],
);

// v8: a short question with tap answers. Exists only when its answers solve to
// different plans; the default is assumed (and usually applied) meanwhile.
export const tripQuestion = pgTable(
  'trip_question',
  {
    id: uuid('id').primaryKey().defaultRandom(),
    tripId: uuid('trip_id').notNull(),
    /** Dedupe: one open question per key; a skipped key is not re-asked unless it changes. */
    key: text('key').notNull(),
    /** 'brief' | 'tie' | 'clash' | 'research' | 'reaction' | 'day' | 'after' | 'planner' */
    source: text('source').notNull(),
    prompt: text('prompt').notNull(),
    why: text('why').notNull().default(''),
    /** QuestionAnswer[] */
    answers: jsonb('answers').$type<unknown[]>().notNull(),
    defaultAnswerId: text('default_answer_id').notNull(),
    appliedDefault: boolean('applied_default').notNull().default(false),
    ifSkipped: text('if_skipped').notNull().default(''),
    /** { dates, stops } */
    affects: jsonb('affects').$type<Record<string, unknown>>().notNull(),
    impact: doublePrecision('impact').notNull().default(0),
    /** 'owner' | 'parents' | 'family' */
    audience: text('audience').notNull().default('owner'),
    deadline: date('deadline', { mode: 'string' }),
    /** 'open' | 'answered' | 'skipped' | 'expired' | 'withdrawn' */
    status: text('status').notNull().default('open'),
    answerId: text('answer_id'),
    answeredByEmail: text('answered_by_email'),
    answeredByName: text('answered_by_name'),
    /** { [answerId]: [{ email, name }] } — family votes (emails never on the wire). */
    votes: jsonb('votes').$type<Record<string, unknown>>().notNull().default({}),
    basedOnVersion: integer('based_on_version'),
    /** When it was last pushed as a notification (one a day at most). */
    pushedAt: timestamp('pushed_at', { withTimezone: true }),
    createdAt: timestamp('created_at', { withTimezone: true }).notNull().defaultNow(),
    answeredAt: timestamp('answered_at', { withTimezone: true }),
  },
  (t) => [index('trip_question_trip_idx').on(t.tripId, t.status), index('trip_question_key_idx').on(t.tripId, t.key)],
);

// v8: the research pack's places — found once when a trip starts, refreshed a
// week before, drawn on by every proposal, swap and idea. Places from
// OpenStreetMap only; facts carry their sources and the date checked.
export const tripPlace = pgTable(
  'trip_place',
  {
    id: uuid('id').primaryKey().defaultRandom(),
    tripId: uuid('trip_id').notNull(),
    name: text('name').notNull(),
    /** PackKind */
    kind: text('kind').notNull(),
    tags: jsonb('tags').$type<string[]>().notNull().default([]),
    /** { name, location, osmId, address } */
    place: jsonb('place').$type<Record<string, unknown>>().notNull(),
    why: text('why'),
    neighbourhood: text('neighbourhood'),
    durationMin: integer('duration_min'),
    indoor: boolean('indoor'),
    kidFriendly: boolean('kid_friendly'),
    costText: text('cost_text'),
    lessVisited: boolean('less_visited').notNull().default(false),
    bookingRequired: boolean('booking_required'),
    bookAheadDays: integer('book_ahead_days'),
    /** Facts (model.ts) */
    facts: jsonb('facts').$type<Record<string, unknown>>(),
    /** PlaceImage */
    image: jsonb('image').$type<Record<string, unknown>>(),
    wikidata: text('wikidata'),
    sources: jsonb('sources').$type<Array<{ url: string; title: string | null }>>().notNull().default([]),
    /** 'candidate' | 'planned' | 'rejected' */
    status: text('status').notNull().default('candidate'),
    rejectReason: text('reject_reason'),
    wishId: uuid('wish_id'),
    checkedAt: timestamp('checked_at', { withTimezone: true }),
    createdAt: timestamp('created_at', { withTimezone: true }).notNull().defaultNow(),
  },
  (t) => [index('trip_place_trip_idx').on(t.tripId, t.status)],
);

// v8: durable planner jobs. The work still runs in the process; its state,
// stages and result are here so a poll survives a restart (an interrupted job
// reads as failed, never as a 404) and Cancel is real (`cancel_requested`).
export const tripJob = pgTable(
  'trip_job',
  {
    id: uuid('id').primaryKey().defaultRandom(),
    tripId: uuid('trip_id'),
    ownerEmail: text('owner_email').notNull(),
    /** TripJobKind */
    kind: text('kind').notNull(),
    /** 'running' | 'done' | 'failed' | 'cancelled' */
    status: text('status').notNull().default('running'),
    /** JobStage[] */
    stages: jsonb('stages').$type<unknown[]>().notNull().default([]),
    result: jsonb('result').$type<unknown>(),
    error: text('error'),
    cancelRequested: boolean('cancel_requested').notNull().default(false),
    startedAt: timestamp('started_at', { withTimezone: true }).notNull().defaultNow(),
    updatedAt: timestamp('updated_at', { withTimezone: true }).notNull().defaultNow(),
    finishedAt: timestamp('finished_at', { withTimezone: true }),
  },
  (t) => [index('trip_job_owner_idx').on(t.ownerEmail, t.startedAt)],
);

// ==========================================
// Captures (2026-10-26)
// ==========================================
//
// A dictation or a recorded conversation from the iPhone app: the audio and an
// optional screenshot (both in the chat media store, `jkai_attachments`), the
// phone's transcript and diarized turns, and what the analysis pass made of
// them. Owner-only to start (`withDevice`), but every row carries the
// recorder's intel `space_id` so family can be added without a migration.
// Wire contract: SR-Main docs are the plan's CONTRACT.md (captures).
// A new table: scripts/migrations/2026-10-26-captures-runtime-grant.sql.
export const capture = pgTable(
  'capture',
  {
    /** `cap_<random>` */
    id: text('id').primaryKey(),
    /** The recorder's intel space — `OWNER_SPACE` for now. */
    spaceId: text('space_id').notNull(),
    /** The recorder's email, from the device credential. */
    principal: text('principal').notNull(),
    startedAt: timestamp('started_at', { withTimezone: true }).notNull(),
    endedAt: timestamp('ended_at', { withTimezone: true }),
    durationS: doublePrecision('duration_s'),
    /** `jkai_attachments.id` of the audio, once it has arrived. */
    audioUploadId: text('audio_upload_id'),
    transcript: text('transcript').notNull().default(''),
    /** 'phone' | 'server' */
    transcriptSource: text('transcript_source').notNull().default('phone'),
    /** CaptureTurn[] */
    turns: jsonb('turns').$type<unknown[]>().notNull().default([]),
    /** CaptureSpeaker[] */
    speakers: jsonb('speakers').$type<unknown[]>().notNull().default([]),
    screenUploadId: text('screen_upload_id'),
    /** CaptureScreen | null */
    screen: jsonb('screen').$type<Record<string, unknown> | null>(),
    /** { lat, lon, name? } | null */
    place: jsonb('place').$type<Record<string, unknown> | null>(),
    title: text('title'),
    summary: text('summary'),
    /** CaptureFlowItem[] */
    flow: jsonb('flow').$type<unknown[]>().notNull().default([]),
    /** CaptureEntity[] */
    entities: jsonb('entities').$type<unknown[]>().notNull().default([]),
    /** What the phone said it would upload and how it was started: { audio, screenshot, source, speakerCount, ownerSpeaker, appHint }. */
    intake: jsonb('intake').$type<Record<string, unknown>>().notNull().default({}),
    /** 'received' | 'analysing' | 'ready' | 'failed' */
    status: text('status').notNull().default('received'),
    error: text('error'),
    /** Null when the spend is unknown (an unpriced or subscription model) — never a measured zero. */
    analysisCostUsd: numeric('analysis_cost_usd', { precision: 12, scale: 6 }),
    createdAt: timestamp('created_at', { withTimezone: true }).notNull().defaultNow(),
    updatedAt: timestamp('updated_at', { withTimezone: true }).notNull().defaultNow(),
  },
  (t) => [index('capture_space_started_idx').on(t.spaceId, t.startedAt)],
);

export type Capture = typeof capture.$inferSelect;
export type NewCapture = typeof capture.$inferInsert;

/** One follow-up the analysis proposed for a capture. Nothing runs without a tap. */
export const captureAction = pgTable(
  'capture_action',
  {
    id: text('id').primaryKey(),
    captureId: text('capture_id').notNull().references(() => capture.id, { onDelete: 'cascade' }),
    spaceId: text('space_id').notNull(),
    /** 'todo_me' | 'todo_other' | 'research' | 'calendar' | 'followup' | 'remember' */
    kind: text('kind').notNull(),
    title: text('title').notNull(),
    detail: text('detail'),
    /** A speaker label or a name, for `todo_other`. */
    who: text('who'),
    dueAt: timestamp('due_at', { withTimezone: true }),
    params: jsonb('params').$type<Record<string, unknown>>().notNull().default({}),
    /** 'proposed' | 'approved' | 'dismissed' | 'done' | 'failed' | 'refused' */
    state: text('state').notNull().default('proposed'),
    refKind: text('ref_kind'),
    refId: text('ref_id'),
    error: text('error'),
    createdAt: timestamp('created_at', { withTimezone: true }).notNull().defaultNow(),
    decidedAt: timestamp('decided_at', { withTimezone: true }),
  },
  (t) => [index('capture_action_capture_idx').on(t.captureId)],
);

export type CaptureAction = typeof captureAction.$inferSelect;
