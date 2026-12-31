/**
 * What a web search will use and why, in words. PURE.
 *
 * The balancer (`./web-search`) says it of each search it makes; the watch and
 * workflow tools say it of the searches they set up, so jkai can tell John what
 * was chosen instead of leaving "advanced" in a config nobody reads. This file
 * is copied into SR-Workflows; the copies are identical. Browser code imports
 * it, so it imports nothing: `research-meter`, which bills the credits, reaches
 * the database. `search-choice.test.ts` holds the two to the same prices.
 */

/** Searches a month Brave's included credit covers ($5 at $5 per 1,000), less a margin. */
export const BRAVE_FREE_SEARCHES = 900;

/** Tavily credits a search, by depth. */
export const TAVILY_CREDITS = { basic: 1, advanced: 2 } as const;

export interface SearchConfig {
  searchDepth?: unknown;
  includeAnswer?: unknown;
  topic?: unknown;
  days?: unknown;
  maxResults?: unknown;
  /** Why these options were picked, written by whoever set the search up. */
  searchReason?: unknown;
}

const yes = (v: unknown) => v === true || v === 'true';
const credits = (n: number) => `${n} credit${n === 1 ? '' : 's'}`;

/** One saved search, as set up: "Basic web search, up to 10 results. Brave first, …". */
export function describeSearch(config: SearchConfig): string {
  const advanced = config.searchDepth === 'advanced';
  const answer = yes(config.includeAnswer);
  const days = Number(config.days);
  const since = days > 0 ? ` from the last ${days} day${days === 1 ? '' : 's'}` : '';
  const scope = config.topic === 'news' ? ` of news${since}` : since;
  const what = `${advanced ? 'Advanced' : 'Basic'} web search${scope}, up to ${Math.min(20, Math.max(1, Number(config.maxResults) || 5))} results.`;
  const cost = advanced || answer
    ? `Tavily first, ${credits(TAVILY_CREDITS[advanced ? 'advanced' : 'basic'])} a run, because ${advanced ? 'only Tavily has advanced depth' : 'only Tavily writes a summary answer'}.`
    : `Brave first while its free searches last (${BRAVE_FREE_SEARCHES} a month), then Tavily at ${credits(1)} a run.`;
  const reason = typeof config.searchReason === 'string' ? config.searchReason.replace(/\s+/g, ' ').trim().slice(0, 240) : '';
  const why = reason ? `Why these options: ${reason}` : advanced ? 'No reason was recorded for advanced; basic would do the same search for less.' : 'Basic is the default.';
  return `${what} ${cost} ${why}`;
}

/** Every web search in a workflow's steps, described. */
export function describeSearches(nodes: ReadonlyArray<{ type: string; label?: string | null; config?: unknown }>): Array<{ step: string; search: string }> {
  return nodes
    .filter((n) => n.type === 'tavily-search')
    .map((n) => ({ step: n.label || 'Web search', search: describeSearch((n.config ?? {}) as SearchConfig) }));
}
