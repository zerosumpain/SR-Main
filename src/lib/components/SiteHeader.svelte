<script lang="ts">
  /**
   * The one top nav bar. Every page wears it, and so does every project.
   *
   * It is drawn like the posters under it: heavy type, flat colour, no
   * hairlines. Read left to right:
   *
   *   [house] [Life] [← up] [NAME] [ its pages … ] ···· [WildMind] [tools] [cog] [jkai]
   *
   *  * HOME is always first, always `/`.
   *  * ROOM opens the site's one menu (`RoomMenu`, `NavMap`). A viewer with too
   *    few pages for rooms wears the flat strip and no room cell.
   *  * BACK is one level up (`parentHref()`; nothing here decides). When the
   *    page above is a cell of the strip, that cell carries the arrow instead,
   *    so no two cells side by side go to the same place.
   *  * NAME is the section's, or a project's own (`own`). It is left out where
   *    the strip already says it.
   *  * THE CURRENT CELL is a solid block in the colour its page opens in
   *    (`pageGround`), standing on the bar's foot, so it runs into the cover
   *    below. A page that opens on plain ink gets a cream block.
   *  * JKAI is the orange block in the corner. A signed-out visitor to the
   *    front page finds Sign in there.
   *
   * A project passes `own` and its pages as `items`: same bar, its own name and
   * cells in the middle, its controls in `right`. Below 1100px those cells take
   * a second row, and `--site-nav-height` says so to whatever measures the bar.
   *
   * The bar is ink in both themes, so nothing here reads a paper token.
   */
  import type { Snippet } from 'svelte';
  import DesignCog from './DesignCog.svelte';
  import JkaiMenu from './JkaiMenu.svelte';
  import RoomMenu from './RoomMenu.svelte';
  import { homeHoverOpen, mapHoverLeave } from '$lib/nav/nav-map.svelte';
  import { pageGround } from '$lib/design/page-ground';
  import type { Ground } from '$lib/now/palette';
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
    back,
    own,
    ground,
    rows = 2,
    mark,
    after,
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
    /** Signed out on the front page, the corner says "Sign in". */
    signedIn?: boolean;
    showBack?: boolean;
    /** The way up, where the manifest's answer is wrong. Null for none. */
    back?: { href: string; label: string } | null;
    /** A project's own name and first page. Its `items` are then its own pages. */
    own?: { label: string; href: string };
    /** The colour of the current cell. Defaults to the one its address opens in. */
    ground?: Ground;
    /** 1 keeps a project's cells on the bar at every width: something else lists them on a phone. */
    rows?: 1 | 2;
    /** A drawn mark before the name. */
    mark?: Snippet;
    /** Drawn after a cell's label, and after `own`'s name: a count, say. */
    after?: Snippet<[{ href: string; current: boolean }]>;
    /** Small metadata beside the section cell (counts, sync status). */
    meta?: Snippet;
    /** Rendered before the home icon — a mobile menu toggle, say. */
    before?: Snippet;
    /** The far right of the strip: live signal, meters, actions. */
    right?: Snippet;
  } = $props();

  const path = $derived(currentPath());
  const section = $derived(activeSection(path));
  const name = $derived(own?.label ?? title ?? section?.label ?? null);
  const nameHref = $derived(own?.href ?? section?.rootHref ?? null);
  const cells = $derived(
    items ? visibleItems(items, isOwner, reach) : own ? [] : navCellsFor(path, isOwner, reach),
  );
  /** No back cell when the way up is the home page: the home icon is beside it. */
  const up = $derived.by(() => {
    if (back !== undefined) return back;
    const href = showBack ? parentHref(path) : null;
    return href && href !== '/' ? { href, label: parentLabel(path) ?? 'Back' } : null;
  });
  const upInStrip = $derived(!!up && cells.some((c) => c.href === up.href));
  const upLit = $derived(!!up && cells.some((c) => c.href === up.href && isItemActive(c, path)));
  /** A strip of the section's own pages does not say its name ("Now, People, Voice" is the House's). */
  const inStrip = $derived(cells.some((c) => c.label === name));
  /** Never beside a cell that already says it: the strip, the way up, or the jkai block. */
  const showName = $derived(!!name && (!!own || (!inStrip && nameHref !== up?.href && (!!title || nameHref !== JKAI_ITEM.href))));
  const nameCurrent = $derived(!!own && path.replace(/\/+$/, '') === own.href.replace(/\/+$/, ''));
  /** Sky is the bar's own dark, near enough: a block of it would not be seen. */
  const block = $derived.by(() => {
    const g = pageGround(ground);
    return g === 'sky' || g === 'ink' || g === 'cream' ? undefined : (g ?? undefined);
  });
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

  let strip = $state<HTMLElement>();
  let stripWidth = $state(0);
  let moved = $state(false);
  /** On a phone a project's controls share the second row: its cells stop where they start. */
  let toolsWidth = $state(0);
  /** On a narrow bar the strip scrolls: bring the cell you are on into it. */
  $effect(() => {
    void path;
    void stripWidth;
    const on = strip?.querySelector<HTMLElement>('[aria-current="page"]');
    if (!strip || !on) return;
    const at = on.offsetLeft - strip.offsetLeft;
    strip.scrollLeft = at - Math.max(0, (strip.clientWidth - on.offsetWidth) / 2);
  });

  /**
   * A cell that would bounce a signed-out visitor off the auth gate is not a
   * link. `/jkai/shared/<token>` is public and its section is jkai, so the
   * title cell was an <a href="/jkai"> pointed straight at /login.
   */
  const nameIsLink = $derived(
    !!nameHref && path !== nameHref && !cells.some((c) => c.href === nameHref) && (!!own || isOwner || !section?.ownerOnly || reach.includes(nameHref)),
  );
</script>

<header class="site-nav-bar" class:roomy={wearsRoomCell} class:two={!!own && rows === 2 && cells.length > 0} class:way-in={showSignIn} style:--tools-width={own && right ? `${toolsWidth}px` : undefined} data-site-header>
  {#if before}
    <div class="hdr-before">{@render before()}</div>
  {/if}

  <a
    href="/"
    class="hdr-home"
    aria-label="Home"
    title="Home"
    onpointerenter={homeHoverOpen}
    onpointerleave={mapHoverLeave}
    aria-current={atHome ? 'page' : undefined}
  >
    <svg viewBox="0 0 24 24" width="20" height="20" aria-hidden="true">
      <path class="roof" d="M12 2 23 12H1z" />
      <path class="walls" d="M4 13h16v9h-5.5v-5.5h-5V22H4z" />
    </svg>
  </a>

  {#if wearsRoomCell}
    <RoomMenu {path} {isOwner} {reach} />
  {/if}

  <!-- Folded into the strip's lit cell, unless a wrapper hides the strip: it shows this then. -->
  {#if up && !(own && up.href === own.href)}
    <a class="hdr-back" class:in-strip={upInStrip} class:lit={upLit} href={up.href} title="Back to {up.label}">
      <span class="arrow" aria-hidden="true">←</span>
      <span class="back-word">{up.label}</span>
    </a>
  {/if}

  {#if showName}
    <svelte:element
      this={nameIsLink || own ? 'a' : 'span'}
      href={nameIsLink || own ? nameHref : undefined}
      class="hdr-name"
      class:marked={!!mark}
      class:own={!!own}
      class:has-cells={cells.length > 0}
      data-ground={nameCurrent && !mark ? block : undefined}
      aria-current={nameCurrent ? 'page' : undefined}
      title={name}
    >
      {#if mark}<span class="mark" aria-hidden="true">{@render mark()}</span>{/if}
      <span class="word">{name}</span>
      {#if own}{@render after?.({ href: own.href, current: nameCurrent })}{/if}
    </svelte:element>
  {/if}

  {#if meta}
    <div class="hdr-meta">{@render meta()}</div>
  {/if}

  {#if cells.length}
    <nav class="hdr-cells" aria-label="{name ?? 'Site'} pages">
      <div class="hdr-strip" class:moved bind:this={strip} bind:clientWidth={stripWidth} onscroll={() => (moved = (strip?.scrollLeft ?? 0) > 4)}>
        {#each cells as item (item.href + item.label)}
          {@const on = isItemActive(item, path)}
          <a
            href={item.href}
            data-sveltekit-reload={item.external || item.href.startsWith('/projects/policy-analysis') ? true : undefined}
            class="nav-cell"
            data-ground={on ? block : undefined}
            aria-current={on ? 'page' : undefined}
            title={upInStrip && item.href === up?.href ? `Back to ${item.label}` : undefined}
          >
            {#if upInStrip && item.href === up?.href}<span class="arrow" aria-hidden="true">←</span>{/if}
            {item.label}{@render after?.({ href: item.href, current: on })}
          </a>
        {/each}
        <!-- On a phone WildMind is a cell at the end, so its own menu does not
             push the site's sections off the bar. -->
        {#if !wearsRoomCell && !own}
          <a href={WILDMIND_ITEM.href} class="nav-cell wild-last" data-sveltekit-reload>{WILDMIND_ITEM.label}</a>
        {/if}
      </div>
    </nav>
  {/if}
  <div class="hdr-spacer"></div>

  <!-- Open to everyone, signed in or not: two view-only windows on the valley.
       A project's bar is the project's, so it is left to the menu there. -->
  {#if !own}
    <span class="hdr-wild" class:alone={!cells.length}>
      <JkaiMenu item={WILDMIND_ITEM} {path} quiet />
    </span>
  {/if}

  {#if right}
    <div class="hdr-right" bind:offsetWidth={toolsWidth}>{@render right()}</div>
  {/if}

  <!-- The owner's way into the design studio, opened on this page. -->
  <DesignCog allowed={isOwner} />

  {#if jkaiCell}
    <JkaiMenu item={jkaiCell} {path} />
  {:else if showSignIn}
    <a href="/login" class="hdr-signin">Sign in</a>
  {/if}
</header>

<style>
  /* The whole bar is in this file, ground and height included, so an app that
     takes the component has taken all of it. `--bar` is its first row and
     `--bar-2` its second; a finger gets taller ones than a mouse.
     `--site-nav-height` is what a page measures by: a plain length, because
     scripts read it. */
  :global(:root:has(.site-nav-bar)) {
    --bar: 40px;
    --bar-2: 36px;
    --site-nav-height: 40px;
  }
  @media (max-width: 900px), (pointer: coarse) {
    :global(:root:has(.site-nav-bar)) {
      --bar: 44px;
      --bar-2: 40px;
      --site-nav-height: 44px;
    }
  }
  .site-nav-bar {
    position: sticky;
    top: 0;
    z-index: 30;
    box-sizing: border-box;
    display: flex;
    align-items: stretch;
    height: var(--bar);
    padding: 0;
    border-bottom: 0;
    background: var(--chrome-bg, #1a1008);
    color: var(--chrome-ink, #ede4d4);
    font-family: var(--font-display);
    text-align: left;
  }
  /* A menu hangs inside the bar, so it is only ever as high as the bar is. Open,
     it goes over whatever the page floats, and stays under its modals (200). */
  .site-nav-bar:has(:global(:is(.nav-map, .jkai-menu.open))) {
    z-index: 90;
  }
  /* Paper does not need wayfinding, and an ink band across the top of every
     printed page costs a toner cartridge to say nothing. */
  @media print {
    .site-nav-bar {
      display: none;
    }
  }

  /* Every cell has one shape: the bar's full height, heavy type, no line
     between it and the next. What each one says is the only difference. */
  .hdr-home,
  .hdr-back,
  .hdr-name,
  .hdr-signin,
  .nav-cell {
    display: inline-flex;
    align-items: center;
    flex: none;
    gap: 7px;
    padding: 0 10px;
    font-size: var(--fs-nav, 0.875rem);
    font-weight: var(--font-display-weight, 800);
    line-height: 1;
    letter-spacing: -0.015em;
    word-spacing: 0.1em;
    white-space: nowrap;
    text-decoration: none;
    color: inherit;
  }
  .nav-cell,
  .hdr-back {
    color: var(--on-ink-80, rgba(237, 228, 212, 0.8));
  }
  :is(.nav-cell, .hdr-back, .hdr-name):hover {
    color: var(--chrome-ink, #ede4d4);
    background: var(--on-ink-12, rgba(237, 228, 212, 0.12));
  }
  :is(.hdr-home, .hdr-back, .hdr-name, .nav-cell):focus-visible {
    outline: 3px solid var(--accent-on-dark);
    outline-offset: -3px;
  }
  .hdr-back.in-strip {
    display: none;
  }
  .arrow {
    font-weight: 700;
  }

  .hdr-home {
    padding: 0 10px 0 14px;
  }
  .hdr-home svg {
    display: block;
  }
  .hdr-home .roof {
    fill: var(--accent-on-dark);
  }
  .hdr-home .walls {
    fill: currentColor;
  }
  .hdr-home:hover .roof {
    fill: var(--chrome-ink, #ede4d4);
  }
  .hdr-home:hover .walls {
    fill: var(--accent-on-dark);
  }

  .hdr-name {
    min-width: 0;
    max-width: min(42vw, 420px);
    text-transform: uppercase;
    font-size: var(--fs-body-sm, 1rem);
    letter-spacing: -0.035em;
  }
  .hdr-name .word {
    overflow: hidden;
    text-overflow: ellipsis;
    /* The tails of letters, inside the clip. */
    padding-block: 0.2em;
  }
  .hdr-name .mark {
    display: inline-flex;
    flex: none;
  }
  .hdr-name .mark :global(svg) {
    display: block;
    width: 22px;
    height: 22px;
  }

  /* You are here: a solid block. Cream, or the colour of the page below. */
  .nav-cell[aria-current='page'],
  .hdr-name[aria-current='page']:not(.marked) {
    color: var(--chrome-bg, #1a1008);
    background: var(--chrome-ink, #ede4d4);
  }
  .nav-cell[data-ground],
  .hdr-name[data-ground]:not(.marked) {
    color: var(--p-text);
    background: var(--p-ground);
  }
  :is(.nav-cell, .hdr-name)[data-ground]:focus-visible {
    outline-color: var(--p-text);
  }

  .hdr-before,
  .hdr-meta {
    display: inline-flex;
    align-items: center;
    flex: none;
    min-width: 0;
  }
  .hdr-meta {
    display: none;
    padding: 0 10px;
    font-family: var(--font-body);
  }

  .hdr-cells {
    display: flex;
    align-items: stretch;
    min-width: 0;
    flex: 0 1 auto;
  }
  /* The strip scrolls when it must; a menu cell sits outside it, because a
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
    flex: 1 0 0;
  }
  .wild-last {
    display: none;
  }
  .hdr-wild {
    display: flex;
    flex: none;
  }

  /* The jkai block's place, for somebody who has no jkai. */
  .hdr-signin {
    padding: 0 14px;
    color: #1a1008;
    background: var(--accent-on-dark);
  }
  .hdr-signin:hover {
    background: var(--chrome-ink, #ede4d4);
  }
  .hdr-signin:focus-visible {
    outline: 3px solid #1a1008;
    outline-offset: -5px;
  }

  /* The tools: what this page's controls look like on the bar. A page gives
     its buttons and links `nav-tool`, and `solid` to the one that matters. */
  .hdr-right {
    display: inline-flex;
    align-items: stretch;
    flex: none;
    min-width: 0;
  }
  .site-nav-bar :global(.nav-tool) {
    display: inline-flex;
    align-items: center;
    justify-content: center;
    gap: 7px;
    box-sizing: border-box;
    min-width: var(--bar);
    height: var(--bar);
    padding: 0 9px;
    border: 0;
    border-radius: 0;
    background: none;
    font-family: var(--font-body);
    font-size: var(--fs-label, 0.875rem);
    font-weight: 600;
    line-height: 1;
    letter-spacing: 0;
    text-transform: none;
    text-decoration: none;
    white-space: nowrap;
    color: var(--on-ink-80, rgba(237, 228, 212, 0.8));
    cursor: pointer;
  }
  .site-nav-bar :global(:is(.nav-tool:hover, .nav-tool[aria-expanded='true'])) {
    color: var(--chrome-ink, #ede4d4);
    background: var(--on-ink-12, rgba(237, 228, 212, 0.12));
  }
  .site-nav-bar :global(:is(.nav-tool.solid, .nav-tool[aria-pressed='true'])) {
    color: var(--chrome-bg, #1a1008);
    background: var(--chrome-ink, #ede4d4);
  }
  .site-nav-bar :global(.nav-tool:focus-visible) {
    outline: 3px solid var(--accent-on-dark);
    outline-offset: -3px;
  }
  .site-nav-bar :global(.nav-tool:disabled) {
    opacity: 0.55;
    cursor: default;
  }

  @media (min-width: 768px) {
    .hdr-meta {
      display: inline-flex;
    }
  }

  /* A project's own pages take a row of their own when the bar is short of
     room, so that they are read and not scrolled for. */
  @media (max-width: 1100px) {
    .site-nav-bar.two {
      height: calc(var(--bar) + var(--bar-2));
    }
    .two > :global(:not(.hdr-cells, .nav-map)) {
      height: var(--bar);
      align-self: flex-start;
    }
    .two .hdr-name {
      flex: 0 1 auto;
      max-width: none;
    }
    .two .hdr-cells {
      position: absolute;
      inset: var(--bar) 0 auto;
      height: var(--bar-2);
      background: var(--on-ink-08, rgba(237, 228, 212, 0.08));
    }
    .two .hdr-strip {
      padding-left: 4px;
    }
    :global(:root:has(.site-nav-bar.two)) {
      --site-nav-height: 76px;
    }

    /* The section's own cells need the width more. */
    .hdr-wild:not(.alone),
    .hdr-name.has-cells:not(.own) {
      display: none;
    }
    .wild-last {
      display: inline-flex;
    }
    /* The fade says there is more that way; the room after the last cell keeps
       the fade off it once you get there. */
    .hdr-strip {
      --fade-left: 0px;
      padding-right: 18px;
      -webkit-mask-image: linear-gradient(to right, transparent, black var(--fade-left), black calc(100% - 18px), transparent);
      mask-image: linear-gradient(to right, transparent, black var(--fade-left), black calc(100% - 18px), transparent);
    }
    .hdr-strip.moved {
      --fade-left: 18px;
    }
  }
  /* 44 and 40, as above. */
  @media (max-width: 900px), (max-width: 1100px) and (pointer: coarse) {
    :global(:root:has(.site-nav-bar.two)) {
      --site-nav-height: 84px;
    }
  }

  /* Phone: the back cell keeps its arrow and drops its word. The strip keeps
     scrolling and is never folded away: the cells are the wayfinding. */
  @media (max-width: 640px) {
    .back-word {
      display: none;
    }
    .hdr-home {
      padding: 0 8px 0 12px;
    }
    .hdr-back {
      justify-content: center;
      min-width: 44px;
      padding: 0 8px;
    }
    .nav-cell {
      padding: 0 9px;
    }
    /* The cell above may have slid out of sight, so the arrow stands by itself. */
    .hdr-back.in-strip:not(.lit) {
      display: inline-flex;
    }
    .hdr-back.in-strip:not(.lit) ~ .hdr-cells .nav-cell .arrow {
      display: none;
    }
    .hdr-name {
      flex: 0 1 auto;
      padding: 0 8px;
      max-width: none;
    }
    /* Beside the jkai block, two oranges would read as one. */
    .hdr-name[data-ground='orange']:not(.marked) {
      margin-right: 6px;
    }
    .site-nav-bar :global(.nav-tool) {
      padding: 0 8px;
    }
    /* The name needs the first row, so a project's controls go in the second. */
    .two .hdr-right {
      position: absolute;
      top: var(--bar);
      right: 0;
      height: var(--bar-2);
    }
    .two .hdr-right :global(:is(.nav-tool, .sr-theme)) {
      height: var(--bar-2);
    }
    .two .hdr-cells {
      padding-right: var(--tools-width, 0);
    }
    .hdr-signin {
      padding: 0 13px;
    }
    /* Day or night, and the studio, are at the foot of the menu here. */
    .roomy > .hdr-right :global(.sr-theme),
    .roomy > :global(.design-cog) {
      display: none;
    }
    /* On the front page a visitor is already home. */
    .way-in .hdr-home {
      display: none;
    }
  }
</style>
