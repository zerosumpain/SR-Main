// src/lib/news/desk-wire.ts
//
// The desk as it is sent to a client that draws its own rows: the iPhone app
// (`/api/native/news`) and jkai's front page (`/api/news/desk`). One projection,
// so the two cannot come to say different things about a story.
//
// Three things are cut from what the web page gets, each because a narrow list
// cannot use them: the story `summary` (a paragraph the row never shows; the
// detail endpoint carries it), `tags` and `canonicalUrl` (a facet and a grouping
// key with no filter here), and all but three of the correlated names (a row
// draws at most three).
//
// `read`, `kept` and `favourite` arrive as booleans ON the row rather than as
// separate key arrays: a phone list re-renders per row and would otherwise
// rebuild those Sets each time.

import type { NewsDesk } from './desk';
import type { NewsCapabilities } from './capabilities.server';

export function deskWire(desk: NewsDesk, can: NewsCapabilities, saved: ReadonlySet<string>) {
  const read = new Set(desk.readKeys);
  const kept = new Set(desk.keptKeys);
  return {
    view: desk.feed.view,
    sort: desk.sort,
    updatedAt: desk.feed.updatedAt,
    cached: desk.feed.cached ?? false,
    newSinceLast: desk.feed.newSinceLast,
    anchorCount: desk.anchorCount,
    stats: desk.stats,
    can: { graph: can.graph, research: can.research, note: can.note, ask: can.ask },
    sources: desk.feed.sources,
    stories: desk.feed.stories.map((story, index) => {
      const correlation = desk.correlations[story.key];
      return {
        key: story.key,
        source: story.source,
        sourceLabel: story.sourceLabel,
        id: story.id,
        title: story.title,
        url: story.url,
        discussionUrl: story.discussionUrl,
        domain: story.domain,
        author: story.author,
        publishedAt: story.publishedAt,
        score: story.score,
        commentCount: story.commentCount,
        heat: story.heat,
        // The ledger's own numeral, not the wire's rank — after `for-you` has
        // reordered, the wire's rank is the position the row is NOT in.
        rank: index + 1,
        read: read.has(story.key),
        kept: kept.has(story.key),
        favourite: saved.has(story.key),
        alsoOn: story.alsoOn.map((also) => ({
          source: also.source,
          sourceLabel: also.sourceLabel,
          discussionUrl: also.discussionUrl,
          score: also.score,
          commentCount: also.commentCount,
        })),
        correlation: correlation
          ? {
              score: correlation.score,
              names: correlation.names.slice(0, 3),
              why: correlation.why,
              evidence: correlation.evidence,
            }
          : null,
      };
    }),
  };
}
