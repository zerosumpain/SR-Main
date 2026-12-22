<script lang="ts">
  // Five live figures in one line between the hero and the showcase, in every
  // view: the front page's sample of /now. The server's figures are in the
  // HTML; NowLive then asks again every thirty seconds while the tab is on
  // screen. If the server could not wait for them the browser asks at once,
  // and with no figure at all there is no strip.
  import { onMount } from 'svelte';
  import { NowLive } from '$lib/now/now-live.svelte';
  import { compact } from '$lib/now/now';
  import { stripFigures, stripItems, type StripFigures } from '$lib/landing/now-strip';

  let { first }: { first: StripFigures | null } = $props();

  const live = new NowLive();
  let items = $derived(stripItems(live.figures ? stripFigures(live.figures) : first));

  onMount(() => live.start({ immediately: !first }));
</script>

{#if items.length}
  <section class="now-strip" aria-label="Live figures">
    <div class="in">
      <ul>
        {#each items as it (it.id)}
          <li data-of={it.id}>
            {#if it.n === null}<b aria-hidden="true">—</b><span class="vh">not answering, </span>{:else}<b>{compact(it.n)}</b>{/if}
            <span>{it.label}</span>
          </li>
        {/each}
      </ul>
      <a href="/now">All the live figures <span aria-hidden="true">→</span></a>
    </div>
  </section>
{/if}

<style>
  /* It carries the hero's ink on, so the notes' torn cover and the sentence's
     seam still fall on paper. The place gives it the street's own ground. */
  .now-strip {
    background: var(--strip-ground, var(--chrome-bg));
    color: var(--chrome-ink);
  }
  /* The way on drops under the figures only when the two no longer fit. */
  .in {
    display: flex;
    flex-wrap: wrap;
    align-items: center;
    justify-content: space-between;
    gap: 0 32px;
    max-width: 1312px;
    margin: 0 auto;
    padding: 0 clamp(16px, 4vw, 64px);
    box-sizing: border-box;
    box-shadow: inset 0 1px 0 var(--on-ink-16);
  }
  ul {
    display: flex;
    flex: 1 1 auto;
    flex-wrap: wrap;
    justify-content: space-between;
    gap: 0 24px;
    min-width: 0;
    margin: 0;
    padding: 6px 0;
    list-style: none;
  }
  li {
    display: flex;
    align-items: baseline;
    gap: 7px;
    min-height: 32px;
    font-size: var(--fs-label);
    line-height: 32px;
    color: var(--on-ink-80);
    white-space: nowrap;
  }
  b {
    font-family: var(--font-display);
    font-weight: 800;
    font-size: 19px;
    letter-spacing: -0.02em;
    font-variant-numeric: tabular-nums;
    color: var(--chrome-ink);
  }
  a {
    display: inline-flex;
    align-items: center;
    gap: 0.5em;
    min-height: 44px;
    font-size: var(--fs-label);
    white-space: nowrap;
    color: var(--strip-link, var(--accent-on-dark));
    text-decoration: none;
  }
  a:hover {
    text-decoration: underline;
    text-underline-offset: 3px;
  }
  a:focus-visible {
    outline: 2px solid var(--accent-on-dark);
    outline-offset: 2px;
  }
  .vh {
    position: absolute;
    width: 1px;
    height: 1px;
    margin: -1px;
    overflow: hidden;
    clip: rect(0 0 0 0);
  }
  @media (max-width: 960px) {
    ul {
      justify-content: flex-start;
    }
  }
  @media (max-width: 760px) {
    ul {
      flex-basis: 100%;
      display: grid;
      grid-template-columns: auto 1fr;
      gap: 0 16px;
    }
    li {
      display: block;
      padding: 6px 0;
      font-size: var(--fs-label-xs);
      line-height: 1.35;
      white-space: normal;
    }
    b {
      margin-right: 3px;
    }
    /* The way on sits at the right, level with the last figure. */
    .in {
      position: relative;
    }
    a {
      position: absolute;
      right: clamp(16px, 4vw, 64px);
      bottom: 0;
    }
  }
  @media print {
    .now-strip {
      display: none;
    }
  }
</style>
