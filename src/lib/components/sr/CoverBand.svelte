<script lang="ts">
  // A REPORT opens here: the ink cover. Kicker, the hero title broken where the
  // design wants it broken, the strap, and the stat deck — the state of play —
  // before any section starts arguing. The live dot appears only when the data
  // on the page really is live.
  import type { Snippet } from 'svelte';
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
    /** Anything else the cover carries under the deck. */
    children?: Snippet;
  }

  let { kicker, title, strap = null, live = null, deck = [], long = false, children = undefined }: Props = $props();
</script>

<section class="band ink cover" class:long>
  <div class="inner">
    <div class="cv-head" class:split={!!strap} class:sr-grid={!!strap} data-kind="split">
      <div class="cv-copy">
        <p class="kicker">
          {kicker}
          {#if live}<span class="cv-live"><span class="cv-dot" aria-hidden="true"></span>{live}</span>{/if}
        </p>
        <h1 class="cv-title">{#each title as line, i (i)}{#if i > 0}<br />{/if}{line}{/each}</h1>
      </div>
      {#if strap}<p class="cv-strap">{strap}</p>{/if}
    </div>
    {#if deck.length}<div class="cv-deck"><StatDeck tiles={deck} dark /></div>{/if}
    {#if children}{@render children()}{/if}
  </div>
</section>

<style>
  .cover {
    /* Read by .band's own padding too, which wins when its sheet loads last. */
    --band-k: var(--opener);
    padding-block: calc(var(--band-y-hero) * var(--opener)) calc(var(--band-y-section) * var(--opener));
  }
  /* Decision 11: two columns, and the strap fills its own. */
  /* With a strap it is an .sr-grid split (3:2); without, one column. */
  .cv-head {
    display: grid;
    align-items: end;
    gap: 20px clamp(28px, 4vw, 64px);
  }
  .cv-head:not(.split) {
    grid-template-columns: minmax(0, 1fr);
  }
  @media (max-width: 900px) {
    .cv-head.split {
      grid-template-columns: minmax(0, 1fr);
    }
  }
  .cv-copy {
    min-width: 0;
  }
  .cv-title {
    font-family: var(--font-display);
    font-weight: var(--font-display-weight);
    font-size: calc(var(--fs-title-hero) * var(--opener-title));
    line-height: var(--lh-display-hero);
    letter-spacing: var(--tracking-display);
    text-transform: var(--case-title);
    text-wrap: balance;
    color: var(--chrome-ink);
    margin: 0;
  }
  .cv-strap {

    margin: 0;
    font-size: var(--fs-body);
    line-height: var(--lh-strap);
    color: var(--on-ink-80);
    text-wrap: pretty;
  }
  .cv-deck {
    margin-top: var(--head-gap);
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
