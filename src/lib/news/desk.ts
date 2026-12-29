import { getNewsFeed, MAX_NEWS_STORIES_PER_SOURCE, normalizeNewsLimit } from './sources';
import { getNewsStats, keptKeysFor, type NewsStats } from './stats';
import { listNewsFavourites } from './favourites';
import { currentWire, newSinceLastVisit, readingsFor, readKeysFor } from './store';
import { correlateStories } from './correlate';
import { loadAnchors } from './correlate.server';
import { lookFirst, pickHeadlines, type Brief, type First, type Thread } from './brief';
import { loadBriefState } from './brief.server';
import { pulses, type Pulse } from './pulse';
import { relevanceOf, type Relevance, type Verdict } from './relevance';
import { loadVerdicts } from './relevance.server';
import { NO_TASTE, topicsOf, withTaste, type Taste, type Topics } from './taste';
import { loadTaste } from './taste.server';
import { NEWS_SOURCES, NEWS_SOURCE_LABELS } from '$lib/constants/news-sources';
import type { NewsFeed, NewsSort, NewsStory, NewsView, NewsWireView } from './types';

/**
 * What the news desk IS, once, for every reader of it.
 *
 * Extracted from `/news/+page.server.ts` when the iPhone app became a second
 * consumer. It is one module rather than two loaders for the same reason
 * /health's taxonomy tiles and its dashboard share one `formTaxonomy`: the two
 * surfaces must keep printing the same counts, and the way that stops being
 * true is a second copy drifting a rule.
 *
 * Nothing in here is presentation. The phone and the desk disagree about layout
 * — a ledger row versus a 14-column table — and agree about what a story is,
 * which is the split this file draws.
 */

/** What a row needs to say why it surfaced, and nothing more. */
export interface StoryCorrelation {
  score: number;
  names: string[];
  why: string;
  /** What the knowledge base already holds on the strongest match. */
  evidence: { notes: number; lastSeen: string | null } | null;
}

/** The top of the page. */
export interface DeskBrief {
  /** When the words were written. Null until the first has been, or when the last is too old to print: the headlines are then the titles. */
  at: string | null;
  /** Empty when there is none. */
  lede: string;
  headlines: Brief['headlines'];
  threads: Thread[];
  overall: string;
  /** This reader's: unread, and worked out now. */
  first: First[];
  /** Of those stories, the ones already read. */
  read: string[];
  /** Every story the two name, which this view may not hold, and their figures. */
  stories: NewsStory[];
  pulses: Record<string, Pulse>;
  relevance: Record<string, number>;
  correlations: Record<string, StoryCorrelation>;
}

export interface NewsDesk {
  feed: NewsFeed;
  newSince: { count: number; since: string | null };
  stats: NewsStats;
  sort: NewsSort;
  limit: number;
  maxLimit: number;
  correlations: Record<string, StoryCorrelation>;
  anchorCount: number;
  readKeys: string[];
  keptKeys: string[];
  /** How popular and how quick each story is, by its key. */
  pulses: Record<string, Pulse>;
  /** How much each is about him, 0 to 1. Empty on anybody else's desk. */
  relevance: Record<string, number>;
  /** Stories this reader marked more (1) or less (-1) like this. */
  votes: Record<string, 1 | -1>;
  /** How many a topic they left out is keeping off this view, by topic. */
  leftOut: Array<{ word: string; stories: number }>;
  brief: DeskBrief;
}

export function parseNewsView(raw: string | null): NewsView {
  return raw === 'new' || raw === 'best' || raw === 'for-you' || raw === 'favourites'
    ? raw
    : 'top';
}

/**
 * Heat, not points, is what `best` defaults to.
 *
 * Raw scores are not comparable across wires and one wire reports none at all,
 * so a points default made "best" mean "best on the two wires that vote".
 */
export function parseNewsSort(raw: string | null, view: NewsView): NewsSort {
  if (raw === 'points' || raw === 'time' || raw === 'heat') return raw;
  return view === 'best' ? 'heat' : 'time';
}

/**
 * Correlated stories first, everything else in the order it already had.
 *
 * RANKS, never filters. A desk that hides what did not correlate loses the
 * serendipity that makes a wire worth reading at all, and gives you no way to
 * notice what it dropped — so the uncorrelated stories stay, below the fold.
 */
export function rankForYou(
  stories: readonly NewsStory[],
  relevance: Readonly<Record<string, number>>,
): NewsStory[] {
  return [...stories].sort((a, b) => (relevance[b.key] ?? 0) - (relevance[a.key] ?? 0) || b.heat - a.heat);
}

/** From here up a row says what it is about. Under it is "the same field", which places a story and is not worth a label. */
const SAID = 0.5;

/**
 * The name matches and what was read of each story, as one answer.
 *
 * A story read and found to be about something else loses its label: the match
 * was a coincidence. One that names nothing of his and bears on it gains one.
 */
export function weighRelevance(
  stories: readonly NewsStory[],
  named: Readonly<Record<string, StoryCorrelation>>,
  verdicts: Readonly<Record<string, Verdict>>,
  taste: Taste = NO_TASTE,
  topics: Topics = topicsOf(taste),
): { full: Record<string, Relevance>; relevance: Record<string, number>; correlations: Record<string, StoryCorrelation> } {
  const full: Record<string, Relevance> = {};
  const correlations: Record<string, StoryCorrelation> = {};
  for (const story of stories) {
    const { key } = story;
    const r = withTaste(story, relevanceOf(verdicts[key], named[key]), taste, topics);
    if (!r) continue;
    full[key] = r;
    if (r.names.length && (!r.judged || r.score >= SAID)) correlations[key] = { score: r.score, names: r.names, why: r.why, evidence: named[key]?.evidence ?? null };
  }
  return { full, relevance: Object.fromEntries(Object.entries(full).map(([k, r]) => [k, r.score])), correlations };
}

const NO_BRIEF: DeskBrief = { at: null, lede: '', headlines: [], threads: [], overall: '', first: [], read: [], stories: [], pulses: {}, relevance: {}, correlations: {} };
/** A summary older than this is yesterday's. */
const BRIEF_KEPT_MS = 20 * 3_600_000;

/**
 * The top of the page. It is the same whichever view is open, so it is read off
 * what the wires were last seen holding and not off the view's own stories.
 */
async function loadDeskBrief(opts: { ownerKey: string; ownerData: boolean; desk: readonly NewsStory[]; now: Date; taste: Taste; topics: Topics }): Promise<DeskBrief> {
  try {
    const { brief } = await loadBriefState();
    const written = brief && +opts.now - Date.parse(brief.at) < BRIEF_KEPT_MS ? brief : null;
    const keys = written?.headlines.map((h) => h.key) ?? [];
    const wire = await currentWire(keys, opts.now, opts.desk);
    // Nothing gathered lately: the page's own stories will do.
    const stories = wire.stories.length > keys.length ? wire.stories : [...opts.desk];
    const pulse = pulses(stories, wire.readings, +opts.now);
    const wanted = stories.filter((s) => !opts.topics.muted(s));
    const [read, weighed] = await Promise.all([
      readKeysFor(opts.ownerKey, wanted.map((s) => s.key)),
      relevanceFor(wanted, opts),
    ]);
    // One marked "less like this" is not one to open first, however big it is.
    const less = new Set(opts.taste.votes.filter((v) => v.way === -1).map((v) => v.key));
    const first = lookFirst(wanted.filter((s) => !less.has(s.key)), pulse, weighed.full, read);
    const by = new Map(wanted.map((s) => [s.key, s]));
    // The same words go to every reader, so one naming a topic this reader left out is not printed for them.
    const said = (text: string) => (opts.topics.mutedIn(text) ? '' : text);
    const headlines = written ? written.headlines.filter((h) => by.has(h.key) && said(h.line)) : pickHeadlines(wanted, pulse, +opts.now).map((s) => ({ key: s.key, line: s.title }));
    const shown = [...new Set([...first.map((f) => f.key), ...headlines.map((h) => h.key)])].flatMap((k) => by.get(k) ?? []);
    const only = <T>(all: Record<string, T>): Record<string, T> => Object.fromEntries(shown.flatMap((s) => (all[s.key] === undefined ? [] : [[s.key, all[s.key]]])));
    return {
      at: written?.at ?? null,
      // Where the summary names a topic they left out, the two biggest of what is left say it instead.
      lede: written ? said(written.lede) || headlines.slice(0, 2).map((h) => (/[.!?]$/.test(h.line) ? h.line : `${h.line}.`)).join(' ') : '',
      headlines,
      threads: (written?.threads ?? []).filter((t) => by.has(t.key) && said(t.says)),
      overall: said(written?.overall ?? ''),
      first,
      read: shown.filter((s) => read.has(s.key)).map((s) => s.key),
      stories: shown,
      pulses: only(pulse),
      relevance: only(weighed.relevance),
      correlations: only(weighed.correlations),
    };
  } catch (err) {
    console.error('[news] the top of the page:', err instanceof Error ? err.message : err);
    return NO_BRIEF;
  }
}

/** Both readings of these stories against his graph, and then the reader's own topics and marks. A member has only the last. */
async function relevanceFor(stories: readonly NewsStory[], who: { ownerData: boolean; taste: Taste; topics: Topics }): Promise<ReturnType<typeof weighRelevance> & { anchorCount: number }> {
  const [{ correlations, anchorCount }, verdicts] = who.ownerData
    ? await Promise.all([correlationsFor(stories), loadVerdicts().catch(() => ({}))])
    : [{ correlations: {}, anchorCount: 0 }, {}];
  return { ...weighRelevance(stories, correlations, verdicts, who.taste, who.topics), anchorCount };
}

async function correlationsFor(
  stories: readonly NewsStory[],
): Promise<{ correlations: Record<string, StoryCorrelation>; anchorCount: number }> {
  try {
    const { anchors } = await loadAnchors();
    if (anchors.length === 0) return { correlations: {}, anchorCount: 0 };
    // No limit: the page wants to know about every row it is going to draw,
    // not the top eight the tool answer wants.
    const correlated = correlateStories(stories, anchors, { limit: stories.length });
    return {
      anchorCount: anchors.length,
      correlations: Object.fromEntries(
        correlated.map((entry) => [
          entry.story.key,
          {
            score: entry.score,
            names: entry.matches.map((match) => match.anchor.name),
            why: entry.matches[0].anchor.why,
            evidence: entry.matches[0].anchor.evidence ?? null,
          },
        ]),
      ),
    };
  } catch (err) {
    console.error('[news] correlation failed:', err instanceof Error ? err.message : err);
    return { correlations: {}, anchorCount: 0 };
  }
}

/**
 * The whole desk for one reader.
 *
 * `ownerKey` is passed in rather than resolved here because the two callers
 * establish identity differently — the page from a browser session, the phone
 * from a paired device credential — and a module that reached for `locals`
 * could only ever serve the first.
 */
export async function loadNewsDesk(opts: {
  view: NewsView;
  sort: NewsSort;
  limit: number;
  force: boolean;
  ownerKey: string;
  /**
   * False for anyone but the owner: correlations read his research, intel and
   * memory, and "kept" / retained counts read his intel space. A member's desk
   * is the wire plus their own favourites and reads.
   */
  ownerData?: boolean;
  /** False when this read is not a visit to the news (`newSinceLastVisit`). */
  visit?: boolean;
  /** False for a reader that does not print the top of the page. */
  brief?: boolean;
}): Promise<NewsDesk> {
  const { view, sort, force, ownerKey } = opts;
  const ownerData = opts.ownerData ?? true;
  const limit = normalizeNewsLimit(opts.limit);

  const feedPromise: Promise<NewsFeed> =
    view === 'favourites'
      ? listNewsFavourites(ownerKey).then((stories) => ({
          view,
          stories,
          // Derived from the source list, not a hand-written triple — the old
          // literal would have under-reported the moment a fourth wire existed.
          sources: NEWS_SOURCES.map((source) => ({
            source,
            label: NEWS_SOURCE_LABELS[source],
            count: stories.filter((story) => story.source === source).length,
            ok: true,
            error: null,
          })),
          updatedAt: new Date().toISOString(),
          newSinceLast: 0,
          cached: true,
        }))
      : // `for-you` reorders the top wire rather than fetching its own.
        getNewsFeed(view === 'for-you' ? 'top' : (view as NewsWireView), { force, limit });

  const [whole, stats, taste] = await Promise.all([
    feedPromise,
    ownerData ? getNewsStats(ownerKey) : getNewsStats(ownerKey, { retained: false }),
    loadTaste(ownerKey),
  ]);
  const topics = topicsOf(taste);
  // A saved story stays saved: leaving out a topic is about what the wires bring.
  const out = new Map<string, number>();
  const shown = view === 'favourites' ? whole.stories : whole.stories.filter((s) => {
    const word = topics.muted(s);
    if (word) out.set(word, (out.get(word) ?? 0) + 1);
    return !word;
  });
  const feed = { ...whole, stories: shown };

  // All best-effort decoration on a desk that must render without any of it.
  const keys = whole.stories.map((story) => story.key);
  const now = new Date();
  const [weighed, readings, brief, readKeys, keptKeys, newSince] = await Promise.all([
    relevanceFor(feed.stories, { ownerData, taste, topics }),
    readingsFor(keys),
    opts.brief === false ? Promise.resolve(NO_BRIEF) : loadDeskBrief({ ownerKey, ownerData, desk: whole.stories, now, taste, topics }),
    readKeysFor(ownerKey, keys),
    ownerData ? keptKeysFor(keys) : Promise.resolve(new Set<string>()),
    // A saved list has no arrival time of its own — every row got there because
    // the owner put it there, so "new since you looked" is not a question about it.
    view === 'favourites'
      ? Promise.resolve({ count: 0, since: null })
      : newSinceLastVisit(ownerKey, feed.stories, opts.visit ?? true),
  ]);
  const { correlations, relevance, anchorCount } = weighed;

  const stories = view === 'for-you' ? rankForYou(feed.stories, relevance) : feed.stories;

  return {
    feed: { ...feed, view, stories, newSinceLast: newSince.count },
    newSince,
    stats,
    sort,
    limit,
    maxLimit: MAX_NEWS_STORIES_PER_SOURCE,
    correlations,
    anchorCount,
    readKeys: [...readKeys],
    keptKeys: [...keptKeys],
    // Against everything its wire holds, whatever this reader has left out.
    pulses: pulses(whole.stories, readings, +now),
    relevance,
    votes: Object.fromEntries(taste.votes.map((v) => [v.key, v.way])),
    leftOut: [...out].map(([word, n]) => ({ word, stories: n })),
    brief,
  };
}
