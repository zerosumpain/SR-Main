<script lang="ts">
  // The design studio's page picker: every page the preview can show, by
  // its nav name and grouped by room, found by typing part of its name or
  // address. A combobox: the button opens a search box over a listbox; the
  // arrow keys move, Enter picks, Escape closes. The pages it cannot show
  // are listed under it, with why.
  import { tick } from 'svelte';

  interface Entry {
    route: string;
    path: string;
    name: string;
    group: string;
  }
  interface Props {
    entries: Entry[];
    /** The page in the preview: its route, the address loaded, and its name. */
    route: string | null;
    path: string;
    name: string;
    notListed: { route: string; name: string; why: string }[];
    onpick: (e: Entry) => void;
  }
  let { entries, route, path, name, notListed, onpick }: Props = $props();

  const uid = `pp-${Math.random().toString(36).slice(2, 8)}`;
  let open = $state(false);
  let query = $state('');
  let active = $state(0);
  let root = $state<HTMLDivElement | null>(null);
  let input = $state<HTMLInputElement | null>(null);
  let button = $state<HTMLButtonElement | null>(null);
  let list = $state<HTMLUListElement | null>(null);

  const found = $derived.by(() => {
    const words = query.toLowerCase().split(/\s+/).filter(Boolean);
    if (!words.length) return entries;
    return entries.filter((e) => {
      const hay = `${e.name} ${e.path} ${e.route} ${e.group}`.toLowerCase();
      return words.every((w) => hay.includes(w));
    });
  });
  const groups = $derived([...new Set(found.map((e) => e.group))].map((g) => ({ g, items: found.filter((e) => e.group === g) })));
  const optionId = (i: number) => `${uid}-o${i}`;
  const isCurrent = (e: Entry) => e.route === route;

  async function show() {
    open = true;
    query = '';
    const i = entries.findIndex(isCurrent);
    active = i < 0 ? 0 : i;
    await tick();
    input?.focus();
    scrollActive();
  }
  function close(focusButton = true) {
    open = false;
    if (focusButton) button?.focus();
  }
  function pick(e: Entry) {
    onpick(e);
    close();
  }
  function scrollActive() {
    list?.querySelector<HTMLElement>(`#${optionId(active)}`)?.scrollIntoView({ block: 'nearest' });
  }
  function onKey(e: KeyboardEvent) {
    const n = found.length;
    if (e.key === 'ArrowDown') active = n ? (active + 1) % n : 0;
    else if (e.key === 'ArrowUp') active = n ? (active - 1 + n) % n : 0;
    else if (e.key === 'Home' && e.ctrlKey) active = 0;
    else if (e.key === 'End' && e.ctrlKey) active = Math.max(0, n - 1);
    else if (e.key === 'PageDown') active = Math.min(n - 1, active + 8);
    else if (e.key === 'PageUp') active = Math.max(0, active - 8);
    else if (e.key === 'Enter') {
      if (found[active]) pick(found[active]);
    } else if (e.key === 'Escape') close();
    else if (e.key === 'Tab') close(false);
    else return;
    e.preventDefault();
    void tick().then(scrollActive);
  }
  function onQuery() {
    active = 0;
  }
  function onWindowPointer(e: PointerEvent) {
    if (open && root && !root.contains(e.target as Node)) close(false);
  }
  const reasons = $derived([...new Set(notListed.map((l) => l.why))].map((why) => ({ why, pages: notListed.filter((l) => l.why === why) })));
  /** Where each entry sits in `found`, for its option id. */
  const indexOf = (e: Entry) => found.indexOf(e);
</script>

<svelte:window onpointerdown={onWindowPointer} />

<div class="pp" bind:this={root}>
  <button
    type="button"
    class="pp-button"
    bind:this={button}
    aria-haspopup="listbox"
    aria-expanded={open}
    aria-label="Page to preview: {name}"
    title={path}
    onclick={() => (open ? close() : show())}
  >
    <span class="pp-name">{name}</span>
    <span class="pp-path">{path}</span>
    <svg viewBox="0 0 10 10" width="10" height="10" aria-hidden="true"><path d="M1.5 3.5 5 7l3.5-3.5" /></svg>
  </button>

  {#if open}
    <div class="pp-panel">
      <input
        bind:this={input}
        bind:value={query}
        oninput={onQuery}
        onkeydown={onKey}
        class="pp-search"
        type="text"
        role="combobox"
        aria-expanded="true"
        aria-controls="{uid}-list"
        aria-autocomplete="list"
        aria-activedescendant={found.length ? optionId(active) : undefined}
        aria-label="Find a page by name or address"
        placeholder="Find a page by name or address"
        autocomplete="off"
        spellcheck="false"
      />
      <ul class="pp-list" id="{uid}-list" role="listbox" aria-label="Pages" bind:this={list}>
        {#each groups as { g, items } (g)}
          <li role="presentation">
            <ul role="group" aria-labelledby="{uid}-g-{g}">
              <li role="presentation" class="pp-group" id="{uid}-g-{g}">{g}</li>
              {#each items as e (e.route)}
                {@const i = indexOf(e)}
                <!-- svelte-ignore a11y_click_events_have_key_events (the search box carries the keys: aria-activedescendant) -->
                <li
                  id={optionId(i)}
                  role="option"
                  aria-selected={isCurrent(e)}
                  class="pp-option"
                  class:active={i === active}
                  onpointermove={() => (active = i)}
                  onclick={() => pick(e)}
                >
                  <span class="pp-o-name">{e.name}</span>
                  <span class="pp-o-path">{e.path}</span>
                  {#if isCurrent(e)}<span class="pp-now">In the preview</span>{/if}
                </li>
              {/each}
            </ul>
          </li>
        {:else}
          <li role="presentation" class="pp-empty">No page matches "{query}".</li>
        {/each}
      </ul>
      {#if notListed.length}
        <details class="pp-left">
          <summary>{notListed.length} pages are not in this list</summary>
          <div class="pp-left-in">
            {#each reasons as r (r.why)}
              <p class="pp-why">{r.why}</p>
              <ul>
                {#each r.pages as l (l.route)}
                  <li><span class="pp-o-name">{l.name}</span> <span class="pp-o-path">{l.route}</span></li>
                {/each}
              </ul>
            {/each}
          </div>
        </details>
      {/if}
    </div>
  {/if}
</div>

<style>
  .pp {
    position: relative;
    flex: 1 1 160px;
    max-width: 260px;
    min-width: 0;
  }
  .pp-button {
    display: flex;
    gap: 10px;
    width: 100%;
    min-width: 0;
    height: 32px;
    padding: 0 10px;
    align-items: center;
    font: inherit;
    font-size: var(--fs-body-sm);
    text-align: left;
    color: inherit;
    background: var(--bg);
    border: 1px solid var(--line-strong);
    border-radius: var(--radius-control);
    cursor: pointer;
  }
  .pp-button svg {
    flex: none;
    margin-left: auto;
    align-self: center;
  }
  /* In the studio's one-row bar the name is enough; the address is in the list. */
  .pp-button .pp-path {
    display: none;
  }
  .pp-button svg path {
    fill: none;
    stroke: currentColor;
    stroke-width: 1.4;
  }
  .pp-name {
    font-weight: 600;
    white-space: nowrap;
    overflow: hidden;
    text-overflow: ellipsis;
    min-width: 0;
  }
  .pp-path,
  .pp-o-path {
    font-family: var(--font-mono);
    font-size: var(--fs-label-xs);
    color: var(--text-muted);
    white-space: nowrap;
    overflow: hidden;
    text-overflow: ellipsis;
    min-width: 0;
  }
  .pp-panel {
    position: absolute;
    z-index: 30;
    top: calc(100% + 4px);
    left: 0;
    width: max(100%, 440px);
    max-width: calc(100vw - 32px);
    background: var(--bg);
    border: 1px solid var(--line-strong);
    border-radius: 2px;
  }
  .pp-search {
    display: block;
    width: 100%;
    padding: 10px 12px;
    font: inherit;
    font-size: var(--fs-body-sm);
    color: inherit;
    background: transparent;
    border: 0;
    border-bottom: 1px solid var(--line-hair);
    border-radius: 0;
  }
  .pp-search:focus {
    outline: 2px solid var(--accent);
    outline-offset: -2px;
  }
  .pp-list,
  .pp-list ul,
  .pp-left ul {
    margin: 0;
    padding: 0;
    list-style: none;
  }
  .pp-list {
    max-height: min(60vh, 520px);
    overflow-y: auto;
  }
  .pp-group {
    position: sticky;
    top: 0;
    padding: 8px 12px 4px;
    font-family: var(--font-mono);
    font-size: var(--fs-label-xs);
    letter-spacing: 0.1em;
    text-transform: uppercase;
    color: var(--text-muted);
    background: var(--bg);
  }
  .pp-option {
    display: grid;
    grid-template-columns: minmax(0, 1fr) auto;
    gap: 2px 10px;
    padding: 7px 12px;
    cursor: pointer;
    border-left: 2px solid transparent;
  }
  .pp-option .pp-o-path {
    grid-column: 1;
  }
  .pp-option.active {
    background: var(--accent-tint-08);
    border-left-color: var(--accent);
  }
  .pp-o-name {
    font-size: var(--fs-body-sm);
  }
  .pp-now {
    grid-column: 2;
    grid-row: 1 / span 2;
    align-self: center;
    font-family: var(--font-mono);
    font-size: var(--fs-label-xs);
    letter-spacing: 0.08em;
    text-transform: uppercase;
    color: var(--accent-text);
  }
  .pp-empty {
    padding: 12px;
    font-size: var(--fs-label);
    color: var(--text-muted);
  }
  .pp-left {
    border-top: 1px solid var(--line-hair);
    font-size: var(--fs-label);
  }
  .pp-left summary {
    padding: 10px 12px;
    cursor: pointer;
    color: var(--text-muted);
  }
  .pp-left-in {
    max-height: 30vh;
    overflow-y: auto;
    padding: 0 12px 10px;
  }
  .pp-left li {
    display: flex;
    gap: 10px;
    align-items: baseline;
    padding: 4px 0;
  }
  .pp-why {
    margin: 10px 0 4px;
    padding-top: 8px;
    border-top: 1px solid var(--line-hair);
    color: var(--text-muted);
  }
</style>
