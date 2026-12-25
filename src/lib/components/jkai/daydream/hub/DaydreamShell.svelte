<script lang="ts">
  // The chrome the daydream hub wears: a dark masthead band, a sticky tab
  // rail, and a mono footer strip.
  //
  // Modelled on the /health owner pages (`HealthShell` + `SegmentTotals`), with
  // two deliberate differences:
  //
  //  * NO sticky site header. /health mounts one because it is a route with no
  //    chrome above it; /jkai already has `HubHeader` sitting outside the
  //    scroll container, and a second one would be two black strips arguing.
  //    What is sticky here is the TAB RAIL, which is the only thing on this
  //    page a reader needs at every scroll position.
  //  * NO grain layer. `body::after` already paints it site-wide at z-100;
  //    /health adds its own only because it needs it UNDER a header of its own.
  //
  // The masthead is the cover of the magazine: kicker, an Inter ExtraBold
  // headline, one standfirst, the live control, and a deck of tiles that says
  // what state the engine is in before a single tab is opened.
  import type { Snippet } from 'svelte';
  import type { ShellTab } from './types';
  import { pageGround } from '$lib/design/page-ground';
  import Layout from '$lib/components/sr/Layout.svelte';
  import type { LayoutName } from '$lib/layout/layouts';

  interface Props {
    /** Rendered after `strangeramblings.com` — `/jkai/daydreams`. */
    path: string;
    kicker: string;
    /** One entry per rendered line; the fold is a typographic decision. */
    title: string[];
    /** Less cover chrome for a task workspace; other hub pages keep their cover. */
    compactCover?: boolean;
    standfirst: string;
    /** The daydream rooms (2026-12-25): the cover is a poster in the room's own
     *  colour (`$lib/design/grounds`) with one figure on it, and the tabs are
     *  blocks. The develop pages that borrow this shell keep the plain one. */
    poster?: boolean;
    /** The one figure. Left out where there is none to give. */
    figure?: { value: string; label: string } | null;
    /** Mono lines on the right of the masthead — last run, coverage, span. */
    readout?: { label: string; value: string }[];
    /** The engine's on/off, as a control rather than a banner. */
    live?: boolean;
    liveBusy?: boolean;
    ontoggleLive?: () => void;
    /** Left out by a page that is not one of a set: it gets no rail. */
    tabs?: ShellTab[];
    active?: string;
    /** For a tab with no `href` — in-page state, the shape /jkai/develop keeps. */
    ontab?: (id: string) => void;
    /**
     * Interactive chrome on the right of the RAIL, after the tabs — the
     * development workspace's build/pause/stop controls. The shape
     * `HealthShell.actions` has, and here for the same reason: a control that
     * must stay reachable at every scroll position belongs in the only thing
     * on the page that is sticky. The cover would carry it out of reach the
     * moment the page scrolls.
     */
    actions?: Snippet;
    /** The tile deck under the headline. Named `masthead`, not `deck`, because
     *  a snippet's name shadows the page's own bindings and the daydream page
     *  already has a `deck` — the triage cards. */
    masthead?: Snippet;
    /** Layout regions a room may hand over (see docs/design/layouts.md). */
    tools?: Snippet;
    summary?: Snippet;
    nav?: Snippet;
    aside?: Snippet;
    /** The layout when the route is not in the registry. */
    fallback?: LayoutName;
    /** The mono strip at the bottom. */
    footer?: string[];
    children: Snippet;
  }

  let {
    path,
    kicker,
    title,
    compactCover = false,
    standfirst,
    poster = false,
    figure = null,
    readout = [],
    live = true,
    liveBusy = false,
    ontoggleLive = undefined,
    tabs = [],
    active = '',
    ontab = undefined,
    actions = undefined,
    masthead = undefined,
    tools = undefined,
    summary = undefined,
    nav = undefined,
    aside = undefined,
    fallback = undefined,
    footer = [],
    children,
  }: Props = $props();

  const ground = $derived(poster ? (pageGround() ?? 'sky') : 'sky');
</script>

<div class="ds" class:compact-cover={compactCover} class:poster>
  <!-- The cover and the rail are the layout's head, the room is its main
       (decision: stock layouts, 2026-12-12). The rail stays sticky: the head
       region is display: contents, so it sticks to the jkai scroller as before. -->
  <Layout {fallback} {tools} {summary} {nav} {aside} landmark>
  {#snippet head()}
  <!-- ——— the cover ——————————————————————————————————————————————— -->
  <div class="ds-ground sr-page">
  <section class="ds-cover" data-ground={ground}>
    <div class="ds-inner">
      <div class="ds-cover-top">
        <div class="ds-cover-left">
          <p class="ds-mark">
            <span class="ds-caret">&gt;</span> strangeramblings.com<span class="ds-path">{path}</span>
          </p>
          <p class="ds-kicker">{kicker}</p>
          <h1 class="ds-title">
            {#each title as line, i (i)}{#if i > 0}<br />{/if}{line}{/each}
          </h1>
          <p class="ds-standfirst">{standfirst}</p>
        </div>

        <div class="ds-cover-right">
          {#if figure}<p class="ds-figure"><strong>{figure.value}</strong> {figure.label}</p>{/if}
          {#if ontoggleLive}
            <button
              type="button"
              class="ds-power"
              class:off={!live}
              disabled={liveBusy}
              aria-pressed={live}
              title={live
                ? 'Daydreaming is on — pause everything'
                : 'Daydreaming is paused — resume it'}
              onclick={ontoggleLive}
            >
              <span class="ds-dot"></span>
              {liveBusy ? 'saving…' : live ? 'live' : 'paused'}
            </button>
          {/if}
          {#each readout as r (r.label)}
            <p class="ds-readout"><span class="ds-readout-k">{r.label}</span>{r.value}</p>
          {/each}
        </div>
      </div>

      {#if masthead}
        <div class="ds-deck">{@render masthead()}</div>
      {/if}
    </div>
  </section>
  </div>

  <!-- ——— the rail ————————————————————————————————————————————————
       Real links: every room is its own route, so a tab is a navigation and
       the browser's back button means what it says. Preload on tap, not
       hover — twelve rooms hovered across is twelve server loads.
       Sticky at the top of the jkai scroll container. Horizontally scrollable
       on a phone rather than wrapping to three rows: twelve tabs wrapped is a
       block of chrome taller than the first card under it. -->
  {#if tabs.length || actions}<nav class="ds-rail" aria-label="Daydream sections">
    <div class="ds-inner ds-rail-inner" class:has-actions={!!actions}>
      {#each tabs as t (t.id)}
        {#if t.href}
          <a
            class="ds-tab"
            class:on={active === t.id}
            aria-current={active === t.id ? 'page' : undefined}
            href={t.href}
            data-sveltekit-preload-data="tap"
          >
            {t.label}
            {#if t.count}<span class="ds-tab-n tone-{t.tone ?? 'quiet'}">{t.count}</span>{/if}
          </a>
        {:else}
          <button
            type="button"
            class="ds-tab"
            class:on={active === t.id}
            aria-current={active === t.id ? 'page' : undefined}
            onclick={() => ontab?.(t.id)}
          >
            {t.label}
            {#if t.count}<span class="ds-tab-n tone-{t.tone ?? 'quiet'}">{t.count}</span>{/if}
          </button>
        {/if}
      {/each}
      {#if actions}<div class="ds-rail-actions">{@render actions()}</div>{/if}
    </div>
  </nav>{/if}
  {/snippet}

    {@render children()}
  </Layout>

  {#if footer.length}
    <footer class="ds-foot">
      <div class="ds-inner ds-foot-strip">
        {#each footer as line, i (i)}<p>{line}</p>{/each}
      </div>
    </footer>
  {/if}
</div>

<style>
  .ds {
    width: 100%;
    background: var(--bg);
    color: var(--text-primary);
    overflow-x: hidden;
  }
  .ds-inner {
    max-width: 1500px;
    margin: 0 auto;
  }
  .compact-cover .ds-cover { padding-top: 22px; padding-bottom: 24px; }
  .compact-cover .ds-mark { display: none; }
  .compact-cover .ds-kicker { margin-bottom: 10px; }
  .compact-cover .ds-title { overflow-wrap: anywhere; }
  .compact-cover .ds-deck { margin-top: 22px; }
  .compact-cover { overflow-x: clip; }
  @media (max-width: 760px) {
    .compact-cover .ds-cover-top { gap: 16px; }
    .compact-cover .ds-cover-right { display: grid; grid-template-columns: repeat(2, minmax(0, 1fr)); gap: 6px 16px; }
  }

  /* ——— cover ——— */
  /* Only for the palette: it has no box of its own. */
  .ds-ground { display: contents; }
  /* The palette's dark blue, the same in both themes. Status colours still read on it. */
  .ds-cover {
    --chrome-bg: var(--p-ground);
    background: var(--chrome-bg);
    color: var(--chrome-ink);
    padding: clamp(28px, 3.4vw, 52px) clamp(18px, 3vw, 44px) clamp(26px, 3vw, 44px);
  }
  .ds-cover-top {
    display: flex;
    align-items: flex-end;
    justify-content: space-between;
    gap: 32px;
    flex-wrap: wrap;
  }
  .ds-cover-left {
    min-width: 0;
    flex: 1 1 460px;
  }

  .ds-mark {
    font-family: var(--font-brand);
    font-size: var(--fs-label);
    font-weight: 500;
    letter-spacing: -0.01em;
    text-transform: lowercase;
    color: var(--on-ink-55);
    margin: 0 0 18px;
  }
  .ds-caret {
    color: var(--accent-on-dark);
  }
  .ds-path {
    color: var(--on-ink-70);
  }

  .ds-kicker {
    font-family: var(--font-mono);
    font-size: var(--fs-label-xs);
    font-weight: 500;
    letter-spacing: 0.18em;
    text-transform: uppercase;
    color: var(--accent-on-dark);
    margin: 0 0 14px;
  }
  .ds-title {
    font-family: var(--font-display);
    font-size: calc(var(--fs-title-band) * var(--opener-title));
    font-weight: var(--font-display-weight);
    line-height: var(--lh-display);
    letter-spacing: var(--tracking-display);
    text-transform: var(--case-title);
    text-wrap: balance;
    margin: 0 0 18px;
  }
  .ds-standfirst {
    font-size: var(--fs-body);
    line-height: 1.55;
    color: var(--on-ink-80);

    text-wrap: pretty;
    margin: 0;
  }

  .ds-cover-right {
    display: flex;
    flex-direction: column;
    align-items: flex-start;
    gap: 10px;
  }

  .ds-power {
    display: inline-flex;
    align-items: center;
    gap: 9px;
    font-family: var(--font-mono);
    font-size: var(--fs-label-xs);
    font-weight: 500;
    letter-spacing: 0.15em;
    text-transform: uppercase;
    padding: 9px 16px;
    color: var(--chrome-ink);
    background: transparent;
    border: 1px solid var(--on-ink-30);
    border-radius: 0;
    cursor: pointer;
    transition:
      background-color var(--t-fast) var(--ease-out),
      border-color var(--t-fast) var(--ease-out),
      color var(--t-fast) var(--ease-out);
  }
  /* A ghost on ink (D5: accent is never a button fill). */
  .ds-power:hover:not(:disabled) {
    background: transparent;
    border-color: var(--accent-on-dark);
    color: var(--accent-on-dark);
  }
  .ds-power:disabled {
    opacity: 0.6;
    cursor: progress;
  }
  .ds-power:focus-visible {
    outline: 2px solid var(--accent-on-dark);
    outline-offset: 2px;
  }
  .ds-dot {
    width: 6px;
    height: 6px;
    border-radius: var(--radius-pill);
    background: var(--accent-on-dark);
    /* A glow, not elevation — the one sanctioned shadow in this system. */
    box-shadow: var(--glow-live);
    animation: ds-pulse 1.6s ease-in-out infinite;
  }
  .ds-power.off .ds-dot {
    background: var(--on-ink-30);
    box-shadow: none;
    animation: none;
  }
  @keyframes ds-pulse {
    0%,
    100% {
      opacity: 1;
    }
    50% {
      opacity: 0.3;
    }
  }
  @media (prefers-reduced-motion: reduce) {
    .ds-dot {
      animation: none;
    }
  }

  .ds-readout {
    font-family: var(--font-mono);
    font-size: var(--fs-label-xs);
    letter-spacing: 0.1em;
    text-transform: uppercase;
    color: var(--on-ink-70);
    margin: 0;
  }
  .ds-readout-k {
    color: var(--on-ink-70);
    margin-right: 8px;
  }

  .ds-deck {
    margin-top: clamp(24px, 2.6vw, 36px);
  }

  /* ——— rail ——— */
  .ds-rail {
    position: sticky;
    top: 0;
    z-index: 20;
    background: var(--surface-rail);
    border-bottom: 2px solid var(--text-primary);
  }
  .ds-rail-inner {
    display: flex;
    align-items: stretch;
    gap: 0;
    overflow-x: auto;
    scrollbar-width: none;
    padding: 0 clamp(18px, 3vw, 44px);
  }
  .ds-rail-inner::-webkit-scrollbar {
    display: none;
  }

  /* Pushed to the right edge of the rail. */
  .ds-rail-actions {
    display: flex;
    align-items: center;
    gap: 8px;
    flex: 0 0 auto;
    margin-left: auto;
    padding-left: 14px;
  }

  .ds-tab {
    position: relative;
    display: inline-flex;
    align-items: center;
    gap: 7px;
    flex: 0 0 auto;
    font-family: var(--font-mono);
    font-size: var(--fs-label-xs);
    font-weight: 500;
    letter-spacing: 0.14em;
    text-transform: uppercase;
    white-space: nowrap;
    padding: 15px 18px;
    color: var(--text-muted);
    background: none;
    border: 0;
    text-decoration: none;
    border-bottom: 3px solid transparent;
    border-radius: 0;
    cursor: pointer;
    transition:
      color var(--t-fast) var(--ease-out),
      border-color var(--t-fast) var(--ease-out);
  }
  .ds-tab:first-child {
    padding-left: 0;
  }
  .ds-tab:hover {
    color: var(--accent-text);
  }
  .ds-tab.on {
    color: var(--text-primary);
    font-weight: 700;
    border-bottom-color: var(--accent);
  }
  .ds-tab:focus-visible {
    outline: 2px solid var(--accent);
    outline-offset: -3px;
  }

  .ds-tab-n {
    font-size: var(--fs-label-xs);
    line-height: 1;
    padding: 3px 7px;
    border-radius: var(--radius-pill);
    border: 1px solid currentcolor;
  }
  .ds-tab-n.tone-action {
    color: var(--accent-text);
    background: var(--accent-tint-14);
  }
  .ds-tab-n.tone-watch {
    color: var(--warn);
  }
  .ds-tab-n.tone-quiet {
    color: var(--text-muted);
  }

  /* A rail carrying controls takes a SECOND ROW on a phone rather than
     scrolling. Measured at 390px: tabs plus controls are 792px wide, which put
     Stop 387px off screen, and pinning it to the scrollport's right edge only
     traded that for a floating group that swallowed clicks on the tabs beneath
     it. Wrapping is safe here and only here — the rule needs `has-actions`,
     and the twelve-room daydream rail (which this shell's comment above is
     about) passes no actions and keeps scrolling. */
  /* 900px, not 760: every rule in here is scoped to `.has-actions`, so it only
     ever reaches a page that puts controls in the rail — the development
     workspace — and leaves the twelve-room daydream rail scrolling as designed.
     Measured with five controls: at 768px Stop sat 35px and Autopilot 150px
     past the right edge, inside a horizontal scroller nobody thinks to drag. */
  @media (max-width: 900px) {
    .ds-rail-inner.has-actions {
      flex-wrap: wrap;
      overflow-x: visible;
    }
    .ds-rail-inner.has-actions .ds-tab {
      padding: 13px 13px;
    }
    .ds-rail-inner.has-actions .ds-rail-actions {
      width: 100%;
      margin-left: 0;
      padding: 9px 0;
      border-top: 1px solid var(--line-hair);
      /* The group wraps too, not just the rail around it. Giving the row full
         width moved it below the tabs but left its own children on one line —
         four controls fitted 390px and five did not, putting the last one 79px
         off screen where nothing can reach it. Measured, not assumed: this is
         the same failure that once carried Stop 387px out of view. */
      flex-wrap: wrap;
      row-gap: 8px;
    }
  }

  /* ——— foot ——— */
  .ds-foot {
    background: var(--chrome-bg);
    color: var(--on-ink-55);
    padding: 30px clamp(18px, 3vw, 44px) 46px;
  }
  .ds-foot-strip {
    display: flex;
    align-items: baseline;
    justify-content: space-between;
    gap: 20px;
    flex-wrap: wrap;
    font-family: var(--font-mono);
    font-size: var(--fs-label-xs);
    letter-spacing: 0.14em;
    text-transform: uppercase;
  }
  /* A footer line is often a URL — one unbreakable token that, at 390px with
     this tracking, ran 20px past the edge of /jkai/develop/improvement. */
  .ds-foot-strip p {
    margin: 0;
    min-width: 0;
    overflow-wrap: anywhere;
  }

  /* ——— the poster register ——— */
  .poster .ds-cover {
    --chrome-ink: var(--p-text);
    --accent-on-dark: var(--p-text);
    --on-ink-30: var(--p-text);
    --on-ink-55: var(--p-soft);
    --on-ink-70: var(--p-soft);
    --on-ink-80: var(--p-text);
    padding-block: clamp(20px, 2.4vw, 34px);
  }
  .poster .ds-kicker {
    font-family: var(--font-body);
    font-size: var(--fs-label);
    font-weight: 700;
    letter-spacing: 0;
    text-transform: none;
  }
  .poster .ds-title {
    font-size: clamp(2.75rem, 8.2vw, 7rem);
    line-height: 0.95;
    letter-spacing: var(--tracking-title);
    margin-bottom: 14px;
  }
  .poster .ds-standfirst {
    font-size: var(--fs-body-lg);
    line-height: 1.4;
  }
  .poster .ds-cover-right {
    align-items: stretch;
    gap: 16px;
  }
  .poster .ds-power {
    align-self: flex-end;
    border-width: 2px;
    font: 700 var(--fs-label) / 1.2 var(--font-body);
    letter-spacing: 0;
    text-transform: none;
  }
  .poster .ds-dot {
    border-radius: 0;
    width: 10px;
    height: 10px;
    box-shadow: none;
  }
  .ds-figure {
    max-width: 260px;
    margin: 0;
    padding-top: 8px;
    border-top: 4px solid var(--p-text);
    font-weight: 700;
  }
  .ds-figure strong {
    display: block;
    font-family: var(--font-display);
    font-weight: var(--font-display-weight);
    font-size: clamp(3.5rem, 7vw, 6rem);
    line-height: 0.95;
    letter-spacing: var(--tracking-title);
    font-variant-numeric: tabular-nums;
  }
  .poster .ds-rail {
    border-bottom: 0;
  }
  .poster .ds-rail-inner {
    gap: 4px;
    padding-block: 6px;
  }
  .poster .ds-tab,
  .poster .ds-tab:first-child {
    min-height: 40px;
    padding: 8px 14px;
    border-bottom: 0;
    font: 700 var(--fs-label) / 1.2 var(--font-body);
    letter-spacing: 0;
    text-transform: none;
    color: var(--text-secondary);
  }
  .poster .ds-tab.on {
    background: var(--text-primary);
    color: var(--bg);
  }
  .poster .ds-tab.on .ds-tab-n {
    background: none;
    color: inherit;
  }
  .poster .ds-tab-n {
    border-radius: 0;
  }
  @media (max-width: 760px) {
    /* The figure beside the switch, so the first note stays on the first screen. */
    .poster .ds-cover-right {
      width: 100%;
      display: flex;
      flex-direction: row;
      justify-content: space-between;
      align-items: flex-end;
    }
    .ds-figure {
      flex: 0 1 50%;
    }
  }

  /* The rooms' own parts, in the same register: section words set as a poster's,
     figures bare under a rule. Here, so no room says it twice. */
  .poster :global(.ds-vocab :is(.sh-kicker, .card-kicker, .dk-label)) {
    font-family: var(--font-body);
    font-size: var(--fs-label);
    font-weight: 700;
    letter-spacing: 0;
    text-transform: none;
  }
  .poster :global(.ds-vocab .sh) {
    padding-top: 16px;
    border-top: 4px solid var(--text-primary);
  }
  .poster :global(.ds-vocab .sh-title) {
    letter-spacing: var(--tracking-title);
    line-height: 1;
  }
  .poster :global(.ds-vocab .band > .inner > h2),
  .poster :global(.ds-vocab .band > .inner > .head h2) {
    font-size: clamp(1.75rem, 3.4vw, 2.75rem);
    line-height: 1.05;
    letter-spacing: var(--tracking-title);
  }
  .poster :global(.ds-vocab .dk-tile) {
    padding: 10px 0 0;
    border: 0;
    border-top: 4px solid var(--text-primary);
    background: none;
  }
  .poster :global(.ds-vocab .dk-value) {
    font-size: var(--fs-poster-figure);
    font-weight: var(--font-display-weight);
    letter-spacing: var(--tracking-title);
  }
</style>
