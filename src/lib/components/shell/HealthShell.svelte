<script lang="ts">
  // The chrome the four redesigned owner pages share.
  //
  // A COMPONENT, not a `+layout.svelte`, and deliberately: a layout at
  // /health would re-skin the ANONYMOUS landing page too, which is out of
  // scope and is the one page on this route that must not change (spec
  // decision 5, 2026-08-30).
  //
  // Three things live here and nowhere else:
  //
  //  * the sticky header — z-index 80, above the grain, with the home icon, the
  //    wordmark, the way back, the sub-nav, and a pulsing dot marking live sync.
  //    The home icon is on every page in the site; the back link and the nav
  //    now DEFAULT from `$lib/nav/site-nav` (the same manifest `SiteHeader`
  //    reads) and a caller only passes them to override, so this family speaks
  //    the same wayfinding as the shared bar while keeping its own register;
  //  * the grain — fixed, inert, z-index 70, so it sits UNDER the header. It is
  //    an inline feTurbulence data URI, no file, and it is brand-defining:
  //    every page in this set wears it;
  //  * the footer — the mono strip, plus an optional accent note above it.
  //
  // Radii are 0 throughout. The only exceptions are the live dot and any pill,
  // at 100px; the system deliberately skips the 8/12/16 middle. There are no
  // shadows either, except the live dot's glow — which is a glow, not
  // elevation.
  import type { Snippet } from 'svelte';
  import { page } from '$app/state';
  import SiteHeader from '$lib/components/SiteHeader.svelte';
  import JkaiMenu from '$lib/components/JkaiMenu.svelte';
  import RoomMenu from '$lib/components/RoomMenu.svelte';
  import { homeHoverOpen, mapHoverLeave } from '$lib/nav/nav-map.svelte';
  import { currentIsOwner, currentPath } from '$lib/nav/page-path';
  import { currentReach } from '$lib/nav/reach';
  import { JKAI_ITEM, isItemActive, parentHref, parentLabel, subnavFor, visibleItems } from '$lib/nav/site-nav';

  interface NavLink {
    href: string;
    label: string;
    /** Muted rather than accent — a destination that is not this page's sibling. */
    muted?: boolean;
    /** Marks the cell you are stood on. Set by the manifest default, not callers. */
    current?: boolean;
  }

  interface Props {
    /** Rendered after `strangeramblings.com` in the wordmark, e.g. `/health`. */
    path: string;
    /** Use the site's shared 48px cell navigation instead of this family's editorial masthead. */
    unifiedNav?: boolean;
    /**
     * Whether the unified nav offers a way one level up.
     *
     * True everywhere except a page whose parent the reader cannot reach — a
     * shared, read-only copy handed to somebody with no account, where "up" is
     * a login screen and the level above that is a 404.
     */
    navBack?: boolean;
    /** Small mono label beside the wordmark. */
    kicker?: string | null;
    /**
     * `← ALL 387 SEGMENTS` — sits with the wordmark, not with the nav.
     *
     * THREE states, and the difference matters: omit it and the way back is
     * derived from the nav manifest (`parentHref`), which is what gives every
     * page in this family the same "one level up" the rest of the site has;
     * pass `null` to suppress it deliberately; pass a link to override it.
     */
    back?: NavLink | null;
    /**
     * Omit and the section's siblings come from the manifest
     * (`subnavFor`, owner-filtered). Pass an array — `[]` included — to
     * override it, which is how the anonymous /health keeps a bare header.
     */
    nav?: NavLink[];
    /** Label beside the pulsing dot. Omit and no dot renders. */
    live?: string | null;
    /** Muted mono items on the right of the header. */
    meta?: string[];
    /** Content max-width; the designs run 1300–1500. */
    maxWidth?: number;
    /** The accent paragraph above the footer strip. */
    note?: string | null;
    /** The mono footer strip — the designs carry three items. */
    footer?: string[];
    /**
     * Interactive chrome on the right of the header, after the nav — the
     * activity page's `···` corrections menu. A snippet rather than another
     * link shape because what goes here opens a panel; and it renders INSIDE
     * the sticky header's stacking context, so a popover it opens sits above
     * the grain rather than under it.
     */
    actions?: Snippet;
    /**
     * A control in the footer strip, beside the mono lines — the anonymous
     * /health's "how these numbers are computed" button. It sits here rather
     * than in `footer`, which is plain text by design, and it is the only
     * interactive thing below the fold on that page.
     */
    footerAction?: Snippet;
    /**
     * Controls at the right end of the shared bar (unifiedNav only) — the
     * design system's theme toggle. Passed straight to SiteHeader's `right`.
     */
    navRight?: Snippet;
    children: Snippet;
  }

  let {
    path,
    unifiedNav = false,
    navBack = true,
    kicker = null,
    back = undefined,
    nav = undefined,
    live = null,
    meta = [],
    maxWidth = 1400,
    note = null,
    footer = [],
    actions = undefined,
    footerAction = undefined,
    navRight = undefined,
    children,
  }: Props = $props();

  const here = $derived(currentPath());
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
  const jkaiCell = $derived(visibleItems([JKAI_ITEM], isOwner, reach)[0] ?? null);

  // `undefined` means "not passed" and takes the manifest's answer; an explicit
  // `null` still suppresses the link. Defaulting the prop to `null` would have
  // collapsed those two into one and made suppression impossible.
  const backLink = $derived.by((): NavLink | null => {
    if (back !== undefined) return back;
    const href = parentHref(here);
    const label = href ? parentLabel(here) : null;
    return href && label ? { href, label: `← ${label}` } : null;
  });

  const navLinks = $derived.by((): NavLink[] => {
    if (nav !== undefined) return nav;
    return subnavFor(here, isOwner, reach).map((item) => ({
      href: item.href,
      label: item.label,
      current: isItemActive(item, here),
    }));
  });
</script>

<div class="hs" class:unified-nav={unifiedNav} style="--hs-max: {maxWidth}px">
  <!-- Inert, fixed, and under the header. Nothing in it is interactive. -->
  <div class="hs-grain" aria-hidden="true"></div>

  {#if unifiedNav}
    <SiteHeader {isOwner} {signedIn} {reach} showBack={navBack} right={navRight} />
  {:else}
    <header class="hs-head">
      <div class="hs-head-left">
      <!-- Top-left on every page in the site, this family included. An icon,
           not a word: the one destination that never needs naming. -->
      <a
        class="hs-home"
        href="/"
        aria-label="Home"
        title="Home"
        onpointerenter={homeHoverOpen}
        onpointerleave={mapHoverLeave}
      >
        <svg viewBox="0 0 16 16" width="15" height="15" fill="none" aria-hidden="true">
          <path
            d="M2 7.2 8 2.2l6 5M3.4 6v7.3h9.2V6"
            stroke="currentColor"
            stroke-width="1.4"
            stroke-linecap="square"
            stroke-linejoin="miter"
          />
        </svg>
      </a>
      <!-- home -> back -> mark, the same reading order the shared
           `.site-nav-bar` uses (SiteHeader: home cell, back cell, title cell).
           The wordmark is this family's title cell; the way back belongs
           between it and the home icon, not trailing after it. -->
      <!-- The room cell every bar carries, second after the home icon. -->
      <RoomMenu path={here} {isOwner} {reach} chip />
      {#if backLink}
        <a class="hs-back" href={backLink.href}>{backLink.label}</a>
      {/if}
      <span class="hs-mark"><span class="hs-caret">&gt;</span> strangeramblings.com<span class="hs-path">{path}</span></span>
      {#if kicker}
        <span class="hs-kicker">{kicker}</span>
      {/if}
      </div>

      <div class="hs-head-right">
        {#each navLinks as link (link.href + link.label)}
          <a
            class="hs-nav"
            class:muted={link.muted}
            href={link.href}
            aria-current={link.current ? 'page' : undefined}>{link.label}</a
          >
        {/each}
        {#if live}
          <span class="hs-live"><span class="hs-dot"></span>{live}</span>
        {/if}
        {#each meta as item, i (i)}
          <span class="hs-meta">{item}</span>
        {/each}
        {#if actions}{@render actions()}{/if}
      </div>
      {#if jkaiCell}
        <!-- The jkai cell every bar carries, at the head's right edge and its
             full height, as on the site bar. A sibling of the right-hand group,
             not inside it: /news hides that group on a phone. -->
        <span class="hs-jkai"><JkaiMenu item={jkaiCell} path={here} /></span>
      {/if}
    </header>
  {/if}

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

  /* Fixed, inert, and z-70 so the sticky header at z-80 stays above it.
     The noise is dear to draw, a sum for every pixel, so it is a small tile,
     repeated: 60 of the 200 units that used to fill the window, at the same
     size. And on a layer of its own (`will-change`), or it is drawn again with
     whatever moves beside it: on the front page that was a third of the frames. */
  .hs-grain {
    position: fixed;
    inset: 0;
    pointer-events: none;
    z-index: 70;
    background-image: url("data:image/svg+xml,%3Csvg viewBox='0 0 60 60' xmlns='http://www.w3.org/2000/svg'%3E%3Cfilter id='n' x='0' y='0' width='100%25' height='100%25'%3E%3CfeTurbulence type='fractalNoise' baseFrequency='0.9' numOctaves='4' stitchTiles='stitch'/%3E%3C/filter%3E%3Crect width='100%25' height='100%25' filter='url(%23n)' opacity='0.03'/%3E%3C/svg%3E");
    background-size: 30vmin 30vmin;
    will-change: transform;
  }
  .hs.unified-nav .hs-grain {
    z-index: 20;
  }

  .hs-head {
    position: sticky;
    top: 0;
    z-index: 80;
    display: flex;
    align-items: center;
    justify-content: space-between;
    gap: 20px;
    flex-wrap: wrap;
    padding: 12px clamp(20px, 3vw, 44px);
    background: var(--chrome-bg);
    color: var(--chrome-ink);
    border-bottom: 1px solid var(--on-ink-16);
    border-radius: 0;
  }
  .hs-head-left,
  .hs-head-right {
    display: flex;
    align-items: baseline;
    gap: 14px;
    flex-wrap: wrap;
    min-width: 0;
  }
  /* Pinned to the head's top-right corner at the first row's height, so it
     stays put however the groups beside it wrap on a phone. */
  .hs-jkai {
    position: absolute;
    top: 0;
    right: 0;
    height: 46px;
    display: flex;
  }
  .hs-head:has(.hs-jkai) {
    padding-right: calc(80px + 16px);
  }
  @media (max-width: 640px) {
    .hs-head:has(.hs-jkai) {
      padding-right: calc(68px + 12px);
    }
  }
  .hs-head-right {
    align-items: center;
    gap: 18px;
    font-family: var(--font-mono);
    font-size: var(--fs-label-xs);
    letter-spacing: 0.14em;
    text-transform: uppercase;
  }

  /* The head is an INK ground, so cream-alpha resting and full cream on hover,
     the same two values the shared `.site-nav-bar` home cell uses. */
  .hs-home {
    display: inline-flex;
    align-self: center;
    color: var(--on-ink-70);
    text-decoration: none;
    transition: color 0.2s ease-out;
  }
  .hs-home:hover {
    color: var(--chrome-ink);
  }
  .hs-home svg {
    display: block;
  }

  .hs-mark {
    font-family: var(--font-brand);
    font-weight: 500;
    font-size: 14px;
    letter-spacing: -0.01em;
    text-transform: lowercase;
  }
  .hs-caret {
    color: var(--accent-on-dark);
  }
  .hs-path {
    color: var(--on-ink-55);
  }

  .hs-kicker,
  .hs-meta {
    font-family: var(--font-mono);
    font-size: var(--fs-label-xs);
    letter-spacing: 0.15em;
    text-transform: uppercase;
    color: var(--on-ink-55);
  }

  .hs-back {
    font-family: var(--font-mono);
    font-size: var(--fs-label-xs);
    letter-spacing: 0.15em;
    text-transform: uppercase;
    color: var(--on-ink-55);
    text-decoration: none;
    transition: color 0.2s ease-out;
  }
  .hs-back:hover {
    color: var(--chrome-ink);
  }

  .hs-nav {
    color: var(--accent-on-dark);
    text-decoration: none;
    transition: color 0.2s ease-out;
  }
  .hs-nav.muted {
    color: var(--on-ink-55);
  }
  .hs-nav:hover {
    color: var(--chrome-ink);
  }
  /* The cell you are stood on: full cream with an accent seam under it. The
     shared bar cuts its current cell out of the band, which needs full-height
     cells this header does not have — this is the same signal in this register. */
  .hs-nav[aria-current='page'] {
    color: var(--chrome-ink);
    padding-bottom: 2px;
    border-bottom: 1px solid var(--accent-on-dark);
  }

  .hs-live {
    display: flex;
    align-items: center;
    gap: 7px;
    color: var(--on-ink-80);
  }
  .hs-dot {
    width: 5px;
    height: 5px;
    /* Pills only — the one radius in this system that is not 0. */
    border-radius: 100px;
    background: var(--accent-on-dark);
    /* The single sanctioned box-shadow on these pages: a glow, not elevation. */
    box-shadow: var(--glow-live);
    animation: hs-pulse 1.6s ease-in-out infinite;
  }

  @keyframes hs-pulse {
    0%,
    100% {
      opacity: 1;
    }
    50% {
      opacity: 0.3;
    }
  }

  @media (prefers-reduced-motion: reduce) {
    .hs-dot {
      animation: none;
    }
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
    max-width: var(--hs-max);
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
