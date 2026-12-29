<svelte:head>
  <title>News — Strange Ramblings</title>
  <meta name="description" content="A live reading desk for the technical web, UK public-sector announcements and the things John follows." />
</svelte:head>

<script lang="ts">
  import PageFrame from '$lib/components/sr/PageFrame.svelte';
  import Layout from '$lib/components/sr/Layout.svelte';
  import HoldStill from '$lib/components/now/HoldStill.svelte';
  import Key from '$lib/components/now/Key.svelte';
  import Posters from '$lib/components/now/Posters.svelte';
  import { countFlaps, lampCap, lampWorth } from '$lib/now/flaps';
  import { eachWords, full, plural } from '$lib/now/maths';
  import type { PageData } from './$types';
  import type { NewsSource } from '$lib/news/types';
  import { NEWS_SOURCE_DEFS, NEWS_SOURCE_CODES, type NewsLane } from '$lib/constants/news-sources';
  import { matchesNewsQuery, newsQueryTerms } from '$lib/news/search';
  import { navigating } from '$app/state';
  import { figureOf, flapCode, flapTime, heatOf, measureOf, pickBoard } from './board';
  import Board from './Board.svelte';
  import Field from './Field.svelte';
  import StoryNotes from './StoryNotes.svelte';
  import Topics from './Topics.svelte';
  import TopStories from './TopStories.svelte';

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
  const readKeys = $derived(new Set([...data.readKeys, ...data.brief.read, ...openedKeys]));

  function markRead(story: { key: string; source: NewsSource; id: string }): void {
    if (!openedKeys.includes(story.key)) openedKeys = [...openedKeys, story.key];
    const body = JSON.stringify({ action: 'read', source: story.source, id: story.id });
    // A beacon survives the tab switch the link causes; fetch is the fallback.
    if (!navigator.sendBeacon?.('/api/news/actions', new Blob([body], { type: 'application/json' }))) {
      void fetch('/api/news/actions', { method: 'POST', body, keepalive: true, headers: { 'content-type': 'application/json' } }).catch(() => {});
    }
  }
  const keptKeys = $derived(new Set(data.keptKeys));
  // The view's own stories, and the ones the top of the page names, which it may not hold.
  const moving = $derived([...data.feed.stories, ...data.brief.stories.filter((s) => !data.feed.stories.some((f) => f.key === s.key))]);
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
    const sort = view === 'best' ? 'heat' : view === 'new' ? 'time' : 'points';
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

  /** Does this source have votes at all? A syndicated feed does not. */
  function votes(value: NewsSource): boolean {
    return laneOf.has(value) && NEWS_SOURCE_DEFS.find((def) => def.id === value)?.kind !== 'feed';
  }

  function sourceCode(value: NewsSource): string {
    return NEWS_SOURCE_CODES[value] ?? '?';
  }

  function gatheredTime(iso: string): string {
    return new Date(iso).toLocaleTimeString('en-GB', { hour: '2-digit', minute: '2-digit', timeZone: 'Europe/London' });
  }

  function gatheredDate(iso: string): string {
    return new Date(iso).toLocaleDateString('en-GB', {
      day: 'numeric',
      month: 'short',
      year: 'numeric',
      timeZone: 'Europe/London',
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

  const saved = $derived(data.feed.view === 'favourites');

  // Five on the board, the rest under it. A search or a filter changes both.
  const picked = $derived(pickBoard(stories, data.feed.view, data.sort));
  const boardIs = $derived(
    data.feed.view === 'for-you' ? 'The five closest to your graph'
      : data.sort === 'heat' ? 'The five with the most heat'
        : data.sort === 'points' || data.feed.view === 'top' || data.feed.view === 'best' ? 'The five with the most points'
          : saved ? 'The five newest you saved' : 'The five newest',
  );
  const orderIs = $derived(
    data.feed.view === 'for-you' ? 'closest to your graph first' : data.sort === 'heat' ? 'most heat first' : data.sort === 'points' ? 'most points first' : 'newest first',
  );
  // One scale for every row of lamps on the page, so any two can be compared.
  // The figure on every line and the lamps under it are what the desk is ordered by.
  const by = $derived(measureOf(data.sort));
  const most = $derived(Math.max(0, ...data.feed.stories.map((s) => figureOf(s, by))));
  const lit = (n: number, small: boolean) => Math.min(lampCap(small), Math.ceil(n / lampWorth(most, small)));
  const units = $derived(by === 'heat' ? (['degree of heat', 'degrees of heat'] as const) : (['point', 'points'] as const));

  /** The desk's state of play: when it last gathered, what is new, what was kept. */
  const facts = $derived([
    {
      label: saved ? 'Loaded' : 'Gathered',
      value: gatheredTime(data.feed.updatedAt),
      sub: saved ? `${data.stats.favouriteCount} saved` : `${gatheredDate(data.feed.updatedAt)}${data.feed.cached ? ', cached' : ', live pull'}`,
    },
    {
      label: 'New to you',
      value: saved ? '—' : full(data.feed.newSinceLast),
      sub: saved ? 'Not counted for a saved list' : data.newSince.since ? `Since ${gatheredTime(data.newSince.since)}, ${gatheredDate(data.newSince.since)}` : 'First visit to this desk',
    },
    { label: 'In graph', value: full(data.stats.retainedCount), sub: 'Deliberately retained' },
    { label: 'On desk', value: full(data.feed.stories.length), sub: sourcesLive ? `${data.feed.sources.length} sources live` : 'Some sources down' },
  ]);
</script>

<!-- A figure on its own flaps, with what it is under it. In the second colour when the list is in its order. -->
{#snippet figure(name: string, value: string | null, n: number, ordered: boolean)}
  <div>
    <dt>{name}</dt>
    <dd class="tiles" class:by={ordered} class:blank={value === null} style="--n: {n}">{#if value === null}<span aria-hidden="true">{'–'.padStart(n)}</span><span class="sr-only">none</span>{:else}{value.trim().padStart(n)}{/if}</dd>
  </div>
{/snippet}

<!-- A wall of the front page's posters ($lib/components/now), without the cuts
     from one to the next: this is a page to work, so nothing may move the
     reader. The top five are on one split-flap board; everything else is the
     same flaps and lamps drawn in CSS, which cost nothing however many. -->
<div class="desk" aria-busy={updating} data-sveltekit-preload-data="hover">
<PageFrame ground="orange"
  type="workbench"
  path="/news"
  footer={[
    'strangeramblings.com/news · live reading desk',
    NEWS_SOURCE_DEFS.map((def) => def.label).join(' · '),
    `${data.stats.retainedCount} stories retained`,
    `Desk updated ${gatheredDate(data.feed.updatedAt)} ${gatheredTime(data.feed.updatedAt)}`,
  ]}
>
<Layout>
<Posters>
  <TopStories brief={data.brief} pulses={data.brief.pulses} read={readKeys} onread={markRead} />

  <section class="poster moving" data-ground="sky" aria-labelledby="field-title">
    <Field stories={moving} pulses={{ ...data.brief.pulses, ...data.pulses }} relevance={{ ...data.brief.relevance, ...data.relevance }} correlations={{ ...data.brief.correlations, ...data.correlations }} first={data.brief.first} onread={markRead} />
    <Topics topics={data.topics} />
  </section>

  <section class="poster wall" data-ground="orange" aria-labelledby="board-title">
    <header>
      <div class="words">
        <p class="label">{saved ? 'Saved' : `${NEWS_SOURCE_DEFS.length} sources`}</p>
        <h2 class="title" id="board-title">{boardIs}</h2>
      </div>
      <dl class="facts">
        {#each facts as f (f.label)}
          <div><dt>{f.label}</dt><dd><b>{f.value}</b><span>{f.sub}</span></dd></div>
        {/each}
      </dl>
    </header>

    {#snippet controls()}
      <div class="desk-tools" data-sveltekit-noscroll>
        <nav class="views" aria-label="Feed order">
          <a href={feedHref('top')} aria-current={data.feed.view === 'top' ? 'page' : undefined}>Top</a>
          <a href={feedHref('new')} aria-current={data.feed.view === 'new' ? 'page' : undefined}>New</a>
          <a href={feedHref('best')} aria-current={data.feed.view === 'best' ? 'page' : undefined}>Best</a>
          <a href={feedHref('for-you')} aria-current={data.feed.view === 'for-you' ? 'page' : undefined}>For you</a>
          <a href="/news?view=favourites&sort=time" aria-current={saved ? 'page' : undefined}>Saved<span class="count">{data.stats.favouriteCount}</span></a>
        </nav>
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
          <a href={sortHref('points')} aria-current={data.sort === 'points' ? 'page' : undefined} title="Raw votes. Syndicated feeds report none.">Points</a>
        </nav>
        <a class="refresh" data-sveltekit-preload-data="off" href="/news?view={data.feed.view}&sort={data.sort}&limit={data.limit}&fresh=1" aria-label="Refresh news sources" title="Refresh news sources">↻</a>
      </div>
    {/snippet}

    <Board stories={picked.top} now={data.feed.updatedAt} {by} {most} correlations={data.correlations} read={readKeys} kept={keptKeys} notes={data.notes} pulses={data.pulses} votes={data.votes} onread={markRead} head={controls} />

    <div class="keys">
      {#if most && picked.top.length}
        <Key colour="ink" round><span class="wide">{eachWords('lamp', lampWorth(most, false), units[0], units[1])}</span><span class="phone">{eachWords('lamp', lampWorth(most, true), units[0], units[1])}</span></Key>
      {/if}
      <HoldStill />
    </div>
  </section>

  <section class="poster rest" data-ground="ink" aria-labelledby="desk-title">
    <header>
      <h2 class="title" id="desk-title">{deskTitle}</h2>
      <p class="sub" role="status">{updating ? 'Updating stories…' : `${stories.length} ${plural(stories.length, 'story', 'stories')} shown, ${orderIs}`}{#if source !== 'all' && !votes(source)}. Latest articles{data.feed.view === 'best' ? ' from 24h' : ''}, no voting scores{/if}{#if !updating && !sourcesLive}. Some sources are unavailable{/if}{#if !updating}.{/if}{#if data.leftOut.length}{' '}{data.leftOut.reduce((n, t) => n + t.stories, 0)} left out for {data.leftOut.map((t) => t.word).join(', ')}. <a href="#topics">Change your topics</a>{/if}</p>
    </header>

    {#if data.feed.view === 'for-you'}
      <p class="sub note">
        {#if data.anchorCount === 0}
          <strong>Nothing to rank against.</strong> The knowledge graph has no entities,
          research topics or memories to match headlines on, so this order is the wire's own.
        {:else if correlatedCount === 0}
          <strong>No story on the desk matches your graph right now.</strong>
          Ranked against {data.anchorCount} elements; the wire's own order stands below.
        {:else}
          <strong>{correlatedCount} of {data.feed.stories.length}</strong> match something
          your knowledge base holds, ranked against {data.anchorCount} elements. Everything
          else follows in the wire's own order.
        {/if}
      </p>
    {/if}

    {#if stories.length === 0}
      <p class="say empty">
        {saved && source === 'all' && !query
          ? 'No favourite stories yet. Add one from the reading view.'
          : 'No stories match this view.'}
      </p>
    {:else if picked.rest.length === 0}
      <p class="say empty">That's all of them. The rest of the board is up there.</p>
    {:else}
      <ol class="lines">
        {#each picked.rest as story (story.key)}
          <li class="story" style="--lit: {lit(figureOf(story, by), false)}; --lit-small: {lit(figureOf(story, by), true)}">
            <span class="tiles" class:by={data.sort === 'time'} style="--n: 5"><time datetime={story.publishedAt}>{flapTime(story.publishedAt, data.feed.updatedAt)}</time></span>
            <span class="tiles story-source" style="--n: 3" title={story.sourceLabel}>{flapCode(sourceCode(story.source))}</span>
            <div class="story-main">
              <!-- The line opens the article itself (John, 2026-11-09); the reader
                   with its summary is the "Summary" beside it. -->
              <h3><a
                href={story.url}
                target="_blank"
                rel="noopener"
                onclick={() => markRead(story)}
                onauxclick={(e) => { if (e.button === 1) markRead(story); }}
              >{story.title}</a></h3>
              <StoryNotes {story} why={data.correlations[story.key]} read={readKeys.has(story.key)} kept={keptKeys.has(story.key)} note={data.notes[story.key]} pulse={data.pulses[story.key]} vote={data.votes[story.key]} />
            </div>
            <dl class="figures">
              {@render figure('points', votes(story.source) || story.score ? (countFlaps(story.score).trim() || '0') : null, 5, data.sort === 'points')}
              {@render figure('heat', heatOf(story) ? String(heatOf(story)) : null, 3, data.sort === 'heat')}
            </dl>
          </li>
        {/each}
      </ol>
      {#if canLoadMore}
        <div class="more-stories" data-sveltekit-noscroll>
          <span class="sub">Showing up to {data.limit} stories from each source</span>
          <a class="btn" href={moreHref()}>Show 25 more from each</a>
        </div>
      {:else if !saved && data.limit > 25}
        <p class="more-stories sub">All available stories in this view are loaded.</p>
      {/if}
    {/if}
  </section>
</Posters>
</Layout>
</PageFrame>
</div>

<style>
  .poster { --pad: var(--gutter); container-type: inline-size; overflow: clip; padding: clamp(18px, 2vw, 30px) var(--pad); }
  header { display: flex; flex-wrap: wrap; align-items: flex-end; justify-content: space-between; gap: 14px clamp(24px, 4cqi, 64px); }

  /* ---- the orange wall ---- */
  .words { flex: 1 1 420px; min-width: 0; display: grid; gap: 8px; }
  .wall .title { --title: clamp(1.875rem, 3.4cqi, 4rem); }
  .moving { padding-block: clamp(28px, 3.4vw, 52px); }
  .facts { flex: none; display: flex; gap: clamp(16px, 2.2cqi, 40px); margin: 0; }
  dt { font-family: var(--font-mono); font-size: var(--fs-label-xs); line-height: 1.4; }
  dd { margin: 0; display: grid; }
  dd b { font-family: var(--font-display); font-weight: var(--font-display-weight); font-size: var(--fs-display-sm); line-height: 1.05; letter-spacing: var(--tracking-title); font-variant-numeric: tabular-nums; }
  dd span { font-size: var(--fs-label); line-height: 1.35; color: var(--p-soft); }
  .wall > :global(.board) { margin-top: clamp(14px, 1.6vw, 24px); }
  .keys { display: flex; flex-wrap: wrap; align-items: center; gap: 10px 28px; margin-top: 14px; }
  .keys :global(.hold) { margin-inline-start: auto; }
  .phone { display: none; }

  /* ---- the head of the board: every control on one line ---- */
  .desk-tools { display: flex; align-items: stretch; min-height: 48px; border-bottom: 2px solid var(--p-line); }
  .desk-tools :is(a, label > span, select) { font-family: var(--font-mono); font-size: var(--fs-label-xs); letter-spacing: var(--tracking-chip); }
  .desk-tools :is(a, input, select):focus-visible { outline: 3px solid var(--p-text); outline-offset: -3px; }
  .views, .sort-tabs { display: flex; }
  .desk-tools a { display: flex; align-items: center; gap: 8px; padding: 0 15px; color: var(--p-soft); text-decoration: none; white-space: nowrap; }
  .desk-tools a:hover { color: var(--c-orange); }
  .desk-tools a[aria-current='page'] { background: var(--p-text); color: var(--p-ground); }
  .views a { font-weight: 600; }
  .search { flex: 1; min-width: 0; }
  .desk-tools .search { gap: 0; }
  .search, .source-pick { display: flex; align-items: center; gap: 10px; padding-inline-start: 15px; border-inline-start: 2px solid var(--p-line); }
  .sort-tabs, .refresh { border-inline-start: 2px solid var(--p-line); }
  label > span { color: var(--p-soft); }
  .search input { align-self: stretch; width: 100%; min-width: 0; padding: 0 10px; border: 0; border-radius: 0; background: transparent; color: var(--p-text); font-family: var(--font-body); font-size: var(--fs-body); }
  .search input::placeholder { color: var(--p-soft); opacity: 1; }
  .source-pick { position: relative; }
  .source-pick::after { content: ''; position: absolute; right: 14px; top: 50%; width: 6px; height: 6px; border-right: 2px solid var(--c-orange); border-bottom: 2px solid var(--c-orange); transform: translateY(-70%) rotate(45deg); pointer-events: none; }
  .source-pick select { align-self: stretch; min-width: 0; padding: 0 34px 0 0; border: 0; border-radius: 0; background: transparent; appearance: none; color: var(--p-text); cursor: pointer; }
  .source-pick :is(option, optgroup) { background: var(--c-ink); color: var(--c-cream); }
  .desk-tools .refresh { font-size: var(--fs-body-lg); }

  /* ---- everything else ---- */
  .rest { --tracks: var(--p-mark2); padding-block: clamp(28px, 3.4vw, 52px); }
  .rest .title { --title: clamp(1.875rem, 3.4cqi, 4rem); }
  .note { margin-top: 14px; }
  .empty { padding-block: 28px; }
  .lines { --pitch: calc((100cqi - 2 * var(--pad)) / 110); margin: clamp(14px, 1.6vw, 24px) 0 0; padding: 0; list-style: none; }
  .story { position: relative; display: flex; align-items: center; gap: 14px; padding: 11px 0 15px; }
  /* The lamps: one row of dots the width of the line, and the lit ones over it. */
  .story::before, .story::after { content: ''; position: absolute; inset: auto 0 0; height: 7px; background: radial-gradient(circle closest-side, var(--p-text) 90%, transparent) 0 50% / var(--pitch) 5px repeat-x; opacity: 0.16; }
  .story::after { right: auto; width: calc(var(--lit) * var(--pitch)); background-image: radial-gradient(circle closest-side, var(--p-mark) 90%, transparent); background-size: var(--pitch) 7px; opacity: 1; }
  .story:hover { background: linear-gradient(color-mix(in srgb, var(--p-text) 7%, var(--p-ground)) 0 0) 0 0 / 100% calc(100% - 7px) no-repeat; }
  .story-main { flex: 1; min-width: 0; display: grid; gap: 2px; }
  h3 { margin: 0; font-family: var(--font-body); font-size: var(--fs-body-lg); font-weight: 700; line-height: 1.3; letter-spacing: 0; text-transform: none; overflow-wrap: anywhere; }
  h3 a { color: inherit; text-decoration: none; }
  h3 a::after { content: ''; position: absolute; z-index: 1; inset: 0; }
  h3 a:hover { text-decoration: underline; text-underline-offset: 0.15em; }
  h3 a:focus-visible { outline: none !important; }
  h3 a:focus-visible::after { outline: 3px solid var(--p-text); }

  /* A run of flaps with no canvas: the face is fixed width, so a striped mask cuts one box into a tile a letter. */
  .tiles {
    --each: calc(1ch + 0.4em);
    position: relative; flex: none; box-sizing: border-box; width: calc(var(--n) * var(--each) - 2px); overflow: hidden;
    padding-block: 0.4em; text-indent: calc(0.2em - 1px);
    font-family: var(--font-mono); font-size: var(--fs-body-sm); font-weight: 600; line-height: 1.15; letter-spacing: 0.4em; white-space: pre; font-variant-ligatures: none;
    color: var(--c-cream);
    background: linear-gradient(color-mix(in srgb, var(--c-cream) 21%, var(--c-ink)) 50%, color-mix(in srgb, var(--c-cream) 14%, var(--c-ink)) 0);
    mask: repeating-linear-gradient(90deg, black 0 calc(var(--each) - 2px), transparent 0 var(--each));
  }
  .tiles::after { content: ''; position: absolute; inset: 50% 0 auto; height: 1px; background: var(--c-ink); opacity: 0.45; }
  .blank { opacity: 0.4; }
  .by { color: var(--c-orange); }
  .figures { flex: none; display: flex; gap: 14px; margin: 0; }
  .figures > div { display: flex; flex-direction: column-reverse; align-items: flex-end; gap: 3px; }
  .figures dt { font-size: var(--fs-label-xs); line-height: 1.2; color: var(--p-soft); }
  .figures dd { display: block; font-size: var(--fs-display-xs); }
  .more-stories { display: flex; flex-wrap: wrap; align-items: center; justify-content: space-between; gap: 14px 24px; margin-top: 24px; }

  @media (max-width: 1240px) {
    .desk-tools { flex-wrap: wrap; }
    .desk-tools > * { min-height: 46px; }
    .views { flex: 1 0 100%; border-bottom: 2px solid var(--p-line); }
    .search { border-inline-start: 0; }
  }
  @media (max-width: 820px) {
    .facts { flex: 1 0 100%; justify-content: space-between; gap: 12px; }
    dd span { display: none; }
    dd b { font-size: var(--fs-num-md); }
    .wide { display: none; }
    .phone { display: inline; }
    .views a { flex: 1 1 auto; justify-content: center; padding-inline: 8px; }
    .search { order: 1; flex: 1 0 60%; }
    .refresh { order: 2; }
    .source-pick { order: 3; flex: 1 1 130px; min-width: 0; border-top: 2px solid var(--p-line); border-inline-start: 0; }
    .source-pick span { display: none; }
    .source-pick select { flex: 1; }
    .sort-tabs { order: 4; border-top: 2px solid var(--p-line); }
    .sort-tabs a { padding-inline: 12px; }
    .lines { --pitch: calc((100cqi - 2 * var(--pad)) / 60); }
    .story { flex-wrap: wrap; align-items: flex-start; gap: 6px 10px; padding: 12px 0 8px; }
    .story::before { background-size: var(--pitch) 3px; }
    .story::after { width: calc(var(--lit-small) * var(--pitch)); background-size: var(--pitch) 5px; }
    .story-main { order: 1; flex: 1 0 100%; }
    .figures { gap: 10px; margin-inline-start: auto; }
    .figures dd { font-size: var(--fs-body-lg); }
  }
</style>
