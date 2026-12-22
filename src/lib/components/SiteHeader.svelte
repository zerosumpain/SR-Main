<script lang="ts">
  /**
   * The one top nav bar. Every page that wears chrome wears this.
   *
   * The strip is a row of CELLS divided by hairlines — the grammar
   * `.site-nav-bar` has always used — read left to right:
   *
   *   [⌂] [Know ▾] [← jkai] [ Intel ] [ MAIL NOTES REVIEW … ] ····· [jkai] [ right slot ]
   *
   * The first three cells are what the rest of the site was missing:
   *
   *  * HOME is an icon, always first, on every page. It was previously a mono
   *    `HOME` cell sitting second, behind the title — present on the 58 pages
   *    that used PageHeader and absent from the other 150.
   *  * BACK is its own cell, one level up. It used to be done by re-purposing
   *    the title cell as a link (`titleHref`), which made one cell mean both
   *    "you are here" and "go up" — legible on /blog/[slug], not legible
   *    anywhere else. Where it points is `parentHref()`; nothing here decides.
   *  * ROOM is the second cell: which of the site's five rooms this page is in
   *    (NAVIGATION on a page in none, like `/`). It opens the site's one menu,
   *    the same block the home icon opens: every room side by side, yours
   *    marked. It is the one way to anywhere that every bar carries, which is
   *    what the site strip stopped being the moment a section put its own
   *    cells in its place. A viewer with too few pages for rooms wears no room
   *    cell, only the flat strip.
   *
   * Everything is on the INK ground (`.site-nav-bar` is `background:
   * var(--text-primary)`), so every colour in here is written for a dark
   * ground: `--chrome-ink` for cream text (an app with a night theme defines it;
   * without it the fallback is `--bg`, cream on the paper theme), `--accent-on-dark` for the accent (plain
   * `--accent` scores 2.6:1 on #1a1008), and cream-alpha for the hairlines.
   */
  import type { Snippet } from 'svelte';
  import DesignCog from './DesignCog.svelte';
  import JkaiMenu from './JkaiMenu.svelte';
  import RoomMenu from './RoomMenu.svelte';
  import { homeHoverOpen, mapHoverLeave } from '$lib/nav/nav-map.svelte';
  import { currentPath } from '$lib/nav/page-path';
  import {
    activeSection,
    isItemActive,
    JKAI_ITEM,
    navCellsFor,
    parentHref,
    parentLabel,
    visibleItems,
    wearsRooms,
    WILDMIND_ITEM,
    type NavItem,
  } from '$lib/nav/site-nav';

  let {
    title,
    items,
    isOwner = true,
    reach = [],
    signedIn = true,
    showBack = true,
    meta,
    before,
    right,
  }: {
    /** The section cell. Defaults to the manifest's name for this section. */
    title?: string;
    /** Sub-nav override. Defaults to the manifest's items for this section. */
    items?: NavItem[];
    /** Signed-out visitors are never offered a cell that would 302 to /login. */
    isOwner?: boolean;
    /** Pages a member's permissions open: their owner-only cells stay. */
    reach?: readonly string[];
    /** Signed out on the home page, the home cell becomes "Sign in". */
    signedIn?: boolean;
    showBack?: boolean;
    /** Small metadata beside the section cell (counts, sync status). */
    meta?: Snippet;
    /** Rendered before the home icon — a mobile menu toggle, say. */
    before?: Snippet;
    /** The far right of the strip: live signal, meters, actions. */
    right?: Snippet;
  } = $props();

  const path = $derived(currentPath());
  const section = $derived(activeSection(path));
  const sectionLabel = $derived(title ?? section?.label ?? null);
  const sectionHref = $derived(section?.rootHref ?? null);
  /** No back cell when the way up is the home page: the home icon is beside it. */
  const parent = $derived(showBack ? parentHref(path) : null);
  const backHref = $derived(parent === '/' ? null : parent);
  const backLabel = $derived(backHref ? parentLabel(path) : null);
  const cells = $derived(
    items ? visibleItems(items, isOwner, reach) : navCellsFor(path, isOwner, reach),
  );
  /**
   * The room cell, for a viewer with enough of the site to need rooms. One
   * cell on every page, never one per room: the rooms are side by side in the
   * menu it opens, not spread along the bar. It sits outside the strip's
   * scroller, which would clip what hangs below it.
   */
  const wearsRoomCell = $derived(wearsRooms(isOwner, reach));
  /**
   * The jkai cell is on every bar: the assistant is one press from anywhere.
   * It sits after the strip. Null for anyone who cannot open it.
   */
  const jkaiCell = $derived(visibleItems([JKAI_ITEM], isOwner, reach)[0] ?? null);

  const atHome = $derived(path === '/');
  /**
   * On the home page the home icon points at the page you are already on, and
   * a signed-out visitor sees none of the gated sections — so nothing on the
   * site says there is anything to sign in to. There, and only there, the
   * cell becomes the way in.
   */
  const showSignIn = $derived(atHome && !signedIn);

  /**
   * The section cell is dropped when the back cell already points at it.
   * `/jkai/intel/sources` has "← Intel" one level up AND "Intel" as its section:
   * two adjacent cells, one destination. The back cell wins — it carries the
   * same word and it is the affordance the brief asked for.
   */
  const showTitle = $derived(!!sectionLabel && sectionHref !== backHref);

  /** The strip carries a cell for the section itself, so a phone can do without its name. */
  const namedInStrip = $derived(cells.some((c) => c.href === sectionHref));

  let strip = $state<HTMLElement>();
  /** On a narrow bar the strip scrolls: bring the cell you are on into it. */
  $effect(() => {
    void path;
    const on = strip?.querySelector<HTMLElement>('[aria-current="page"]');
    if (!strip || !on) return;
    const over = on.offsetLeft - strip.offsetLeft + on.offsetWidth + 24 - strip.clientWidth;
    strip.scrollLeft = Math.max(0, over);
  });

  /**
   * A cell that would bounce a signed-out visitor off the auth gate is not a
   * link. `/jkai/shared/<token>` is public and its section is jkai, so the
   * title cell was an <a href="/jkai"> pointed straight at /login.
   */
  const titleIsLink = $derived(
    !!sectionHref && path !== sectionHref && (isOwner || !section?.ownerOnly || reach.includes(sectionHref)),
  );
</script>

<header class="site-nav-bar" data-site-header>
  {#if before}
    <div class="hdr-before">{@render before()}</div>
  {/if}

  <!-- Top-left on every page. An icon, not a word: it is the one destination
       that never needs naming, and the width it gives back is what lets the
       section's own cells fit on a phone. -->
  {#if showSignIn}
    <a href="/login" class="hdr-home hdr-signin" title="Sign in">Sign in</a>
  {:else}
    <a
      href="/"
      class="hdr-home"
      aria-label="Home"
      onpointerenter={homeHoverOpen}
      onpointerleave={mapHoverLeave}
      aria-current={atHome ? 'page' : undefined}
      title="Home"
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
  {/if}

  {#if wearsRoomCell}
    <RoomMenu {path} {isOwner} {reach} />
  {/if}

  {#if backHref}
    <a class="hdr-back" href={backHref} title="Back to {backLabel}">
      <span class="back-arrow" aria-hidden="true">←</span>
      <span class="back-word">{backLabel}</span>
    </a>
  {/if}

  {#if showTitle}
    {#if titleIsLink}
      <a href={sectionHref} class="brand hdr-title" class:twice={namedInStrip} title={sectionLabel}>{sectionLabel}</a>
    {:else}
      <span class="brand hdr-title" class:twice={namedInStrip} title={sectionLabel}>{sectionLabel}</span>
    {/if}
  {/if}

  {#if meta}
    <div class="hdr-meta">{@render meta()}</div>
  {/if}

  {#if cells.length}
    <nav class="hdr-cells" aria-label="{sectionLabel ?? 'Site'} sections">
      <div class="hdr-strip" bind:this={strip}>
        {#each cells as item (item.href + item.label)}
          <a
            href={item.href}
            data-sveltekit-reload={item.href.startsWith('/projects/policy-analysis') ? true : undefined}
            class="nav-cell"
            aria-current={isItemActive(item, path) ? 'page' : undefined}
          >
            {item.label}
          </a>
        {/each}
        <!-- On a phone WildMind is a cell at the end, so its own menu does not
             push the site's sections off the bar. -->
        {#if !wearsRoomCell}
          <a href={WILDMIND_ITEM.href} class="nav-cell wild-last" data-sveltekit-reload>{WILDMIND_ITEM.label}</a>
        {/if}
      </div>
    </nav>
  {:else}
    <div class="hdr-spacer"></div>
  {/if}

  <!-- Open to everyone, signed in or not: two view-only windows on the valley. -->
  <span class="hdr-wild" class:alone={!cells.length && !wearsRoomCell}>
    <JkaiMenu item={WILDMIND_ITEM} {path} quiet />
  </span>

  {#if jkaiCell}
    <JkaiMenu item={jkaiCell} {path} />
  {/if}

  <!-- The owner's way into the design studio, opened on this page. -->
  <DesignCog allowed={isOwner} />

  {#if right}
    <div class="hdr-right">{@render right()}</div>
  {/if}
</header>

<style>
  /* Every cell shares one shape: full-height, hairline on the right, mono
     label. The differences below are only what each cell says. */
  .hdr-home,
  .hdr-back,
  .hdr-title,
  .hdr-meta,
  .hdr-before,
  .nav-cell {
    display: inline-flex;
    align-items: center;
    flex: none;
    border-right: 1px solid color-mix(in srgb, var(--chrome-ink, #ede4d4) 14%, transparent);
    text-decoration: none;
    white-space: nowrap;
  }

  .hdr-home {
    padding: 0 14px;
    color: color-mix(in srgb, var(--chrome-ink, #ede4d4) 72%, transparent);
    transition: color 0.2s var(--ease-out), background 0.2s var(--ease-out);
  }
  .hdr-home:hover {
    color: var(--chrome-ink, var(--bg));
    background: color-mix(in srgb, var(--chrome-ink, #ede4d4) 7%, transparent);
  }
  /* Cut out of the strip, like any other current cell. */
  .hdr-home[aria-current='page'] {
    color: var(--text-primary);
    background: var(--bg);
    box-shadow: inset 0 -2px 0 var(--accent);
  }
  .hdr-home svg {
    display: block;
  }
  .hdr-signin {
    font-family: var(--font-code);
    font-size: var(--fs-label-xs);
    font-weight: 500;
    letter-spacing: var(--tracking-label);
    text-transform: uppercase;
  }

  .hdr-back {
    gap: 7px;
    padding: 0 14px;
    font-family: var(--font-code);
    font-size: var(--fs-label-xs);
    font-weight: 500;
    text-transform: uppercase;
    letter-spacing: var(--tracking-label);
    color: color-mix(in srgb, var(--chrome-ink, #ede4d4) 62%, transparent);
    transition: color 0.2s var(--ease-out), background 0.2s var(--ease-out);
  }
  .hdr-back:hover {
    color: var(--accent-on-dark);
    background: color-mix(in srgb, var(--chrome-ink, #ede4d4) 7%, transparent);
  }
  .back-arrow {
    font-size: var(--fs-label);
    line-height: 1;
  }

  .hdr-title {
    min-width: 0;
    max-width: min(45vw, 420px);
    margin: 0;
    padding: 0 18px;
    font-size: var(--fs-body-sm);
    line-height: 1;
    overflow: hidden;
    text-overflow: ellipsis;
    color: var(--chrome-ink, var(--bg));
    transition: color 0.2s var(--ease-out);
  }
  a.hdr-title:hover {
    color: var(--accent-on-dark);
  }
  /* The bar is ink in both themes, so its mark takes the ink's orange. */
  .hdr-title::before {
    color: var(--accent-on-dark);
    opacity: 1;
  }

  .hdr-meta {
    display: none;
    padding: 0 16px;
    min-width: 0;
  }

  .hdr-cells {
    display: flex;
    align-items: stretch;
    min-width: 0;
    flex: 1;
  }
  /* The strip scrolls on a phone; a menu cell sits outside it, because a
     scroller clips anything that drops below it. */
  .hdr-strip {
    display: flex;
    align-items: stretch;
    min-width: 0;
    flex: 1;
    overflow-x: auto;
    scrollbar-width: none;
  }
  .hdr-strip::-webkit-scrollbar {
    display: none;
  }
  .hdr-spacer {
    flex: 1;
    min-width: 0;
  }

  .nav-cell {
    padding: 0 15px;
    font-family: var(--font-code);
    font-size: var(--fs-label-xs);
    font-weight: 500;
    text-transform: uppercase;
    letter-spacing: var(--tracking-label);
    color: color-mix(in srgb, var(--chrome-ink, #ede4d4) 62%, transparent);
    transition: color 0.2s var(--ease-out), background 0.2s var(--ease-out);
  }
  .nav-cell:hover {
    color: var(--chrome-ink, var(--bg));
    background: color-mix(in srgb, var(--chrome-ink, #ede4d4) 7%, transparent);
  }
  /* The current cell is cut out of the band: page ground behind it and an
     accent seam on its bottom edge. "You are stood here", without a filled
     block shouting it. */
  .nav-cell[aria-current='page'] {
    color: var(--text-primary);
    background: var(--bg);
    box-shadow: inset 0 -2px 0 var(--accent);
  }

  .wild-last {
    display: none;
  }
  .hdr-wild {
    display: flex;
    align-items: stretch;
    align-self: stretch;
    flex: none;
  }

  .hdr-right {
    display: inline-flex;
    align-items: center;
    flex: none;
    padding: 0 16px;
    border-left: 1px solid color-mix(in srgb, var(--chrome-ink, #ede4d4) 14%, transparent);
    gap: 12px;
    min-width: 0;
  }

  @media (min-width: 768px) {
    .hdr-meta {
      display: inline-flex;
    }
  }

  /* Phone: the back cell keeps its arrow and drops its word, and the section
     cell tightens. The sub-nav keeps scrolling rather than collapsing into a
     menu — the cells ARE the wayfinding, and a burger hides exactly the thing
     this bar exists to show. */
  @media (max-width: 640px) {
    .back-word {
      display: none;
    }
    .hdr-back,
    .hdr-home {
      padding: 0 12px;
    }
    .hdr-title {
      padding: 0 10px;
      max-width: 38vw;
    }
    /* The section's own cells need the width more. */
    .hdr-wild:not(.alone),
    .hdr-title.twice {
      display: none;
    }
    .wild-last {
      display: inline-flex;
    }
    .nav-cell {
      padding: 0 11px;
    }
    /* The fade says there is more to the right; the room after the last cell
       keeps the fade off it once you get there. */
    .hdr-strip {
      padding-right: 20px;
      -webkit-mask-image: linear-gradient(to right, var(--chrome-ink) calc(100% - 22px), transparent);
      mask-image: linear-gradient(to right, var(--chrome-ink) calc(100% - 22px), transparent);
    }
    .hdr-right {
      padding: 0 8px;
    }
  }
</style>
