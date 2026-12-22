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
   *  * With the box empty it shows Most used (the owner's, across every device,
   *    projects included), Lately (the last few places this browser went) and
   *    the rooms. Only those two rows reorder themselves; the rooms never do.
   *
   * Drawn by `RoomMenu`, once per page, so it exists exactly where rooms do:
   * a viewer with three destinations has no use for a map of them.
   */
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
  import { isItemActive, roomFor, visibleRooms } from '$lib/nav/site-nav';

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
  const rowCount = $derived(found.length + (canAsk ? 1 : 0));
  const topPlaces = $derived(isOwner ? mostUsed.places.filter((p) => p.href !== here?.href).slice(0, 6) : []);
  const latelyPlaces = $derived(
    lately
      .map((href) => places.find((p) => p.href === href))
      .filter((p): p is Place => !!p && p.href !== here?.href && !topPlaces.some((t) => t.href === p.href))
      .slice(0, 4),
  );

  // A new page: remember it, and take the sheet down. Not on the first: this
  // arrives just after the page does, and he may already have opened it.
  let arrived = false;
  $effect(() => {
    if (here) recordVisit(here.href);
    if (isOwner) countVisit(path);
    if (arrived) closeNavMap();
    arrived = true;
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
    style="top: {top}px"
    onpointerenter={mapHoverStay}
    onpointerleave={mapHoverLeave}
  >
    <label class="box">
      <span class="box-key" aria-hidden="true">/</span>
      <input
        bind:this={field}
        bind:value={query}
        type="text"
        placeholder={isOwner ? 'Go somewhere, or ask jkai' : 'Go somewhere'}
        aria-label={isOwner ? 'Go somewhere, or ask jkai' : 'Go somewhere'}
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
          <section class="room" class:here={room.id === hereRoom} aria-label={room.label}>
            <h2>
              {room.label}
              {#if room.id === hereRoom}<span class="room-here">You are here</span>{/if}
            </h2>
            <p>{room.blurb}</p>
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
    {/if}
  </div>
{/if}

<style>
  /* The bar carried on downwards, as the room menus are: the chrome's ink and
     cream, because the bars are ink in both themes. */
  .nav-map {
    position: fixed;
    left: 0;
    z-index: 45;
    width: min(960px, 100vw);
    max-height: calc(100dvh - 64px);
    overflow-y: auto;
    background: var(--chrome-bg);
    color: var(--chrome-ink);
    border: 1px solid var(--on-ink-14);
    border-top: 2px solid var(--accent-on-dark);
    box-shadow: 0 14px 32px rgba(0, 0, 0, 0.45);
    text-align: left;
  }

  .box {
    display: flex;
    align-items: center;
    gap: 12px;
    padding: 0 16px;
    border-bottom: 1px solid var(--on-ink-14);
  }
  .box-key,
  .box-hint {
    flex: none;
    font-family: var(--font-code);
    font-size: var(--fs-label-xs);
    letter-spacing: var(--tracking-label);
    text-transform: uppercase;
    color: var(--on-ink-70);
  }
  .box-key {
    color: var(--accent-on-dark);
  }
  .box input {
    flex: 1;
    min-width: 0;
    padding: 15px 0;
    border: 0;
    outline: none;
    background: none;
    font-family: var(--font-body);
    font-size: 1rem;
    color: var(--chrome-ink);
  }
  .box input::placeholder {
    color: var(--on-ink-70);
  }
  .box:focus-within {
    box-shadow: inset 0 -2px 0 var(--accent-on-dark);
  }

  ul {
    margin: 0;
    padding: 0;
    list-style: none;
  }
  .rows li + li {
    border-top: 1px solid var(--on-ink-14);
  }
  .row {
    display: grid;
    grid-template-columns: minmax(0, 1fr) auto;
    gap: 2px 16px;
    align-items: center;
    padding: 11px 16px;
    text-decoration: none;
    color: var(--on-ink-70);
  }
  .row-label {
    overflow: hidden;
    text-overflow: ellipsis;
    white-space: nowrap;
    font-family: var(--font-code);
    font-size: var(--fs-label-xs);
    font-weight: 500;
    text-transform: uppercase;
    letter-spacing: var(--tracking-label);
  }
  /* A question is a sentence, not a label. */
  .row.ask .row-label {
    font-family: var(--font-body);
    font-size: var(--fs-body-sm);
    font-weight: 400;
    text-transform: none;
    letter-spacing: 0;
  }
  .row-meta {
    grid-column: 1;
    font-family: var(--font-code);
    font-size: var(--fs-label-xs);
    letter-spacing: 0.04em;
    color: var(--on-ink-70);
  }
  .row-do {
    grid-column: 2;
    grid-row: 1 / span 2;
    font-family: var(--font-code);
    font-size: var(--fs-label-xs);
    text-transform: uppercase;
    letter-spacing: var(--tracking-label);
    color: var(--on-ink-70);
  }
  /* The row Enter takes: the cream cut-out a current cell wears. */
  .row.picked,
  .row:focus-visible {
    outline: none;
    color: var(--chrome-bg);
    background: var(--chrome-ink);
    box-shadow: inset 3px 0 0 var(--accent);
  }
  .row.picked .row-meta,
  .row.picked .row-do,
  .row:focus-visible .row-meta,
  .row:focus-visible .row-do {
    color: color-mix(in srgb, var(--chrome-bg) 72%, var(--chrome-ink));
  }
  .none {
    padding: 14px 16px;
    font-family: var(--font-code);
    font-size: var(--fs-label-xs);
    letter-spacing: 0.04em;
    color: var(--on-ink-70);
  }

  /* The owner's habits, first: six doors in one row, in the reading face so a
     project's whole name is legible. */
  .top {
    padding: 12px 16px 14px;
    border-bottom: 1px solid var(--on-ink-14);
  }
  .top ul {
    display: flex;
    flex-wrap: wrap;
    margin-top: 8px;
    border: 1px solid var(--on-ink-14);
    border-width: 1px 0 0 1px;
  }
  .top li {
    flex: 1 1 calc(100% / 6);
    min-width: 0;
    box-sizing: border-box;
    border: 1px solid var(--on-ink-14);
    border-width: 0 1px 1px 0;
  }
  .top a {
    display: flex;
    flex-direction: column;
    justify-content: space-between;
    gap: 6px;
    height: 100%;
    padding: 10px 12px;
    text-decoration: none;
    color: var(--chrome-ink);
    background: var(--on-ink-05);
  }
  .top-label {
    font-family: var(--font-body);
    font-size: var(--fs-body-sm);
    font-weight: 600;
    line-height: 1.25;
  }
  .top a:hover,
  .top a:focus-visible {
    outline: none;
    color: var(--chrome-bg);
    background: var(--chrome-ink);
  }
  .top a:hover .item-meta,
  .top a:focus-visible .item-meta {
    color: color-mix(in srgb, var(--chrome-bg) 72%, var(--chrome-ink));
  }
  .lately {
    display: flex;
    flex-wrap: wrap;
    align-items: center;
    gap: 6px 8px;
    padding: 10px 16px;
    border-bottom: 1px solid var(--on-ink-14);
  }
  .lately-head {
    margin-right: 4px;
    font-family: var(--font-code);
    font-size: var(--fs-label-xs);
    text-transform: uppercase;
    letter-spacing: var(--tracking-label);
    color: var(--on-ink-70);
  }
  .lately-chip {
    padding: 4px 10px;
    border: 1px solid var(--on-ink-30);
    border-radius: 100px;
    font-family: var(--font-code);
    font-size: var(--fs-label-xs);
    text-transform: uppercase;
    letter-spacing: var(--tracking-label);
    text-decoration: none;
    color: var(--on-ink-70);
  }
  .lately-chip:hover,
  .lately-chip:focus-visible {
    outline: none;
    color: var(--accent-on-dark);
    border-color: var(--accent-on-dark);
  }

  .rooms {
    display: grid;
    grid-template-columns: repeat(5, minmax(0, 1fr));
  }
  .room {
    padding: 14px 0 10px;
    border-right: 1px solid var(--on-ink-14);
  }
  /* The room you are in: a faint lift and the accent seam along its top. */
  .room.here {
    background: var(--on-ink-05);
    box-shadow: inset 0 2px 0 var(--accent-on-dark);
  }
  .room-here {
    margin-left: 6px;
    font-weight: 400;
    letter-spacing: 0.04em;
    text-transform: none;
    color: var(--on-ink-70);
  }
  .room:last-child {
    border-right: 0;
  }
  .room h2 {
    margin: 0;
    padding: 0 16px;
    font-family: var(--font-code);
    font-size: var(--fs-label-xs);
    font-weight: 500;
    text-transform: uppercase;
    letter-spacing: var(--tracking-label);
    color: var(--accent-on-dark);
  }
  .room p {
    margin: 4px 0 8px;
    padding: 0 16px;
    min-height: 2.6em;
    font-family: var(--font-body);
    font-size: 0.8125rem;
    line-height: 1.3;
    color: var(--on-ink-70);
  }
  .room a {
    display: flex;
    flex-direction: column;
    gap: 2px;
    padding: 7px 16px;
    text-decoration: none;
    color: var(--on-ink-70);
  }
  .item-label {
    font-family: var(--font-code);
    font-size: var(--fs-label-xs);
    font-weight: 500;
    text-transform: uppercase;
    letter-spacing: var(--tracking-label);
  }
  /* What is behind the row, in a line: quiet enough that the labels still
     read as the column. */
  .item-meta {
    font-family: var(--font-body);
    font-size: 0.8125rem;
    line-height: 1.3;
    color: var(--on-ink-70);
  }
  /* Today's figure in place of the fixed line; a dot where it waits on him. */
  .item-meta.live {
    color: var(--chrome-ink);
  }
  .item-meta.needs {
    font-weight: 600;
    color: var(--accent-on-dark);
  }
  .item-meta.needs::before {
    content: '';
    display: inline-block;
    width: 7px;
    height: 7px;
    margin-right: 6px;
    border-radius: 100px;
    vertical-align: 1px;
    background: currentColor;
  }
  .room a:hover,
  .room a:focus-visible {
    outline: none;
    color: var(--accent-on-dark);
    background: var(--on-ink-08);
  }
  .room a:hover .item-meta,
  .room a:focus-visible .item-meta {
    color: var(--on-ink-70);
  }
  .room a[aria-current='page'] {
    color: var(--chrome-bg);
    background: var(--chrome-ink);
    box-shadow: inset 3px 0 0 var(--accent);
  }
  .top a:hover .item-meta.live,
  .top a:focus-visible .item-meta.live,
  .room a[aria-current='page'] .item-meta {
    color: color-mix(in srgb, var(--chrome-bg) 72%, var(--chrome-ink));
  }

  /* Phone: the sheet is the width of the screen and the rooms run two abreast. */
  @media (max-width: 640px) {
    .nav-map {
      border-left: 0;
      border-right: 0;
    }
    .box-hint {
      display: none;
    }
    .top li {
      flex-basis: 50%;
    }
    .rooms {
      grid-template-columns: repeat(2, minmax(0, 1fr));
    }
    .room {
      border-bottom: 1px solid var(--on-ink-14);
    }
    .room:nth-child(2n) {
      border-right: 0;
    }
    .room p {
      min-height: 0;
    }
    .room a {
      padding: 10px 16px;
    }
  }
</style>
