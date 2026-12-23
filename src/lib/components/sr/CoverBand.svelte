<script lang="ts">
  // A REPORT opens here: the cover, on its section's own colour
  // ($lib/design/grounds), set as the front page sets a poster. Kicker, the hero
  // title broken where the design wants it broken and grown to fill its column,
  // the strap, and the stat deck — the state of play — before any section starts
  // arguing. The live dot appears only when the data on the page really is live.
  import type { Snippet } from 'svelte';
  import { pageGround } from '$lib/design/page-ground';
  import { emVar, longestEms } from '$lib/design/word-width';
  import type { Ground } from '$lib/now/palette';
  import StatDeck, { type StatTile } from './StatDeck.svelte';

  interface Props {
    kicker: string;
    title: string[];
    strap?: string | null;
    live?: string | null;
    deck?: StatTile[];
    /** The title is a sentence (a research question), not a name: set it a
     *  size down and clamp it to three lines. */
    long?: boolean;
    /** Another colour than its section's; null for plain ink. The design studio can still give the page its own. */
    ground?: Ground | null;
    /** Anything else the cover carries under the deck. */
    children?: Snippet;
  }

  let { kicker, title, strap = null, live = null, deck = [], long = false, ground, children = undefined }: Props = $props();

  const on = $derived(pageGround(ground));
</script>

<section class="band ink cover" class:long data-ground={on ?? undefined} data-opener={ground === undefined ? '' : (ground ?? 'none')} style="--em: {emVar(longestEms(title))}">
  <div class="inner">
    <div class="cv-copy">
      <p class="kicker">
        {kicker}
        {#if live}<span class="cv-live"><span class="cv-dot" aria-hidden="true"></span>{live}</span>{/if}
      </p>
      <h1 class="cv-title">{#each title as line, i (i)}{#if i > 0}<br />{/if}{line}{/each}</h1>
    </div>
    {#if strap || deck.length}
      <div class="cv-under" class:sr-grid={!!strap && deck.length > 0 && deck.length <= 4} data-kind="split" data-ratio="side">
        {#if strap}<p class="cv-strap">{strap}</p>{/if}
        {#if deck.length}<StatDeck tiles={deck} dark />{/if}
      </div>
    {/if}
    {#if children}{@render children()}{/if}
  </div>
</section>

<style>
  .cover {
    /* Read by .band's own padding too, which wins when its sheet loads last. */
    --band-k: var(--opener);
    padding-block: calc(var(--band-y-hero) * var(--opener)) calc(var(--band-y-section) * var(--opener));
  }
  /* The title has the whole width. Under it the strap and the deck share a row
     (an .sr-grid split), each filling its own column (decision 11). More than four
     figures take a row of their own. */
  .cv-under:not(:global(.sr-grid)) {
    display: grid;
  }
  .cv-under {
    gap: 24px clamp(28px, 4vw, 64px);
    align-items: end;
    margin-top: clamp(20px, 2.4vw, 36px);
  }
  .cv-copy {
    min-width: 0;
    container-type: inline-size;
  }
  .cv-title {
    font-family: var(--font-display);
    font-weight: var(--font-display-weight);
    /* As big as its column will hold on the lines it was given, up to the poster size. A line shrinks before it wraps. */
    font-size: calc(clamp(2.125rem, min(100cqi / var(--em) * 0.97, var(--fs-title-poster)), var(--fs-title-poster)) * var(--opener-title));
    line-height: var(--lh-title);
    letter-spacing: var(--tracking-title);
    text-transform: var(--case-title);
    text-wrap: balance;
    color: var(--chrome-ink);
    margin: 0;
  }
  .cv-strap {
    margin: 0;
    font-size: var(--fs-body-lg);
    line-height: 1.42;
    color: var(--on-ink-80);
    text-wrap: pretty;
  }
  .cv-live {
    display: inline-flex;
    align-items: center;
    gap: 7px;
    margin-left: 14px;
    color: var(--on-ink-80);
  }
  .cv-dot {
    width: 5px;
    height: 5px;
    border-radius: var(--radius-pill);
    background: var(--accent-on-dark);
    /* A glow, not elevation: it is not the studio's card shadow. */
    box-shadow: var(--glow-live);
    animation: cv-pulse 1.6s ease-in-out infinite;
  }
  @keyframes cv-pulse {
    50% {
      opacity: 0.3;
    }
  }
  @media (prefers-reduced-motion: reduce) {
    .cv-dot {
      animation: none;
    }
  }
  .cover.long .cv-title {
    font-size: calc(clamp(30px, 4.2vw, 60px) * var(--opener-title));
    display: -webkit-box;
    -webkit-box-orient: vertical;
    -webkit-line-clamp: 3;
    line-clamp: 3;
    overflow: hidden;
    overflow-wrap: anywhere;
  }
</style>
