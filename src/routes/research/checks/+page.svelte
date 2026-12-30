<script lang="ts">
  // Claims checked before, newest first.
  import { onMount } from 'svelte';
  import { invalidateAll } from '$app/navigation';
  import PageFrame from '$lib/components/sr/PageFrame.svelte';
  import TitleBand from '$lib/components/sr/TitleBand.svelte';
  import CheckCard from '$lib/components/research/board/CheckCard.svelte';
  import CheckClaim from '$lib/components/research/board/CheckClaim.svelte';
  import type { PageData } from './$types';

  let { data }: { data: PageData } = $props();

  onMount(() => {
    const timer = setInterval(() => {
      const waiting = data.checks.some((c) => c.status !== 'done' && c.status !== 'failed');
      if (waiting && document.visibilityState === 'visible') void invalidateAll();
    }, 5000);
    return () => clearInterval(timer);
  });
</script>

<svelte:head><title>Checks · Research</title></svelte:head>

<PageFrame type="workbench" path="/research/checks" footer={['strangeramblings.com/research/checks', data.owner ? 'Only you can see this' : 'Only you can see your checks']}>
  {#snippet head()}
    <TitleBand kicker="Research" title={['Claims checked']} />
  {/snippet}

  <section class="band tight" aria-label="Check a claim">
    <div class="inner">
      <!-- A new check shows in place, and is in the list the next time the page is opened. -->
      <CheckClaim />
    </div>
  </section>

  <section class="band tint" aria-labelledby="past">
    <div class="inner">
      <h2 id="past">Past checks</h2>
      {#if data.checks.length}
        <ul class="sr-grid" data-kind="tiles">
          {#each data.checks as c (c.id)}<li><CheckCard check={c} /></li>{/each}
        </ul>
      {:else}
        <p class="empty">Each claim you check is kept here with its verdict and the passages behind it. Type one above.</p>
      {/if}
    </div>
  </section>
</PageFrame>

<style>
  h2 {
    margin: 0 0 14px;
    font-family: var(--font-display);
    font-weight: var(--font-display-weight);
    font-size: var(--fs-display-xs);
    letter-spacing: var(--tracking-display);
  }
  ul {
    margin: 0;
    padding: 0;
    list-style: none;
    gap: var(--tile-gap);
    --layout-tile-min: 340px;
    align-items: start;
  }
  li {
    min-width: 0;
  }
  .empty {
    margin: 0;
    color: var(--text-secondary);
  }
</style>
