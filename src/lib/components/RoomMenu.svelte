<script lang="ts">
  /**
   * The room cell — the second cell on every bar, after the home icon — and
   * the door to the site's one menu.
   *
   * It names the room you are in (`/health/plan` says LIFE, `/trips` says
   * LIFE) and opens the map (`NavMap`): every room side by side in one block,
   * yours marked, with the box that goes somewhere or asks jkai. There is no
   * second, smaller menu. The rooms used to drop their own lists from five
   * separate cells; John preferred the single block the home icon opened
   * (2026-11-23), so that block is now what every way in opens.
   *
   * On a page in no room (`/`, jkai chat) the cell says NAVIGATION. A bar that
   * passes `only` names that room instead.
   *
   * It renders nothing for a viewer whose reach is too small for rooms (see
   * `wearsRooms`) — their bar is the flat strip, and three destinations need
   * no map.
   *
   * The first one mounted on a page also draws the map, as a sibling: inside
   * the cell, resting on the sheet would count as resting on the cell.
   *
   * Opens on a mouse by hovering, on a touch screen or a keyboard by pressing.
   */
  import { onDestroy } from 'svelte';
  import {
    cellHoverOpen,
    closeNavMap,
    mapHoverLeave,
    navMap,
    openNavMap,
  } from '$lib/nav/nav-map.svelte';
  import { roomFor, visibleRooms, wearsRooms } from '$lib/nav/site-nav';

  let {
    path,
    isOwner = true,
    reach = [],
    only,
    chip = false,
  }: {
    path: string;
    isOwner?: boolean;
    reach?: readonly string[];
    /** A room id: name that room on the cell, whatever page this is. */
    only?: string;
    /** Kept for a bar that is not SiteHeader: a smaller cell, no block of colour. */
    chip?: boolean;
  } = $props();

  const rooms = $derived(wearsRooms(isOwner, reach) ? visibleRooms(isOwner, reach) : []);
  const hereId = $derived(roomFor(path)?.id);
  /** The room this cell names, if it names one. */
  const room = $derived(rooms.find((r) => r.id === (only ?? hereId)));
  const id = $props.id();
  let cell = $state<HTMLButtonElement>();

  /** A mouse has already opened it by arriving, so its press pins rather than shuts. */
  function toggle() {
    if (navMap.open && !navMap.hovered) return closeNavMap();
    openNavMap(cell);
  }

  // One map a page, drawn by whichever room cell got there first.
  $effect(() => {
    if (rooms.length && navMap.host === null) navMap.host = id;
  });
  onDestroy(() => {
    if (navMap.host === id) navMap.host = null;
  });
</script>

{#if rooms.length}
  <nav
    class="room-menu"
    class:open={navMap.open}
    class:here={!!room && room.id === hereId}
    class:chip
    aria-label="Site"
    data-room-menu
    onpointerenter={cellHoverOpen}
    onpointerleave={mapHoverLeave}
  >
    <button
      bind:this={cell}
      type="button"
      class="room-cell"
      aria-expanded={navMap.open}
      aria-haspopup="dialog"
      title={room ? `${room.label}: ${room.blurb}. Everywhere else is in the same menu.` : 'The whole site'}
      data-map-trigger
      onclick={toggle}
    >
      <svg class="bars" viewBox="0 0 20 20" width="17" height="17" aria-hidden="true"><path d="M2 5h16M2 10h16M2 15h16" stroke="currentColor" stroke-width="3" /></svg>
      <span class="room-word">{room ? room.label : 'Navigation'}</span>
    </button>
  </nav>
  {#if navMap.host === id}
    <!-- Fetched once the page is up: only a browser ever draws it, and no page should wait for it. -->
    {#await import('./NavMap.svelte') then { default: NavMap }}
      <NavMap {path} {isOwner} {reach} anchor={cell} />
    {/await}
  {/if}
{/if}

<style>
  /* Literal ink and cream, not --text-primary / --bg: the bars are ink in both
     themes, and this cell sits on all of them. */
  .room-menu {
    display: flex;
    align-items: stretch;
    align-self: stretch;
    flex: none;
  }
  .room-cell {
    display: inline-flex;
    align-items: center;
    gap: 8px;
    padding: 0 11px;
    border: 0;
    border-radius: 0;
    background: none;
    cursor: pointer;
    font-family: var(--font-display);
    font-size: var(--fs-nav, 0.875rem);
    font-weight: var(--font-display-weight, 800);
    line-height: 1;
    letter-spacing: -0.02em;
    color: var(--accent-on-dark);
  }
  .room-cell svg {
    display: block;
    flex: none;
  }
  .room-cell:hover {
    background: rgba(237, 228, 212, 0.12);
  }
  /* Open: the block the sheet hangs from. */
  .room-menu.open .room-cell {
    color: #1a1008;
    background: var(--accent-on-dark);
  }
  .room-menu.chip {
    align-self: center;
  }
  .room-menu.chip .room-cell {
    padding: 6px 8px;
  }
  .room-cell:focus-visible {
    outline: 3px solid var(--accent-on-dark);
    outline-offset: -3px;
  }
  .room-menu.open .room-cell:focus-visible {
    outline-color: #1a1008;
  }

  @media (max-width: 640px) {
    .room-cell {
      justify-content: center;
      min-width: 44px;
      padding: 0 10px;
    }
    /* The lit cell beside it says where you are. The word stays for a reader. */
    .room-word {
      position: absolute;
      width: 1px;
      height: 1px;
      overflow: hidden;
      clip-path: inset(50%);
    }
  }
</style>
