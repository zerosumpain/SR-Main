<script lang="ts">
  // A WORKBENCH opens here: a slim band in its section's own colour
  // ($lib/design/grounds). Kicker, title, one line of standfirst, and —
  // optionally — the KPI cells that say what state the tool is in. Thin on
  // purpose: a tall slab of colour is a poster, not a tool.
  import type { Snippet } from 'svelte';
  import { pageGround } from '$lib/design/page-ground';
  import type { Ground } from '$lib/now/palette';
  import StatDeck, { type StatTile } from './StatDeck.svelte';

  interface Props {
    kicker: string;
    /** One or two lines. */
    title: string[];
    strap?: string | null;
    /** Up to four cells on the right. */
    summary?: StatTile[];
    /** A control that belongs with the title — the page's one CTA. */
    aside?: Snippet;
    /** Another colour than its section's; null for plain ink. The design studio can still give the page its own. */
    ground?: Ground | null;
  }

  let { kicker, title, strap = null, summary = [], aside = undefined, ground }: Props = $props();

  const on = $derived(pageGround(ground));
</script>

<section class="band ink tb" class:has-summary={summary.length > 0} data-ground={on ?? undefined} data-opener={ground === undefined ? '' : (ground ?? 'none')}>
  <div class="inner tb-inner" class:sr-grid={summary.length > 0} data-kind="split" data-ratio="even">
    <div class="tb-copy">
      <p class="kicker">{kicker}</p>
      <h1 class="tb-title">{#each title as line, i (i)}{#if i > 0}<br />{/if}{line}{/each}</h1>
      {#if strap}<p class="tb-strap">{strap}</p>{/if}
      {#if aside}<div class="tb-aside">{@render aside()}</div>{/if}
    </div>
    {#if summary.length}
      <div class="tb-summary"><StatDeck tiles={summary.slice(0, 4)} dark size="chips" /></div>
    {/if}
  </div>
</section>

<style>
  .tb {
    /* Read by .band's own padding too, which wins when its sheet loads last. */
    --band-k: var(--opener);
    padding-block: calc(clamp(22px, 2.6vw, 36px) * var(--opener));
  }
  /* With a summary it is an .sr-grid split (even); without, one column. */
  .tb-inner {
    display: grid;
    align-items: end;
    gap: 20px clamp(28px, 4vw, 64px);
  }
  .tb-inner:not(.sr-grid) {
    grid-template-columns: minmax(0, 1fr);
  }
  @media (max-width: 900px) {
    .has-summary .tb-inner {
      grid-template-columns: minmax(0, 1fr);
    }
  }
  .tb-copy {
    min-width: 0;
  }
  .tb .kicker {
    margin-bottom: 10px;
  }
  .tb-title {
    font-family: var(--font-display);
    font-weight: var(--font-display-weight);
    font-size: calc(var(--fs-title-band) * var(--opener-title));
    line-height: var(--lh-title);
    letter-spacing: var(--tracking-heading);
    word-spacing: 0.05em;
    text-transform: var(--case-title);
    text-wrap: balance;
    margin: 0;
    color: var(--chrome-ink);
  }
  .tb-strap {

    margin: 14px 0 0;
    font-size: var(--fs-body-sm);
    line-height: var(--lh-strap);
    color: var(--on-ink-70);
    text-wrap: pretty;
  }
  .tb-aside {
    display: flex;
    flex-wrap: wrap;
    gap: 8px;
    margin-top: 16px;
  }
</style>
