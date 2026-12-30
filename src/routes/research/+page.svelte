<script lang="ts">
  // Research: ask, see what matters now, and find anything asked before.
  import { onMount } from 'svelte';
  import { invalidateAll } from '$app/navigation';
  import PageFrame from '$lib/components/sr/PageFrame.svelte';
  import TitleBand from '$lib/components/sr/TitleBand.svelte';
  import Ask from '$lib/components/research/board/Ask.svelte';
  import CheckClaim from '$lib/components/research/board/CheckClaim.svelte';
  import Library from '$lib/components/research/board/Library.svelte';
  import RunTile from '$lib/components/research/board/RunTile.svelte';
  import { fullDate, whenWords } from '$lib/components/research/board/words';
  import type { PageData } from './$types';

  let { data }: { data: PageData } = $props();

  const lead = $derived(data.board.lead);
  const live = $derived(data.board.live);
  const recent = $derived(data.board.recent.filter((c) => c.id !== lead?.card.id));

  onMount(() => {
    let last = Date.now();
    const timer = setInterval(() => {
      if (document.visibilityState !== 'visible') return;
      const running = data.board.live;
      if (!running.some((c) => c.status !== 'paused')) return;
      const wait = running.some((c) => c.status === 'working' || c.status === 'draft') ? 5000 : 15000;
      if (Date.now() - last < wait - 500) return;
      last = Date.now();
      void invalidateAll();
    }, 5000);
    return () => clearInterval(timer);
  });
</script>

<svelte:head><title>Research</title></svelte:head>

<PageFrame type="workbench" path="/research" footer={['strangeramblings.com/research', data.owner ? 'Only you can see this' : 'Only you can see your runs']}>
  {#snippet head()}
    <TitleBand kicker="Research" title={['What do you want to know?']} />
  {/snippet}

  <section class="band tight" aria-label="Ask a question">
    <div class="inner">
      <Ask tiers={data.tiers} timings={data.timings} owner={data.owner} />
    </div>
  </section>

  <section class="band tight tint" aria-label="Check a claim">
    <div class="inner">
      <CheckClaim />
      <p class="past"><a href="/research/checks">Past checks</a></p>
    </div>
  </section>

  {#if lead || live.length || recent.length}
    <section class="band" aria-label="What is happening">
      <div class="inner now">
        {#if lead}
          <article class="lead" data-ground="petrol">
            <p class="what">
              {lead.material ? 'This changes an answer' : 'Newest'}
              <span title={fullDate(lead.at)}>{whenWords(lead.at)}</span>
            </p>
            <h2><a href={lead.card.href}>{lead.headline}</a></h2>
            {#if lead.body}<p class="body">{lead.body}</p>{/if}
            <p class="from">{lead.card.topic}</p>
          </article>
        {/if}

        {#if live.length}
          <div>
            <h2 class="blk">Under way</h2>
            <ul class="sr-grid" data-kind="tiles" aria-live="polite">
              {#each live as c (c.id)}<li><RunTile card={c} /></li>{/each}
            </ul>
          </div>
        {/if}

        {#if recent.length}
          <div>
            <h2 class="blk">What came of the last ones</h2>
            <ul class="sr-grid" data-kind="tiles">
              {#each recent as c (c.id)}<li><RunTile card={c} /></li>{/each}
            </ul>
          </div>
        {/if}
      </div>
    </section>
  {/if}

  <section class="band tint" aria-labelledby="library">
    <div class="inner">
      <Library first={data.library} total={data.board.library.total} />
    </div>
  </section>
</PageFrame>

<style>
  ul {
    margin: 0;
    padding: 0;
    list-style: none;
    gap: var(--tile-gap);
    --layout-tile-min: 280px;
  }
  li {
    min-width: 0;
  }
  .past {
    margin: 4px 0 0;
  }
  .past a {
    display: inline-flex;
    align-items: center;
    min-height: 44px;
    color: var(--text-primary);
    font-size: var(--fs-body-sm);
    text-underline-offset: 3px;
  }
  .now {
    display: grid;
    gap: 28px;
  }
  .lead {
    position: relative;
    padding: 22px 24px;
    border-radius: var(--radius-card);
    overflow-wrap: anywhere;
  }
  .lead p {
    margin: 0;
    font-size: var(--fs-body-sm);
    line-height: 1.5;
  }
  .what {
    display: flex;
    flex-wrap: wrap;
    gap: 4px 16px;
    font-weight: 700;
  }
  .what span {
    font-weight: 400;
  }
  .lead h2 {
    margin: 10px 0;
    font-family: var(--font-display);
    font-weight: var(--font-display-weight);
    font-size: var(--fs-display-sm);
    line-height: 1.08;
    letter-spacing: var(--tracking-display);
    text-transform: none;
  }
  .lead h2 a {
    color: inherit;
    text-decoration: none;
  }
  .lead h2 a::after {
    content: '';
    position: absolute;
    inset: 0;
  }
  .lead:hover h2 a {
    text-decoration: underline;
    text-underline-offset: 5px;
  }
  .lead h2 a:focus-visible {
    outline: 3px solid var(--p-text);
    outline-offset: 4px;
  }
  .lead .from {
    margin-top: 12px;
  }
  .blk {
    margin: 0 0 12px;
    font-family: var(--font-display);
    font-weight: var(--font-display-weight);
    font-size: var(--fs-display-xs);
    letter-spacing: var(--tracking-display);
  }
</style>
