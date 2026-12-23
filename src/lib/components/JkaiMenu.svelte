<script lang="ts">
  /**
   * The jkai cell and its menu — on every nav bar on the site: SiteHeader (and
   * so PageHeader, HealthShell, the welcome frame and the releases hub), the
   * admin bar and the jkai hub's own masthead.
   *
   * jkai is not one more destination in a row: it is the assistant. So it is
   * the one cell filled with colour and wearing its wordmark.
   *
   * It used to be a spare drawer as well — Daydreams, Trips and the wish list
   * hung under it for want of anywhere else. Those have rooms now (`ROOMS`,
   * drawn by `RoomMenu`), `JKAI_ITEM` carries no children, and the cell is a
   * plain link. The menu below stays for an item that does carry children:
   * a mouse opens it by hovering, the caret opens it for a touch screen or a
   * keyboard, and Escape, a click elsewhere or a change of page closes it.
   *
   * `quiet` is that menu on an ordinary cell: the WildMind cell on the main
   * bar (`WILDMIND_ITEM`), ink like its neighbours, with the two views of the
   * valley under it.
   */
  import { isItemActive, type NavItem } from '$lib/nav/site-nav';

  let { item, path, quiet = false }: { item: NavItem; path: string; quiet?: boolean } = $props();

  let open = $state(false);
  let caret = $state<HTMLButtonElement>();
  let root = $state<HTMLElement>();
  let closeTimer: ReturnType<typeof setTimeout> | undefined;
  // Named, not `$props.id()`: that writes a `$` marker into the page, and the
  // public documents are checked for having no currency sign in them. One bar
  // a page carries each cell, so the label is unique enough.
  const menuId = $derived('nav-menu-' + item.label.toLowerCase());

  function hoverOpen(e: PointerEvent) {
    if (e.pointerType !== 'mouse') return;
    clearTimeout(closeTimer);
    open = true;
  }
  function hoverClose(e: PointerEvent) {
    if (e.pointerType !== 'mouse') return;
    clearTimeout(closeTimer);
    closeTimer = setTimeout(() => (open = false), 180);
  }
  function toggle() {
    clearTimeout(closeTimer);
    open = !open;
  }
  $effect(() => {
    void path;
    open = false;
  });
  function onWindowKey(e: KeyboardEvent) {
    if (e.key !== 'Escape' || !open) return;
    open = false;
    caret?.focus();
  }
  function onWindowPointer(e: PointerEvent) {
    if (!open) return;
    const t = e.target as Element | null;
    if (t?.closest('[data-jkai-menu]') !== root) open = false;
  }
</script>

<svelte:window onkeydown={onWindowKey} onpointerdown={onWindowPointer} />

<nav
  class="jkai-menu"
  class:open
  class:quiet
  aria-label={item.label}
  data-jkai-menu
  bind:this={root}
  onpointerenter={hoverOpen}
  onpointerleave={hoverClose}
>
  <a
    href={item.href}
    data-sveltekit-reload={item.external ? true : undefined}
    class="menu-cell"
    class:solo={!item.children?.length}
    aria-current={path === item.href ? 'page' : undefined}
  >
    {item.label}
  </a>
  {#if item.children?.length}
    <button
      bind:this={caret}
      type="button"
      class="menu-caret"
      aria-expanded={open}
      aria-controls={menuId}
      aria-label="More in {item.label}"
      onclick={toggle}
    >
      <svg viewBox="0 0 10 10" width="10" height="10" aria-hidden="true">
        <path d="M1.5 3.3 5 6.8l3.5-3.5" fill="none" stroke="currentColor" stroke-width="2.4" />
      </svg>
    </button>
    {#if open}
      <ul class="menu" id={menuId}>
        {#each item.children as row (row.href)}
          <li>
            <a
              href={row.href}
              data-sveltekit-reload={row.external ? true : undefined}
              class="menu-row"
              aria-current={isItemActive(row, path) ? 'page' : undefined}
              onclick={() => (open = false)}
            >
              <span class="menu-label">{row.label}</span>
              {#if row.meta}<span class="menu-meta">{row.meta}</span>{/if}
            </a>
          </li>
        {/each}
      </ul>
    {/if}
  {/if}
</nav>

<style>
  /* Filled with the on-dark accent, ink text on it (7:1). Literal ink and
     cream, not --text-primary / --bg: the bars are ink in both themes. */
  .jkai-menu {
    position: relative;
    display: flex;
    align-items: stretch;
    align-self: stretch;
    flex: none;
    background: var(--accent-on-dark);
    color: #1a1008;
  }
  .menu-cell {
    display: inline-flex;
    align-items: center;
    padding: 0 4px 0 15px;
    font-family: var(--font-display);
    font-weight: var(--font-display-weight, 800);
    font-size: var(--fs-body-sm, 1rem);
    line-height: 1;
    letter-spacing: -0.03em;
    white-space: nowrap;
    text-decoration: none;
    color: inherit;
  }
  /* A neighbour of the strip's cells, so their size. */
  .quiet .menu-cell {
    font-size: var(--fs-nav, 0.875rem);
    letter-spacing: -0.015em;
  }
  /* No caret beside it: the cell is the whole block, so it is padded evenly. */
  .menu-cell.solo {
    padding: 0 15px;
  }
  .menu-caret {
    display: inline-flex;
    align-items: center;
    /* 44px to press, partly over the end of the label. */
    margin-left: -14px;
    padding: 0 14px 0 20px;
    border: 0;
    background: none;
    color: inherit;
    cursor: pointer;
  }
  .menu-caret svg {
    transition: transform 0.2s var(--ease-out);
  }
  .jkai-menu.open .menu-caret svg {
    transform: rotate(180deg);
  }
  .jkai-menu:hover {
    background: #ede4d4;
  }
  /* On the chat itself: the cream block of a page you are on. */
  .jkai-menu:not(.quiet):has(.menu-cell[aria-current='page']) {
    background: #ede4d4;
  }
  .menu-caret:focus-visible,
  .menu-cell:focus-visible {
    outline: 3px solid #1a1008;
    outline-offset: -5px;
  }

  /* The menu is a slab of the bar's own cream, as a lit cell is. */
  .menu {
    position: absolute;
    top: 100%;
    right: 0;
    z-index: 40;
    width: 280px;
    max-width: calc(100vw - 32px);
    margin: 0;
    padding: 6px 0;
    list-style: none;
    background: #ede4d4;
    color: #1a1008;
  }
  .menu-row {
    display: flex;
    flex-direction: column;
    gap: 1px;
    padding: 7px 14px;
    text-decoration: none;
    color: inherit;
  }
  .menu-label {
    font-family: var(--font-display);
    font-size: var(--fs-body-sm, 1rem);
    font-weight: var(--font-display-weight, 800);
    line-height: 1.1;
    letter-spacing: -0.03em;
  }
  .menu-meta {
    font-family: var(--font-body);
    font-size: var(--fs-label, 0.875rem);
    line-height: 1.3;
  }
  .menu-row:hover,
  .menu-row:focus-visible,
  .menu-row[aria-current='page'] {
    outline: none;
    color: #ede4d4;
    background: #1a1008;
  }

  /* Quiet: a cell like the strip's, not the filled one. */
  .jkai-menu.quiet {
    background: none;
    color: rgba(237, 228, 212, 0.8);
  }
  .jkai-menu.quiet:hover {
    background: rgba(237, 228, 212, 0.12);
    color: #ede4d4;
  }
  .jkai-menu.quiet.open {
    background: #ede4d4;
    color: #1a1008;
  }
  .quiet .menu-cell {
    padding-left: 13px;
    font-size: var(--fs-body-sm, 1rem);
    letter-spacing: -0.02em;
  }
  .quiet .menu-caret:focus-visible,
  .quiet .menu-cell:focus-visible {
    outline-color: var(--accent-on-dark);
  }
  .quiet.open .menu-caret:focus-visible,
  .quiet.open .menu-cell:focus-visible {
    outline-color: #1a1008;
  }

  @media (max-width: 640px) {
    .menu-cell {
      padding: 0 4px 0 13px;
    }
    .menu-cell.solo {
      padding: 0 13px;
    }
  }
</style>
