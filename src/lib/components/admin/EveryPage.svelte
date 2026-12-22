<script lang="ts">
  /**
   * Every admin page, filed as the menu files it, with a box to find one. Drawn
   * from the menu, so a page cannot be in one and missing from the other.
   */
  import { findPages, type AdminSection } from '$lib/nav/admin-nav';
  import { sectionMark, type Attention } from './attention';
  import AttentionMark from './AttentionMark.svelte';

  let { sections, notes = {}, attention = {} }: { sections: readonly AdminSection[]; notes?: Record<string, string>; attention?: Attention } = $props();
  /** By section, from the whole menu: a search narrows the list, not what is waiting. */
  const marks = $derived(Object.fromEntries(sections.map((s) => [s.id, sectionMark(s, attention)])));

  let query = $state('');
  // The overview is this page.
  const all = $derived(sections.filter((s) => s.items.length > 0));
  const shown = $derived(findPages(all, query));
  const first = $derived(shown[0] ? (shown[0].items[0] ?? shown[0].elsewhere[0]) : undefined);
  let list = $state<HTMLElement>();

  function onKey(e: KeyboardEvent) {
    if (e.key === 'Escape' && query) {
      e.preventDefault();
      query = '';
    }
    // Enter opens the first page found, by pressing its own link.
    if (e.key === 'Enter' && query.trim() && first) {
      e.preventDefault();
      list?.querySelector<HTMLAnchorElement>('[data-page]')?.click();
    }
  }
</script>

<div class="head">
  <h2>Every page</h2>
  <input
    class="text-input"
    type="search"
    bind:value={query}
    onkeydown={onKey}
    placeholder="Find a page, such as spend or keys"
    aria-label="Find an admin page"
    autocomplete="off"
    spellcheck="false"
  />
</div>

<div class="list" bind:this={list}>
  {#each shown as s (s.id)}
    <section class="sr-grid" data-kind="labelled">
      <h3>{s.label}<AttentionMark mark={marks[s.id]} /></h3>
      <ul class="sr-grid" data-kind="cols">
        {#each [...s.items.map((i) => ({ ...i, out: false })), ...s.elsewhere.map((i) => ({ ...i, out: true }))] as p (p.href)}
          <li>
            <a href={p.href} data-page class:picked={!!query.trim() && p.href === first?.href}>
              <span class="top">
                <span class="name">{p.label}<AttentionMark mark={attention[p.href]} /></span>
                {#if p.out}<span class="out" title="Outside admin"><svg viewBox="0 0 10 10" width="10" height="10" fill="none" aria-hidden="true"><path d="M2.5 7.5 7.5 2.5M3.5 2.5h4v4" stroke="currentColor" stroke-width="1.3" /></svg></span>{/if}
                {#if notes[p.href]}<span class="figure">{notes[p.href]}</span>{/if}
              </span>
              <span class="blurb">{p.blurb}</span>
            </a>
          </li>
        {/each}
      </ul>
    </section>
  {:else}
    <p class="none">No admin page matches “{query.trim()}”.</p>
  {/each}
</div>

<style>
  .head {
    display: flex;
    flex-wrap: wrap;
    align-items: center;
    justify-content: space-between;
    gap: 10px 24px;
    margin-bottom: 6px;
  }
  h2 {
    margin: 0;
    font-family: var(--font-display);
    font-size: var(--fs-display-xs);
    font-weight: var(--font-display-weight);
    letter-spacing: var(--tracking-display);
  }
  .head input {
    flex: 0 1 380px;
    min-width: 0;
  }
  section {
    gap: 0 24px;
    padding: 12px 0;
    border-top: 1px solid var(--line);
  }
  h3 {
    display: flex;
    align-items: center;
    align-self: start;
    margin: 0;
    padding-top: 9px;
    font-size: var(--fs-body-sm);
    font-weight: 600;
    color: var(--text-primary);
  }
  ul {
    --cols: 3;
    --cols-phone: 2;
    gap: 0 14px;
    margin: 0;
    padding: 0;
    list-style: none;
  }
  li {
    min-width: 0;
  }
  a {
    display: flex;
    flex-direction: column;
    gap: 1px;
    height: 100%;
    padding: 8px 10px;
    border-left: 2px solid transparent;
    text-decoration: none;
  }
  a:hover,
  .picked {
    border-left-color: var(--accent);
    background: var(--accent-tint-04);
  }
  a:focus-visible {
    outline: 2px solid var(--accent);
    outline-offset: -2px;
  }
  .top {
    display: flex;
    align-items: baseline;
    gap: 7px;
    min-width: 0;
  }
  .name {
    display: inline-flex;
    align-items: center;
    font-weight: 600;
    color: var(--text-primary);
  }
  a:hover .name {
    color: var(--accent-text);
  }
  .out {
    color: var(--text-muted);
  }
  .figure {
    margin-left: auto;
    font-size: var(--fs-label);
    font-weight: 600;
    white-space: nowrap;
    color: var(--accent-text);
  }
  .blurb {
    font-size: var(--fs-label);
    line-height: 1.45;
    color: var(--text-secondary);
  }
  .none {
    margin: 0;
    padding: 18px 0;
    border-top: 1px solid var(--line);
    color: var(--text-secondary);
  }
  @media (max-width: 1100px) {
    ul {
      --cols: 2;
    }
  }
  /* A phone gets the names alone, two across: forty sentences is a lot of
     scrolling past the page you came for. The box still searches them. */
  @media (max-width: 760px) {
    .head input {
      flex: 1 1 100%;
    }
    section.sr-grid {
      grid-template-columns: minmax(0, 1fr);
    }
    h3 {
      padding: 2px 0 4px;
    }
    .blurb {
      display: none;
    }
    ul {
      gap: 0 8px;
    }
    a {
      justify-content: center;
      min-height: 44px;
      padding: 4px 10px;
      border-left-color: var(--line);
    }
    .top {
      flex-wrap: wrap;
      gap: 0 7px;
    }
    .figure {
      flex-basis: 100%;
      margin: 0;
    }
  }
</style>
