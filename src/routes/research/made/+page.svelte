<script lang="ts">
  // Everything made from research, and the form to make another.
  import { invalidateAll } from '$app/navigation';
  import PageFrame from '$lib/components/sr/PageFrame.svelte';
  import TitleBand from '$lib/components/sr/TitleBand.svelte';
  import MakeForm from '$lib/components/research/studio/MakeForm.svelte';
  import Shelf from '$lib/components/research/studio/Shelf.svelte';
  import { KIND_WORDS } from '$lib/components/research/studio/words';
  import type { PageData } from './$types';

  let { data }: { data: PageData } = $props();

  let kind = $state('');
  const kinds = $derived(Object.keys(KIND_WORDS).filter((k) => data.things.some((t) => t.kind === k)));
  // What was just asked for may be of another kind than the one being shown.
  function showAll() {
    kind = '';
    return invalidateAll();
  }
  // The last of a kind may have just been removed.
  const active = $derived(kinds.includes(kind) ? kind : '');
  const shown = $derived(data.things.filter((t) => !active || t.kind === active));
  const topics = $derived(Object.fromEntries(data.runs.map((r) => [r.id, r.topic])));
</script>

<svelte:head><title>Things made · Research</title></svelte:head>

<PageFrame type="workbench" path="/research/made" footer={['strangeramblings.com/research/made', data.owner ? 'Only you can see this' : 'Only you can see these']}>
  {#snippet head()}
    <TitleBand kicker="Research" title={['Things made']} />
  {/snippet}

  <section class="band tight" aria-label="What has been made">
    <div class="inner">
      {#if data.things.length}
        {#if kinds.length > 1}
          <div class="chips" role="group" aria-label="Show">
            <button type="button" class="chip" aria-pressed={!active} onclick={() => (kind = '')}>Everything</button>
            {#each kinds as k (k)}<button type="button" class="chip" aria-pressed={active === k} onclick={() => (kind = k)}>{KIND_WORDS[k] ?? k}</button>{/each}
          </div>
        {/if}
        <Shelf things={shown} owner={data.owner} {topics} reload={invalidateAll} />
      {:else}
        <p class="empty">Reports, pages to share, drawings, drafts and things to listen to are listed here once they are made from your research.</p>
      {/if}
    </div>
  </section>

  {#if data.owner}
    <section class="band tint" aria-labelledby="make">
      <div class="inner">
        <h2 id="make">Make something</h2>
        {#if data.runs.length}
          <MakeForm runs={data.runs} onmade={showAll} />
        {:else}
          <p class="empty">Ask a question first. <a href="/research">Go to Research</a></p>
        {/if}
      </div>
    </section>
  {/if}
</PageFrame>

<style>
  h2 { margin: 0 0 14px; font-family: var(--font-display); font-weight: var(--font-display-weight); font-size: var(--fs-display-xs); letter-spacing: var(--tracking-display); }
  .chips { display: flex; flex-wrap: wrap; gap: 6px; margin-bottom: 14px; }
  .chip { min-height: 44px; }
  .empty { margin: 0; color: var(--text-secondary); font-size: var(--fs-body-sm); line-height: 1.5; }
  .empty a { display: inline-flex; align-items: center; min-height: 44px; color: var(--text-primary); }
</style>
