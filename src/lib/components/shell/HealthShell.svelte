<script lang="ts">
  // What a page of the design system stands in: the site's one bar on top, the
  // grain, and the ink footer. PageFrame and WelcomeFrame mount it. (SR-Health
  // keeps its own copy, which its /health pages mount themselves.)
  //
  //  * the grain is fixed and inert, under the bar;
  //  * the footer is the mono strip, plus an optional accent note above it.
  import type { Snippet } from 'svelte';
  import { page } from '$app/state';
  import SiteHeader from '$lib/components/SiteHeader.svelte';
  import { currentIsOwner } from '$lib/nav/page-path';
  import { currentReach } from '$lib/nav/reach';
  import type { Ground } from '$lib/now/palette';

  interface Props {
    /**
     * Whether the bar offers a way one level up.
     *
     * True everywhere except a page whose parent the reader cannot reach — a
     * shared, read-only copy handed to somebody with no account, where "up" is
     * a login screen and the level above that is a 404.
     */
    navBack?: boolean;
    /** The accent paragraph above the footer strip. */
    note?: string | null;
    /** The mono footer strip — the designs carry three items. */
    footer?: string[];
    /** A control in the footer strip, beside the mono lines. */
    footerAction?: Snippet;
    /** Tools at the right of the bar: the theme toggle. Passed to SiteHeader's `right`. */
    navRight?: Snippet;
    /** The colour the page opens in, where it is not its address's own. */
    ground?: Ground;
    children: Snippet;
  }

  let { navBack = true, note = null, footer = [], footerAction = undefined, navRight = undefined, ground, children }: Props = $props();

  const isOwner = $derived(currentIsOwner());
  const reach = $derived(currentReach());
  // As PageHeader reads it: on the home page a signed-out visitor's first cell
  // is the way in. Outside a request, "signed in" changes nothing.
  const signedIn = $derived.by(() => {
    try {
      return page.data?.signedIn !== false;
    } catch {
      return true;
    }
  });
</script>

<div class="hs">
  <!-- Inert, fixed, and under the bar. Nothing in it is interactive. -->
  <div class="hs-grain" aria-hidden="true"></div>

  <SiteHeader {isOwner} {signedIn} {reach} showBack={navBack} right={navRight} {ground} />

  <main class="hs-main">
    {@render children()}
  </main>

  {#if note || footer.length || footerAction}
    <footer class="hs-foot">
      <div class="hs-foot-inner">
        {#if note}<p class="hs-note">{note}</p>{/if}
        {#if footer.length}
          <div class="hs-foot-strip" class:with-note={!!note}>
            {#each footer as line, i (i)}<p>{line}</p>{/each}
          </div>
        {/if}
        {#if footerAction}
          <div class="hs-foot-action">{@render footerAction()}</div>
        {/if}
      </div>
    </footer>
  {/if}
</div>

<style>
  .hs-foot-action {
    margin-top: 14px;
  }

  /* A column that fills the viewport, so the ink footer sits ON the bottom of
     a short page instead of halfway up it with cream below. /health never
     showed this — nine sections always overflow — but /blog with one post,
     and any of these pages before their data lands, did. */
  .hs {
    width: 100%;
    min-height: 100dvh;
    display: flex;
    flex-direction: column;
    background: var(--bg);
    color: var(--text-primary);
    /* clip, not hidden: `hidden` makes the shell a scroll container, and a
       sticky child (the /home/people filter bar) then sticks to nothing.
       SR-Health's copy learned this on /health/analytics. */
    overflow-x: clip;
    font-family: var(--font-body);
  }

  /* Fixed, inert, and under the sticky bar (30).
     The noise is dear to draw, a sum for every pixel, so it is a small tile,
     repeated: 60 of the 200 units that used to fill the window, at the same
     size. And on a layer of its own (`will-change`), or it is drawn again with
     whatever moves beside it: on the front page that was a third of the frames. */
  .hs-grain {
    position: fixed;
    inset: 0;
    pointer-events: none;
    z-index: 20;
    background-image: url("data:image/svg+xml,%3Csvg viewBox='0 0 60 60' xmlns='http://www.w3.org/2000/svg'%3E%3Cfilter id='n' x='0' y='0' width='100%25' height='100%25'%3E%3CfeTurbulence type='fractalNoise' baseFrequency='0.9' numOctaves='4' stitchTiles='stitch'/%3E%3C/filter%3E%3Crect width='100%25' height='100%25' filter='url(%23n)' opacity='0.03'/%3E%3C/svg%3E");
    background-size: 30vmin 30vmin;
    will-change: transform;
  }

  .hs-main {
    flex: 1;
    min-width: 0;
  }

  .hs-foot {
    background: var(--chrome-bg);
    color: var(--on-ink-55);
    padding: 30px clamp(20px, 3vw, 44px) 46px;
  }
  .hs-foot-inner {
    max-width: 1400px;
    margin: 0 auto;
  }
  .hs-note {
    font-family: var(--font-mono);
    font-size: var(--fs-label-xs);
    line-height: 1.7;
    letter-spacing: 0.06em;
    text-transform: uppercase;
    color: var(--accent-on-dark);

    margin: 0 0 18px;
  }
  .hs-foot-strip {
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
  .hs-foot-strip.with-note {
    padding-top: 18px;
    border-top: 1px solid var(--on-ink-16);
  }
  .hs-foot-strip p {
    margin: 0;
  }
</style>
