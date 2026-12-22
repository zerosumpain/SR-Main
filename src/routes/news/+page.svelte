<svelte:head>
  <title>News — Strange Ramblings</title>
  <meta name="description" content="A live reading desk for the technical web, UK public-sector announcements and the things John follows." />
</svelte:head>

<script lang="ts">
  import PageFrame from '$lib/components/sr/PageFrame.svelte';
  import TitleBand from '$lib/components/sr/TitleBand.svelte';
  import SectionHead from '$lib/components/sr/SectionHead.svelte';
  import type { StatTile } from '$lib/components/sr/StatDeck.svelte';
  import type { PageData } from './$types';
  import type { NewsSource } from '$lib/news/types';
  import { NEWS_SOURCE_DEFS, NEWS_SOURCE_CODES, type NewsLane } from '$lib/constants/news-sources';
  import { matchesNewsQuery, newsQueryTerms } from '$lib/news/search';
  import { navigating } from '$app/state';

  let { data }: { data: PageData } = $props();

  let source = $state<'all' | NewsSource>('all');
  let lane = $state<'all' | NewsLane>('all');
  let query = $state('');

  // The desk carries two halves now. Filtering by lane is what stops twenty
  // government announcements burying the technical wire, or the reverse.
  const laneOf = new Map(NEWS_SOURCE_DEFS.map((def) => [def.id as NewsSource, def.lane]));
  const LANES = [['tech', 'Technical'], ['public', 'Public sector'], ['interests', 'Interests']] as const;

  // Lane and source share ONE picker: a lane is just a coarser source. The
  // toolbar used to spend a button on every lane and every source, which grew a
  // cell per row added to `NEWS_SOURCE_DEFS` and buried the search box.
  const scope = $derived(source !== 'all' ? source : lane !== 'all' ? `lane:${lane}` : 'all');

  function pickScope(value: string) {
    if (value.startsWith('lane:')) {
      lane = value.slice(5) as NewsLane;
      source = 'all';
    } else if (value === 'all') {
      lane = 'all';
      source = 'all';
    } else {
      source = value as NewsSource;
      lane = laneOf.get(source) ?? 'all';
    }
  }

  // Opening the article from the row is a read too. Rows opened this visit are
  // marked at once; the server records them for next time.
  let openedKeys = $state<string[]>([]);
  const readKeys = $derived(new Set([...data.readKeys, ...openedKeys]));

  function markRead(story: { key: string; source: NewsSource; id: string }): void {
    if (!openedKeys.includes(story.key)) openedKeys = [...openedKeys, story.key];
    const body = JSON.stringify({ action: 'read', source: story.source, id: story.id });
    // A beacon survives the tab switch the link causes; fetch is the fallback.
    if (!navigator.sendBeacon?.('/api/news/actions', new Blob([body], { type: 'application/json' }))) {
      void fetch('/api/news/actions', { method: 'POST', body, keepalive: true, headers: { 'content-type': 'application/json' } }).catch(() => {});
    }
  }
  const keptKeys = $derived(new Set(data.keptKeys));
  const correlatedCount = $derived(Object.keys(data.correlations).length);

  const stories = $derived.by(() => {
    // The SAME matcher the `news_search` tool uses. The page used to run its own
    // `.includes()` over a concatenated string, so the two disagreed about what
    // a search means — and only one of them could see a story's summary.
    const terms = newsQueryTerms(query);
    return data.feed.stories
      .filter((story) => {
        if (source !== 'all' && story.source !== source) return false;
        if (lane !== 'all' && laneOf.get(story.source) !== lane) return false;
        return matchesNewsQuery(story, terms);
      })
      .toSorted((a, b) => {
        // For You is ranked on the server by correlation; re-sorting here would
        // throw that away and leave a tab that does nothing.
        if (data.feed.view === 'for-you') return 0;
        if (data.sort === 'heat') {
          return b.heat - a.heat || Date.parse(b.publishedAt) - Date.parse(a.publishedAt);
        }
        if (data.sort === 'points') {
          return b.score - a.score || Date.parse(b.publishedAt) - Date.parse(a.publishedAt);
        }
        return Date.parse(b.publishedAt) - Date.parse(a.publishedAt) || b.score - a.score;
      });
  });

  function feedHref(view: 'top' | 'new' | 'best' | 'for-you'): string {
    const sort = view === 'best' ? 'heat' : view === 'new' ? 'time' : data.sort;
    return `/news?view=${view}&sort=${sort}&limit=${data.limit}`;
  }

  function sortHref(sort: 'time' | 'points' | 'heat'): string {
    return `/news?view=${data.feed.view}&sort=${sort}&limit=${data.limit}`;
  }

  const nextLimit = $derived(Math.min(data.limit + 25, data.maxLimit));
  const canLoadMore = $derived(
    data.feed.view !== 'favourites' &&
      data.limit < data.maxLimit &&
      data.feed.sources.some((item) => item.ok && item.count >= data.limit),
  );

  function moreHref(): string {
    return `/news?view=${data.feed.view}&sort=${data.sort}&limit=${nextLimit}`;
  }

  function timeAgo(iso: string): string {
    const minutes = Math.max(0, Math.floor((Date.now() - new Date(iso).getTime()) / 60_000));
    if (minutes < 1) return 'now';
    if (minutes < 60) return `${minutes}m`;
    const hours = Math.floor(minutes / 60);
    if (hours < 24) return `${hours}h`;
    return `${Math.floor(hours / 24)}d`;
  }

  /** Does this source have votes at all? A syndicated feed does not. */
  function votes(value: NewsSource): boolean {
    return laneOf.has(value) && NEWS_SOURCE_DEFS.find((def) => def.id === value)?.kind !== 'feed';
  }

  function sourceCode(value: NewsSource): string {
    return NEWS_SOURCE_CODES[value] ?? '?';
  }

  function gatheredTime(iso: string): string {
    return new Date(iso).toLocaleTimeString('en-GB', { hour: '2-digit', minute: '2-digit' });
  }

  function gatheredDate(iso: string): string {
    return new Date(iso).toLocaleDateString('en-GB', {
      day: 'numeric',
      month: 'short',
      year: 'numeric',
    });
  }

  const sourcesLive = $derived(data.feed.sources.every((item) => item.ok));
  const updating = $derived(navigating.to?.url.pathname === '/news');
  const deskTitle = $derived(
    data.feed.view === 'top'
      ? 'Front pages'
      : data.feed.view === 'new'
        ? 'Just in'
        : data.feed.view === 'best'
          ? 'Best of 24h'
          : data.feed.view === 'for-you'
            ? 'Against your graph'
            : 'Favourites',
  );

  // The desk's state of play: when it last gathered, what is new, what was kept.
  const summary = $derived<StatTile[]>([
    {
      label: data.feed.view === 'favourites' ? 'List loaded' : 'Last gathered',
      value: gatheredTime(data.feed.updatedAt),
      sub:
        data.feed.view === 'favourites'
          ? `${data.stats.favouriteCount} saved stories`
          : `${gatheredDate(data.feed.updatedAt)}${data.feed.cached ? ' · cached' : ' · live pull'}`,
    },
    {
      label: 'New since last visit',
      value: String(data.feed.newSinceLast).padStart(2, '0'),
      sub:
        data.feed.view === 'favourites'
          ? 'Not counted for a saved list'
          : data.newSince.since
            ? `Last looked ${gatheredTime(data.newSince.since)} ${gatheredDate(data.newSince.since)}`
            : 'First visit on this desk',
      tone: data.feed.view !== 'favourites' && data.feed.newSinceLast > 0 ? 'lit' : null,
    },
    { label: 'Kept in graph', value: String(data.stats.retainedCount).padStart(2, '0'), sub: 'Deliberately retained' },
    {
      label: 'On the desk',
      value: String(data.feed.stories.length).padStart(2, '0'),
      sub: sourcesLive ? `${data.feed.sources.length} sources live` : 'Some sources down',
      tone: sourcesLive ? null : 'down',
    },
  ]);
</script>

<!-- A WORKBENCH (decision 1): a desk you work — views, filters, open and keep
     — so it opens under the slim title band. The feed views are the jump row. -->
<div class="news-frame" data-sveltekit-preload-data="hover">
<PageFrame
  type="workbench"
  path="/news"
  footer={[
    'strangeramblings.com/news · live reading desk',
    NEWS_SOURCE_DEFS.map((def) => def.label).join(' · '),
    `${data.stats.retainedCount} stories retained`,
    `Desk updated ${gatheredDate(data.feed.updatedAt)} ${gatheredTime(data.feed.updatedAt)}`,
  ]}
>
  {#snippet head()}
    <TitleBand
      kicker={data.feed.view === 'favourites' ? 'News · saved reading list' : `News · live wire · ${NEWS_SOURCE_DEFS.length} sources`}
      title={['Read first.', 'Decide what lasts.']}
      strap="The technical web, the public sector and the things you follow, gathered in one place. Open a story, then keep what earns a place in your notes."
      {summary}
    />
  {/snippet}

  <nav class="jump" aria-label="Feed order" data-sveltekit-noscroll>
    <div class="inner">
      <a href={feedHref('top')} aria-current={data.feed.view === 'top' ? 'page' : undefined}>Top</a>
      <a href={feedHref('new')} aria-current={data.feed.view === 'new' ? 'page' : undefined}>New</a>
      <a href={feedHref('best')} aria-current={data.feed.view === 'best' ? 'page' : undefined}>Best</a>
      <a href={feedHref('for-you')} aria-current={data.feed.view === 'for-you' ? 'page' : undefined}>For you</a>
      <a href="/news?view=favourites&sort=time" aria-current={data.feed.view === 'favourites' ? 'page' : undefined}>Saved<span class="count">{data.stats.favouriteCount}</span></a>
    </div>
  </nav>

  <section class="band desk" aria-labelledby="desk-title" aria-busy={updating}>
    <div class="inner">
    <SectionHead kicker="The wire" title={[deskTitle]} id="desk-title" />

    <div class="desk-tools" data-sveltekit-noscroll>
      <label class="search">
        <span>Find</span>
        <input type="search" bind:value={query} placeholder="title, tag, source…" aria-label="Find stories" />
      </label>
      <label class="source-pick">
        <span>From</span>
        <select value={scope} onchange={(e) => pickScope(e.currentTarget.value)} aria-label="Filter by lane or source">
          <option value="all">Everything</option>
          {#each LANES as [laneId, laneLabel] (laneId)}
            <optgroup label={laneLabel}>
              <option value="lane:{laneId}">All {laneLabel.toLowerCase()}</option>
              {#each NEWS_SOURCE_DEFS.filter((def) => def.lane === laneId) as def (def.id)}
                <option value={def.id}>{def.label}</option>
              {/each}
            </optgroup>
          {/each}
        </select>
      </label>
      <nav class="sort-tabs" aria-label="Order stories">
        <a href={sortHref('time')} aria-current={data.sort === 'time' ? 'page' : undefined}>Time</a>
        <a href={sortHref('heat')} aria-current={data.sort === 'heat' ? 'page' : undefined} title="Standing within each wire, blended with recency — comparable across sources">Heat</a>
        <a href={sortHref('points')} aria-current={data.sort === 'points' ? 'page' : undefined} title="Raw votes. Ars Technica reports none.">Points</a>
      </nav>
      <a class="refresh" data-sveltekit-preload-data="off" href="/news?view={data.feed.view}&sort={data.sort}&limit={data.limit}&fresh=1" aria-label="Refresh news sources" title="Refresh news sources">↻</a>
    </div>

    {#if data.feed.view === 'for-you'}
      <p class="foryou-note">
        {#if data.anchorCount === 0}
          <strong>Nothing to rank against.</strong> The knowledge graph has no entities,
          research topics or memories to match headlines on, so this order is the wire's own.
        {:else if correlatedCount === 0}
          <strong>No story on the desk matches your graph right now.</strong>
          Ranked against {data.anchorCount} elements; the wire's own order stands below.
        {:else}
          <strong>{correlatedCount} of {data.feed.stories.length}</strong> match something
          your knowledge base holds, ranked against {data.anchorCount} elements. Everything
          else follows in the wire's own order — nothing is hidden.
        {/if}
      </p>
    {/if}

    <p class="desk-status" role="status">{updating ? 'Updating stories…' : `${stories.length} stories shown`}{#if source !== 'all' && !votes(source)} · Latest articles{data.feed.view === 'best' ? ' from 24h' : ''}; no voting scores{/if}{#if !updating && !sourcesLive} · Some sources are unavailable{/if}</p>

    {#if stories.length === 0}
      <div class="empty">
        <p class="kicker">Nothing here</p>
        <p>
          {data.feed.view === 'favourites' && source === 'all' && !query
            ? 'No favourite stories yet. Add one from the reading view.'
            : 'No stories match this view.'}
        </p>
      </div>
    {:else}
      <ol class="story-list">
        {#each stories as story, index (story.key)}
          <li class="story">
            <!-- The row opens the article itself (John, 2026-11-09); the reader
                 with its summary is the "Summary" action beside it. -->
            <a
              class="story-reader"
              href={story.url}
              target="_blank"
              rel="noopener"
              aria-label="Open article: {story.title}"
              onclick={() => markRead(story)}
              onauxclick={(e) => { if (e.button === 1) markRead(story); }}
            >
              <span class="story-index">{String(index + 1).padStart(2, '0')}</span>
              <span class="story-source source-{story.source}">{sourceCode(story.source)}</span>
              <span class="story-main">
                <strong>{story.title}</strong>
                <span class="story-byline">
                  {story.domain} · {timeAgo(story.publishedAt)}{#if story.author} · {story.author}{/if}
                  {#if story.tags[0]}
                    <span class="story-category">{story.tags[0]}</span>
                  {/if}
                  {#if story.alsoOn.length > 0}
                    <span class="story-also">Also on {story.alsoOn.map((a) => a.sourceLabel).join(' · ')}</span>
                  {/if}
                  {#if readKeys.has(story.key)}
                    <span class="story-read">Read</span>
                  {/if}
                  {#if keptKeys.has(story.key)}
                    <span class="story-kept">In graph</span>
                  {/if}
                </span>
                {#if data.correlations[story.key]}
                  <span class="story-why" title={data.correlations[story.key].why}>
                    <span class="why-label">Tracks</span>
                    {data.correlations[story.key].names.join(' · ')}
                    {#if data.correlations[story.key].evidence?.notes}
                      <span class="why-evidence"
                        >{data.correlations[story.key].evidence?.notes} note{data.correlations[story.key].evidence?.notes === 1 ? '' : 's'} already</span
                      >
                    {/if}
                  </span>
                {/if}
              </span>
              <span class="story-signal">
                <span>{#if !votes(story.source)}Unscored{:else}<b>{story.score}</b> points{/if}</span>
                <span><b>{story.commentCount}</b> replies</span>
              </span>
            </a>
            <span class="story-actions">
              <a
                class="story-action"
                href="/news/{story.source}/{story.id}"
                aria-label="Read and summarise: {story.title}"
              >Summary</a>
              <a
                class="story-action"
                href={story.discussionUrl}
                target="_blank"
                rel="noopener"
                aria-label="Open comments for: {story.title}"
              >Comments <span aria-hidden="true">↗</span></a>
            </span>
          </li>
        {/each}
      </ol>
      {#if canLoadMore}
        <div class="more-stories" data-sveltekit-noscroll>
          <span>Showing up to {data.limit} stories from each source</span>
          <a href={moreHref()}>Show 25 more from each →</a>
        </div>
      {:else if data.feed.view !== 'favourites' && data.limit > 25}
        <p class="more-stories complete">All available stories in this view are loaded.</p>
      {/if}
    {/if}
    </div>
  </section>
</PageFrame>
</div>

<style>
  .desk { padding-top: clamp(28px, 3vw, 44px); }
  .desk-status { min-height: 1.5em; margin: 0; padding: 8px 0; font-family: var(--font-mono); font-size: var(--fs-label-xs); color: var(--text-muted); }
  .desk :is(a, button, input, select):focus-visible { outline: 2px solid var(--accent); outline-offset: -2px; }
  /* ONE row: search takes the slack, then the source picker, the order, and
     refresh. Lanes and sources live in a single <select> so the row's width no
     longer grows with `NEWS_SOURCE_DEFS` — the old two-row grid of a button per
     lane and per source was the clutter. */
  .desk-tools { display: flex; align-items: stretch; border-top: 1px solid var(--line-strong); border-bottom: 1px solid var(--line-strong); }
  .search { flex: 1; display: flex; align-items: center; gap: 9px; min-width: 0; padding: 0 12px 0 8px; border-right: 1px solid var(--line-strong); }
  .search span, .source-pick span { font-family: var(--font-mono); font-size: var(--fs-label-xs); text-transform: uppercase; letter-spacing: var(--tracking-label); color: var(--text-ghost); }
  .search input { width: 100%; min-width: 0; padding: 11px 0; border: 0; border-radius: 0; outline: 0; background: transparent; color: var(--text-primary); font-family: var(--font-body); font-size: var(--fs-body); }
  .source-pick { position: relative; display: flex; align-items: center; gap: 9px; padding: 0 0 0 12px; border-right: 1px solid var(--line-strong); }
  .source-pick::after { content: ''; position: absolute; right: 14px; top: 50%; width: 6px; height: 6px; border-right: 1.5px solid var(--accent); border-bottom: 1.5px solid var(--accent); transform: translateY(-70%) rotate(45deg); pointer-events: none; }
  .source-pick select { align-self: stretch; padding: 0 34px 0 0; border: 0; border-radius: 0; background: transparent; appearance: none; color: var(--text-primary); font-family: var(--font-mono); font-size: var(--fs-label-xs); letter-spacing: 0.1em; text-transform: uppercase; cursor: pointer; }
  .source-pick select:hover { color: var(--accent-text); }
  .source-pick option, .source-pick optgroup { background: var(--bg); color: var(--text-primary); }
  .sort-tabs { display: flex; align-items: stretch; border-right: 1px solid var(--line-strong); }
  .sort-tabs a, .refresh { display: flex; align-items: center; padding: 13px 15px; border-right: 1px solid var(--line-strong); color: var(--text-muted); font-family: var(--font-mono); font-size: var(--fs-label-xs); letter-spacing: 0.1em; text-transform: uppercase; white-space: nowrap; text-decoration: none; }
  .sort-tabs a:last-child, .refresh { border-right: 0; }
  .refresh { font-size: var(--fs-body); }
  .sort-tabs a:hover, .refresh:hover { color: var(--accent-text); }
  /* Selected is an ink fill (decision 4), never the accent. */
  .sort-tabs a[aria-current='page'] { background: var(--text-primary); color: var(--bg); }
  .story-list { margin: 0; padding: 0; list-style: none; }
  .story { display: grid; grid-template-columns: minmax(0, 1fr) auto; align-items: stretch; border-bottom: 1px solid var(--line-hair); transition: background-color var(--t-fast) var(--ease-out); }
  .story:hover { background: var(--surface-sunken); }
  .story-reader { display: grid; grid-template-columns: 28px 32px minmax(0, 1fr) 90px; align-items: center; gap: 12px; min-width: 0; min-height: 64px; padding: 8px; color: var(--text-primary); text-decoration: none; }
  .story-index { font-family: var(--font-mono); font-size: var(--fs-label-xs); color: var(--text-ghost); font-variant-numeric: tabular-nums; }
  .story-source { display: grid; place-items: center; width: 34px; height: 34px; border: 1px solid currentColor; font-family: var(--font-mono); font-size: var(--fs-label-xs); font-weight: 700; color: var(--accent-text); }
  .story-source.source-lobsters { color: var(--accent-ink); }
  .story-main { display: grid; gap: 5px; min-width: 0; }
  .story-main strong { font-size: var(--fs-body-lg); line-height: 1.3; font-weight: 600; }
  .story-byline { display: flex; align-items: baseline; gap: 7px; flex-wrap: wrap; font-family: var(--font-mono); font-size: var(--fs-label-xs); line-height: 1.35; color: var(--text-muted); }
  .story-category { color: var(--accent-ink); text-transform: uppercase; letter-spacing: 0.06em; }
  .story-category::before { content: '· '; color: var(--text-ghost); }
  .story-also { color: var(--text-secondary); }
  .story-also::before { content: '· '; color: var(--text-ghost); }
  .story-read { color: var(--text-ghost); text-transform: uppercase; letter-spacing: 0.06em; }
  .story-read::before { content: '· '; }
  .story-kept { color: var(--success); text-transform: uppercase; letter-spacing: 0.06em; }
  .story-kept::before { content: '· '; color: var(--text-ghost); }
  .why-evidence { color: var(--text-muted); }
  .why-evidence::before { content: '· '; color: var(--text-ghost); }
  .foryou-note { margin: 0; padding: 12px 8px; border-bottom: 1px solid var(--line-hair); font-family: var(--font-mono); font-size: var(--fs-label-xs); line-height: 1.5; color: var(--text-muted); }
  .foryou-note strong { color: var(--accent-ink); font-weight: 600; }
  /* The correlation line is the one thing on the row that is OURS rather than
     the wire's, so it gets the counter-accent and its own line — a reader
     scanning for it should not have to find it inside the byline. */
  .story-why {
    display: flex; align-items: baseline; gap: 7px; min-width: 0;
    font-family: var(--font-mono); font-size: var(--fs-label-xs); line-height: 1.35;
    color: var(--accent-ink); overflow: hidden; text-overflow: ellipsis; white-space: nowrap;
  }
  .why-label {
    flex: none; padding: 1px 5px; border: 1px solid currentColor;
    text-transform: uppercase; letter-spacing: 0.08em;
  }
  .story-signal { display: grid; grid-template-columns: 1fr; gap: 4px; font-family: var(--font-mono); font-size: var(--fs-label-xs); color: var(--text-muted); }
  .story-signal b { color: var(--text-primary); font-weight: 600; font-variant-numeric: tabular-nums; }
  .story-actions { display: grid; grid-template-columns: 1fr; align-content: center; gap: 4px; padding: 8px 0 8px 8px; }
  .story-action { display: flex; align-items: center; justify-content: center; gap: 7px; padding: 5px 8px; border: 1px solid transparent; background: transparent; color: var(--text-muted); font-family: var(--font-mono); font-size: var(--fs-label-xs); letter-spacing: 0.06em; text-transform: uppercase; text-decoration: none; white-space: nowrap; }
  .story-action span { color: var(--accent-text); }
  .story-action:hover { border-color: var(--accent); color: var(--accent-text); }
  .more-stories { display: flex; align-items: center; justify-content: space-between; gap: 18px; padding: 20px 8px; border-bottom: 1px solid var(--line-strong); font-family: var(--font-mono); font-size: var(--fs-label-xs); letter-spacing: 0.06em; text-transform: uppercase; color: var(--text-ghost); }
  .more-stories a { padding: 11px 14px; border: 1px solid var(--line-strong); color: var(--text-primary); text-decoration: none; }
  .more-stories a:hover { border-color: var(--accent); color: var(--accent-text); }
  .more-stories.complete { display: block; margin: 0; }
  .desk .empty { padding: 40px 8px; border-bottom: 1px solid var(--line-strong); }
  @media (max-width: 780px) {
    .story { grid-template-columns: 1fr; }
    .story-reader { grid-template-columns: 32px 34px minmax(0, 1fr); gap: 10px; padding: 11px 4px 7px; }
    .story-signal { grid-column: 3; display: flex; gap: 14px; }
    .story-actions { grid-template-columns: repeat(2, max-content); justify-content: end; padding: 0 4px 11px 78px; }
    .story-action { min-height: 36px; }
  }
  @media (max-width: 560px) {
    /* Two rows: search + refresh, then the picker beside the order. Refresh moves
       up so the picker keeps enough width to show its whole value. */
    .desk-tools { flex-wrap: wrap; }
    .search { order: 1; flex: 1 0 70%; border-bottom: 1px solid var(--line-strong); }
    .refresh { order: 2; border-bottom: 1px solid var(--line-strong); }
    .source-pick { order: 3; flex: 1 1 140px; min-width: 0; padding-left: 8px; }
    .source-pick span { display: none; }
    .source-pick select { flex: 1; min-width: 0; }
    .sort-tabs { order: 4; border-right: 0; }
    .sort-tabs a { padding-inline: 11px; }
  }
  @media (max-width: 520px) {
    .story-reader { grid-template-columns: 30px minmax(0, 1fr); }
    .story-index { display: none; }
    .story-main { grid-column: 2; }
    .story-signal { grid-column: 2; }
    .story-actions { justify-content: stretch; padding-left: 44px; }
    .story-action { padding-inline: 10px; }
    .more-stories { align-items: stretch; flex-direction: column; }
    .more-stories a { text-align: center; }
  }
</style>
