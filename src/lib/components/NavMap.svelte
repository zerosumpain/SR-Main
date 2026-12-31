<script lang="ts">
  /**
   * The site's one menu: a sheet hung under the bar, holding every room at
   * once and the box that either goes somewhere or asks jkai.
   *
   *  * Rest on the home icon or the room cell and it opens (the icon still
   *    goes home when pressed). Pressing the room cell opens it on a touch
   *    screen or a keyboard, and `/` opens it from anywhere outside a field.
   *  * The room you are in is marked, and every row says in a line what is
   *    behind it — the rooms used to have menus of their own for that.
   *  * Type a place and Enter goes there; the rows under the box say which.
   *    A line that names no place is a question, and Enter sends it to jkai.
   *  * Under those, the owner's own people, places and things that answer the
   *    line, from the one search every page uses (`$lib/nav/things`).
   *  * With the box empty it shows Most used (the owner's, across every device,
   *    projects included), Lately (the last few places this browser went) and
   *    the rooms. Only those two rows reorder themselves; the rooms never do.
   *
   * It is a wall of posters: a tile for each room, in that room's colour
   * (`ROOMS[].ground`), its name set large. The page you are on is the one row
   * turned inside out. On a phone its foot holds the theme and the studio,
   * which the bar has no room for.
   *
   * Drawn by `RoomMenu`, once per page, so it exists exactly where rooms do:
   * a viewer with three destinations has no use for a map of them.
   */
  import { untrack } from 'svelte';
  import DesignCog from './DesignCog.svelte';
  import ThemeToggle from './sr/ThemeToggle.svelte';
  import { askHref, matchPlaces, passAsk, placeAt, placesFor, withServerPlaces, type Place } from '$lib/nav/go';
  import {
    closeNavMap,
    countVisit,
    dismissNavMap,
    loadMostUsed,
    loadPulse,
    mapHoverLeave,
    mapHoverStay,
    mostUsed,
    navMap,
    navPulse,
    openNavMap,
    pinNavMap,
    readLately,
    recordVisit,
  } from '$lib/nav/nav-map.svelte';
  import { connectionsHref, findThings, GROUP_WORD, isAway, KIND_WORD, thingHref, whenOf, type Found } from '$lib/nav/things';
  import { isItemActive, roomFor, visibleRooms, WILDMIND_ITEM } from '$lib/nav/site-nav';

  let {
    path,
    isOwner = true,
    reach = [],
    anchor,
  }: {
    path: string;
    isOwner?: boolean;
    reach?: readonly string[];
    /** An element on the bar; the sheet hangs from the bar that holds it. */
    anchor?: HTMLElement;
  } = $props();

  const rooms = $derived(visibleRooms(isOwner, reach));
  const places = $derived(placesFor(isOwner, reach));
  const here = $derived(placeAt(path, places));
  const hereRoom = $derived(roomFor(path)?.id);

  let query = $state('');
  let picked = $state(0);
  let lately = $state<string[]>([]);
  let top = $state(48);
  let field = $state<HTMLInputElement>();
  let sheet = $state<HTMLElement>();

  const asking = $derived(query.trim().length > 0);
  /** The owner's box also knows the admin pages and every project. */
  const searchable = $derived(isOwner ? withServerPlaces(places, mostUsed.all) : places);
  const found = $derived(matchPlaces(query, searchable).slice(0, 7));
  /** Only the owner has a jkai to ask. */
  const canAsk = $derived(isOwner && asking);
  /** His own things that answer the line. Shown under the ask, so Enter still asks. */
  let mine = $state.raw<Found | null>(null);
  const mineRows = $derived.by(() => {
    if (!mine || !asking) return [];
    const n = (count: number) => `${count.toLocaleString('en-GB')} ${count === 1 ? 'thing' : 'things'}`;
    const rows = [
      ...mine.names.slice(0, 3).map((x) => ({ href: connectionsHref({ about: x.id }), label: x.name, meta: `${GROUP_WORD[x.group]} in ${n(x.things)}`, act: 'Open' })),
      ...mine.things.slice(0, 5).map((x) => ({ href: thingHref(x), label: x.title, meta: [KIND_WORD[x.kind], whenOf(x)].filter(Boolean).join(', '), act: 'Open' })),
    ];
    if (mine.total > 5) rows.push({ href: connectionsHref({ q: query }), label: `All ${n(mine.total)}`, meta: mine.kinds.slice(0, 4).map((k) => `${k.label} ${k.count.toLocaleString('en-GB')}`).join(', '), act: 'See' });
    return rows;
  });
  const mineFrom = $derived(found.length + (canAsk ? 1 : 0));
  const rowCount = $derived(mineFrom + mineRows.length);
  const topPlaces = $derived(isOwner ? mostUsed.places.filter((p) => p.href !== here?.href).slice(0, 6) : []);
  const latelyPlaces = $derived(
    lately
      .map((href) => places.find((p) => p.href === href))
      .filter((p): p is Place => !!p && p.href !== here?.href && !topPlaces.some((t) => t.href === p.href))
      .slice(0, 4),
  );

  const hereHref = $derived(here?.href);
  $effect(() => {
    if (hereHref) recordVisit(hereHref);
  });

  // A new page: count it, and take the sheet down. Not on the first: this
  // arrives just after the page does, and he may already have opened it. Only
  // the address counts as new: a page that refreshes its data hands down a
  // fresh `reach`, and that must not shut the sheet on what he is typing.
  let arrived = false;
  $effect(() => {
    void path;
    untrack(() => {
      if (isOwner) countVisit(path);
      if (arrived) closeNavMap();
      arrived = true;
    });
  });

  $effect(() => {
    if (!navMap.open) return;
    query = '';
    picked = 0;
    lately = readLately();
    if (isOwner) {
      void loadMostUsed();
      void loadPulse();
    }
    const bar = anchor?.closest('header') ?? anchor?.parentElement;
    if (bar) top = Math.max(0, bar.getBoundingClientRect().bottom);
    field?.focus();
  });

  $effect(() => {
    void query;
    picked = 0;
  });

  $effect(() => {
    const q = query.trim();
    if (!isOwner || !navMap.open || q.length < 2) {
      mine = null;
      return;
    }
    const stop = new AbortController();
    const wait = setTimeout(async () => {
      const got = await findThings({ q, limit: 5 }, { signal: stop.signal });
      // No answer, no rows: the menu is for going places first.
      if (!stop.signal.aborted) mine = got.ok ? got.data : null;
    }, 160);
    return () => {
      clearTimeout(wait);
      stop.abort();
    };
  });

  function typing(target: EventTarget | null): boolean {
    const el = target as HTMLElement | null;
    return !!el?.closest?.('input, textarea, select, [contenteditable=""], [contenteditable="true"]');
  }
  function onWindowKey(e: KeyboardEvent) {
    if (navMap.open) {
      if (e.key === 'Escape') {
        e.preventDefault();
        dismissNavMap();
      }
      return;
    }
    if (e.key !== '/' || e.metaKey || e.ctrlKey || e.altKey || typing(e.target)) return;
    e.preventDefault();
    openNavMap();
  }
  function onWindowPointer(e: PointerEvent) {
    if (!navMap.open) return;
    const t = e.target as Element | null;
    if (t && sheet?.contains(t)) return pinNavMap();
    // The room cell toggles the sheet itself; shutting it here first would
    // turn its press into a reopen.
    if (t?.closest?.('[data-map-trigger]')) return;
    closeNavMap();
  }
  function onFieldKey(e: KeyboardEvent) {
    if (!rowCount) return;
    if (e.key === 'ArrowDown') {
      e.preventDefault();
      picked = (picked + 1) % rowCount;
    } else if (e.key === 'ArrowUp') {
      e.preventDefault();
      picked = (picked - 1 + rowCount) % rowCount;
    } else if (e.key === 'Enter') {
      e.preventDefault();
      // Pressing the row itself, so a place in another app loads the way
      // every other link to it does.
      sheet?.querySelector<HTMLAnchorElement>(`[data-row="${picked}"]`)?.click();
    }
  }
  const live = (href: string) => (isOwner ? navPulse.places[href] : undefined);
</script>

{#snippet line(href: string, fixed: string | undefined)}
  {@const now = live(href)}
  {#if now}
    <span class="item-meta live" class:needs={now.needsYou}>{now.text}</span>
  {:else if fixed}
    <span class="item-meta">{fixed}</span>
  {/if}
{/snippet}

<svelte:window onkeydown={onWindowKey} onpointerdown={onWindowPointer} />

{#if navMap.open}
  <div
    bind:this={sheet}
    class="nav-map"
    role="dialog"
    aria-label="Site map"
    tabindex="-1"
    style="top: {top}px; max-height: calc(100dvh - {top}px)"
    onpointerenter={mapHoverStay}
    onpointerleave={mapHoverLeave}
  >
    <label class="box">
      <span class="box-key" aria-hidden="true">/</span>
      <input
        bind:this={field}
        bind:value={query}
        type="text"
        placeholder={isOwner ? 'Go somewhere, find anything, or ask jkai' : 'Go somewhere'}
        aria-label={isOwner ? 'Go somewhere, find anything, or ask jkai' : 'Go somewhere'}
        autocomplete="off"
        autocapitalize="off"
        spellcheck="false"
        enterkeyhint="go"
        oninput={pinNavMap}
        onkeydown={onFieldKey}
      />
      <span class="box-hint" aria-hidden="true">esc</span>
    </label>

    {#if asking}
      <ul class="rows">
        {#each found as place, i (place.href)}
          <li>
            <a
              href={place.href}
              class="row"
              class:picked={i === picked}
              data-row={i}
              data-sveltekit-reload={place.item.external ? true : undefined}
              onclick={closeNavMap}
              onpointermove={() => (picked = i)}
            >
              <span class="row-label">{place.label}</span>
              <span class="row-meta">{place.context}</span>
              <span class="row-do">Go</span>
            </a>
          </li>
        {/each}
        {#if canAsk}
          <li>
            <a
              href={askHref(query)}
              class="row ask"
              class:picked={picked === found.length}
              data-row={found.length}
              onclick={() => {
                passAsk(query);
                closeNavMap();
              }}
              onpointermove={() => (picked = found.length)}
            >
              <span class="row-label">{query.trim()}</span>
              <span class="row-meta">A question for jkai</span>
              <span class="row-do">Ask</span>
            </a>
          </li>
        {:else if !found.length}
          <li class="none">Nowhere by that name.</li>
        {/if}
        {#if mineRows.length}
          <li class="mine-head" aria-hidden="true">{mine?.loose ? 'Close, in your things' : 'In your things'}</li>
          {#each mineRows as r, i (r.href + i)}
            <li>
              <a
                href={r.href}
                class="row"
                class:picked={mineFrom + i === picked}
                data-row={mineFrom + i}
                data-sveltekit-reload
                target={isAway(r.href) ? '_blank' : undefined}
                rel={isAway(r.href) ? 'noopener' : undefined}
                onclick={closeNavMap}
                onpointermove={() => (picked = mineFrom + i)}
              >
                <span class="row-label">{r.label}</span>
                <span class="row-meta">{r.meta}</span>
                <span class="row-do">{r.act}</span>
              </a>
            </li>
          {/each}
        {/if}
      </ul>
    {:else}
      {#if topPlaces.length}
        <nav class="top" aria-label="Most used">
          <span class="lately-head">Most used</span>
          <ul>
            {#each topPlaces as place (place.href)}
              <li>
                <a
                  href={place.href}
                  data-sveltekit-reload={place.external ? true : undefined}
                  onclick={() => {
                    // Another app's page never runs this one's visit count.
                    if (place.external) countVisit(place.href);
                    closeNavMap();
                  }}
                >
                  <span class="top-label">{place.label}</span>
                  {@render line(place.href, place.context)}
                </a>
              </li>
            {/each}
          </ul>
        </nav>
      {/if}
      {#if latelyPlaces.length}
        <div class="lately">
          <span class="lately-head">Lately</span>
          {#each latelyPlaces as place (place.href)}
            <a href={place.href} class="lately-chip" onclick={closeNavMap}>{place.label}</a>
          {/each}
        </div>
      {/if}
      <div class="rooms">
        {#each rooms as room (room.id)}
          <section class="room" data-ground={room.ground} aria-label={room.label}>
            <h2>{room.label}</h2>
            <p>{room.id === hereRoom ? 'You are here' : room.blurb}</p>
            <ul>
              {#each room.items as item (item.href + item.label)}
                <li>
                  <a
                    href={item.href}
                    aria-current={isItemActive(item, path) ? 'page' : undefined}
                    onclick={closeNavMap}
                  >
                    <span class="item-label">{item.label}</span>
                    {@render line(item.href, item.meta)}
                  </a>
                </li>
              {/each}
            </ul>
          </section>
        {/each}
      </div>
      <!-- What the bar leaves out when it is short of room. jkai's pages keep
           their own day and night, on the bar. -->
      <div class="foot">
        <a href={WILDMIND_ITEM.href} data-sveltekit-reload onclick={closeNavMap}>{WILDMIND_ITEM.label}</a>
        {#if !path.startsWith('/jkai')}<ThemeToggle />{/if}
        <DesignCog allowed={isOwner} />
      </div>
    {/if}
  </div>
{/if}

<style>
  /* The bar carried on downwards: ink in both themes, and the tiles' cream is
     cream in both, so a room is always the colour it was yesterday. */
  .nav-map {
    word-spacing: 0.08em;
    --c-page: var(--c-ink);
    --c-page-text: var(--c-cream);
    position: fixed;
    left: 0;
    right: 0;
    z-index: 45;
    outline: none;
    overflow-y: auto;
    overscroll-behavior: contain;
    background: var(--chrome-bg);
    color: var(--chrome-ink);
    font-family: var(--font-display);
    text-align: left;
  }
  .nav-map :is(a, input):focus-visible {
    outline: none;
  }

  .box {
    display: flex;
    align-items: center;
    gap: 14px;
    padding: 0 20px;
    background: var(--on-ink-08);
  }
  .box-key,
  .box-hint {
    flex: none;
    font-size: var(--fs-body);
    font-weight: var(--font-display-weight, 800);
    color: var(--accent-on-dark);
  }
  .box-hint {
    font-family: var(--font-body);
    font-size: var(--fs-label);
    font-weight: 500;
    color: var(--on-ink-70);
  }
  .box input {
    flex: 1;
    min-width: 0;
    padding: 9px 0;
    border: 0;
    outline: none;
    background: none;
    font-family: var(--font-display);
    font-size: var(--fs-body-lg, 1.1875rem);
    font-weight: var(--font-display-weight, 800);
    letter-spacing: -0.035em;
    color: var(--chrome-ink);
  }
  .box input::placeholder {
    color: var(--on-ink-70);
    opacity: 1;
  }
  .box:focus-within {
    box-shadow: inset 6px 0 0 var(--accent-on-dark);
  }

  ul {
    margin: 0;
    padding: 0;
    list-style: none;
  }

  /* What the box finds. */
  .row {
    display: grid;
    grid-template-columns: minmax(0, 1fr) auto;
    gap: 1px 16px;
    align-items: center;
    padding: 7px 20px;
    text-decoration: none;
    color: var(--chrome-ink);
  }
  .row-label {
    overflow: hidden;
    text-overflow: ellipsis;
    white-space: nowrap;
    font-size: var(--fs-body-lg, 1.25rem);
    font-weight: var(--font-display-weight, 800);
    line-height: 1.15;
    letter-spacing: -0.035em;
  }
  .row-meta {
    grid-column: 1;
    font-family: var(--font-body);
    font-size: var(--fs-label);
    color: var(--on-ink-80);
  }
  .row-do {
    grid-column: 2;
    grid-row: 1 / span 2;
    font-size: var(--fs-body);
    font-weight: var(--font-display-weight, 800);
    letter-spacing: -0.02em;
    color: var(--accent-on-dark);
  }
  /* The row Enter takes. */
  .row.picked,
  .row:focus-visible {
    background: var(--accent-on-dark);
  }
  :is(.row.picked, .row:focus-visible),
  :is(.row.picked, .row:focus-visible) :is(.row-meta, .row-do) {
    color: var(--c-ink);
  }
  .mine-head {
    padding: 12px 20px 4px;
    font-family: var(--font-body);
    font-size: var(--fs-label);
    color: var(--on-ink-80);
  }
  .none {
    padding: 18px 20px;
    font-size: var(--fs-body-lg, 1.25rem);
    font-weight: var(--font-display-weight, 800);
    letter-spacing: -0.035em;
    color: var(--on-ink-80);
  }

  /* The owner's habits, first: six doors in one row. */
  .top,
  .lately {
    padding: 9px 20px;
  }
  .top + .lately {
    padding-top: 0;
  }
  .top ul {
    display: grid;
    grid-template-columns: repeat(6, minmax(0, 1fr));
    gap: 4px;
    margin-top: 6px;
  }
  .top a {
    display: flex;
    flex-direction: column;
    gap: 1px;
    box-sizing: border-box;
    height: 100%;
    padding: 7px 11px;
    text-decoration: none;
    color: var(--chrome-ink);
    background: var(--on-ink-12);
  }
  .top-label {
    font-size: var(--fs-body-sm);
    font-weight: var(--font-display-weight, 800);
    line-height: 1.1;
    letter-spacing: -0.03em;
  }
  .top a:hover,
  .top a:focus-visible {
    color: var(--c-ink);
    background: var(--c-cream);
  }
  .lately {
    display: flex;
    flex-wrap: wrap;
    align-items: center;
    gap: 6px;
  }
  .lately-head {
    margin-right: 8px;
    font-family: var(--font-body);
    font-size: var(--fs-label);
    font-weight: 600;
    color: var(--on-ink-80);
  }
  .lately-chip {
    padding: 7px 12px;
    font-size: var(--fs-label);
    font-weight: var(--font-display-weight, 800);
    letter-spacing: -0.02em;
    text-decoration: none;
    color: var(--chrome-ink);
    background: var(--on-ink-12);
  }
  .lately-chip:hover,
  .lately-chip:focus-visible {
    color: var(--c-ink);
    background: var(--c-cream);
  }

  /* The wall. Each tile's words, line and lit row come from its ground. */
  .rooms {
    display: grid;
    grid-template-columns: repeat(5, minmax(0, 1fr));
  }
  .room {
    padding: 14px 0 10px;
  }
  .room h2 {
    margin: 0;
    padding: 0 20px;
    font-family: var(--font-display);
    font-size: clamp(1.75rem, 2.7vw, 2.5rem);
    font-weight: var(--font-display-weight, 800);
    line-height: 0.9;
    letter-spacing: -0.055em;
    text-transform: uppercase;
    color: var(--p-text);
  }
  .room p {
    margin: 5px 0 7px;
    padding: 0 20px;
    word-spacing: 0;
    font-family: var(--font-body);
    font-size: var(--fs-label);
    line-height: 1.35;
    color: var(--p-soft);
  }
  .room a {
    display: flex;
    flex-direction: column;
    gap: 1px;
    padding: 5px 20px;
    text-decoration: none;
    color: var(--p-text);
  }
  .item-label {
    font-size: var(--fs-body, 1.0625rem);
    font-weight: var(--font-display-weight, 800);
    line-height: 1.05;
    letter-spacing: -0.035em;
  }
  .item-meta {
    word-spacing: 0;
    font-family: var(--font-body);
    font-size: var(--fs-label);
    line-height: 1.25;
    letter-spacing: 0;
  }
  /* Today's figure in place of the fixed line; a dot where it waits on him. */
  .item-meta.needs {
    font-weight: 700;
  }
  .item-meta.needs::before {
    content: '';
    display: inline-block;
    width: 9px;
    height: 9px;
    margin-right: 6px;
    border-radius: 100px;
    vertical-align: 0;
    background: currentColor;
  }
  /* Turned inside out: the page you are on, and the one under the pointer. */
  .room a:hover,
  .room a:focus-visible,
  .room a[aria-current='page'] {
    color: var(--p-ground);
    background: var(--p-text);
  }
  .room a[aria-current='page']:focus-visible {
    outline: 3px solid var(--p-ground);
    outline-offset: -7px;
  }

  .foot {
    display: flex;
    align-items: center;
    padding: 0 8px env(safe-area-inset-bottom);
  }
  .foot a:first-child {
    display: inline-flex;
    align-items: center;
    min-height: var(--bar, 44px);
    margin-right: auto;
    padding: 0 12px;
    font-weight: var(--font-display-weight, 800);
    font-size: var(--fs-nav);
    letter-spacing: -0.015em;
    text-decoration: none;
    color: var(--on-ink-80);
  }
  .foot a:first-child:is(:hover, :focus-visible) {
    color: var(--c-ink);
    background: var(--c-cream);
  }
  /* The bar has these two until it is a phone's. */
  .foot :global(:is(.sr-theme, .design-cog)) {
    display: none;
  }

  /* A wide bar that has WildMind itself needs no foot. */
  @media (min-width: 1101px) {
    :global(.site-nav-bar:has(> .hdr-wild)) .foot {
      display: none;
    }
  }
  @media (max-width: 1000px) {
    .top ul {
      grid-template-columns: repeat(3, minmax(0, 1fr));
    }
    .rooms {
      grid-template-columns: repeat(2, minmax(0, 1fr));
    }
    /* Five into two: the last one takes the row. */
    .room:last-child:nth-child(odd) {
      grid-column: 1 / -1;
    }
  }
  @media (max-width: 640px) {
    .box-hint {
      display: none;
    }
    .box,
    .top,
    .lately,
    .row {
      padding-inline: 16px;
    }
    .top ul {
      grid-template-columns: repeat(2, minmax(0, 1fr));
    }
    .room h2,
    .room p,
    .room a {
      padding-inline: 16px;
    }
    .room h2 {
      font-size: 2rem;
    }
    .room a {
      padding-block: 6px;
    }
    .foot :global(:is(.sr-theme, .design-cog)) {
      display: inline-flex;
    }
  }
  @media print {
    .nav-map {
      display: none;
    }
  }
</style>
