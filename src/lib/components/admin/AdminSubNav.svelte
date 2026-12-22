<script lang="ts">
  /**
   * The row under the admin bar: the current section's pages as tabs.
   *
   * Where the bar has no room for the section strip (below 1240px),
   * this row opens with a cell naming the section, and pressing it lists every
   * section. That cell is the only way between sections on a phone, so it is
   * drawn on /admin too, which has no tabs of its own.
   */
  import { tick } from 'svelte';
  import { afterNavigate } from '$app/navigation';
  import { page } from '$app/state';
  import { placeOf, reachableSections } from '$lib/nav/admin-nav';
  import { litElsewhere, sectionMark, type Attention } from './attention';
  import AttentionMark from './AttentionMark.svelte';

  let { attention = {} }: { attention?: Attention } = $props();

  const sections = $derived(reachableSections(page.data.isOwner ? null : ((page.data.navReach as string[] | undefined) ?? [])));
  const here = $derived(placeOf(page.url.pathname, sections));
  const section = $derived(here?.section);

  let open = $state(false);
  let bar = $state<HTMLElement>();
  let tabs = $state<HTMLElement>();
  let button = $state<HTMLButtonElement>();

  // Nine tabs do not fit a phone: bring the lit one into the row's view. Only
  // the row scrolls; scrollIntoView would move the page as well.
  afterNavigate(async () => {
    open = false;
    await tick();
    const lit = tabs?.querySelector<HTMLElement>('[aria-current="page"]');
    if (tabs && lit) tabs.scrollLeft = lit.offsetLeft - (tabs.clientWidth - lit.offsetWidth) / 2;
  });

  function onKey(e: KeyboardEvent) {
    if (!open || e.key !== 'Escape') return;
    open = false;
    button?.focus();
  }
  function onPointer(e: PointerEvent) {
    if (open && !bar?.contains(e.target as Node)) open = false;
  }
  /** Tabbing out of the open list shuts it, or it would cover the page behind focus. */
  function onFocusOut(e: FocusEvent) {
    if (open && e.relatedTarget && !bar?.contains(e.relatedTarget as Node)) open = false;
  }
</script>

<svelte:window onkeydown={onKey} onpointerdown={onPointer} />

<div class="admin-subnav" class:bare={!section?.items.length} bind:this={bar} onfocusout={onFocusOut}>
  <div class="row">
    <button
      class="pick"
      type="button"
      bind:this={button}
      aria-label="{section?.label ?? 'Sections'}: change admin section"
      aria-expanded={open}
      aria-controls="admin-section-list"
      onclick={() => (open = !open)}
    >
      {section?.label ?? 'Sections'}
      <svg viewBox="0 0 10 10" width="10" height="10" fill="none" aria-hidden="true"><path d="M1.5 3.5 5 7l3.5-3.5" stroke="currentColor" stroke-width="1.4" /></svg>
    </button>
    {#if section?.items.length}
      <nav class="tabs" aria-label="{section.label} pages" bind:this={tabs}>
        {#each section.items as item (item.href)}
          <a href={item.href} class="section-tab" aria-current={here?.item?.href === item.href ? 'page' : undefined}>{item.label}<AttentionMark mark={attention[item.href]} /></a>
        {/each}
        <!-- A page outside admin joins the row only while it wants looking at. -->
        {#each litElsewhere(section, attention) as item (item.href)}
          <a href={item.href} class="section-tab" title="{item.label}: outside admin">{item.label}<AttentionMark mark={attention[item.href]} /></a>
        {/each}
      </nav>
    {/if}
  </div>
  {#if open}
    <nav id="admin-section-list" class="list" aria-label="Admin sections">
      {#each sections as s (s.id)}
        <a href={s.href} aria-current={s.id === section?.id ? 'page' : undefined} onclick={() => (open = false)}>
          <span class="name">{s.label}<AttentionMark mark={sectionMark(s, attention)} /></span>
          <span class="holds">{s.items.length ? s.items.map((i) => i.label).join(', ') : 'What needs you, and every page'}</span>
        </a>
      {/each}
    </nav>
  {/if}
</div>

<style>
  .admin-subnav {
    position: sticky;
    top: var(--site-nav-height);
    z-index: 20;
    background: var(--bg);
    border-bottom: 1px solid var(--line-hair);
  }
  .row {
    display: flex;
    align-items: stretch;
  }
  .tabs {
    position: relative;
    display: flex;
    align-items: center;
    gap: 0.35rem;
    min-width: 0;
    padding: 8px 24px;
    overflow-x: auto;
    scrollbar-width: none;
  }
  .tabs::-webkit-scrollbar {
    display: none;
  }
  .tabs a {
    flex: none;
  }
  .tabs a:focus-visible,
  .pick:focus-visible,
  .list a:focus-visible {
    outline: 2px solid var(--accent);
    outline-offset: -2px;
  }

  .pick {
    display: none;
    flex: none;
    align-items: center;
    gap: 8px;
    min-height: 44px;
    padding: 0 16px 0 20px;
    border: 0;
    border-right: 1px solid var(--line-strong);
    background: var(--surface-card);
    color: var(--text-primary);
    font-family: var(--font-mono);
    font-size: var(--fs-label);
    font-weight: 500;
    letter-spacing: var(--tracking-label);
    text-transform: uppercase;
    cursor: pointer;
  }
  .pick svg {
    transition: transform var(--t-fast) var(--ease-out);
  }
  .pick[aria-expanded='true'] svg {
    transform: rotate(180deg);
  }

  .list {
    display: none;
    position: absolute;
    top: 100%;
    left: 0;
    right: 0;
    max-height: calc(100dvh - var(--site-nav-height) - 60px);
    overflow-y: auto;
    border-block: 1px solid var(--line-strong);
    background: var(--surface-elevated);
  }
  .list a {
    display: flex;
    flex-direction: column;
    gap: 2px;
    padding: 9px 20px;
    border-left: 3px solid transparent;
    border-bottom: 1px solid var(--line-hair);
    color: var(--text-primary);
    text-decoration: none;
  }
  .list a:hover {
    background: var(--accent-tint-08);
  }
  .list a[aria-current='page'] {
    border-left-color: var(--accent);
  }
  .name {
    display: flex;
    align-items: center;
    font-weight: 600;
  }
  .holds {
    font-size: var(--fs-label);
    line-height: 1.4;
    color: var(--text-secondary);
  }

  .bare {
    display: none;
  }

  /* The same width as AdminTopNav's: below it the bar drops its section strip
     and this row takes the job over. */
  @media (max-width: 1239px) {
    .bare {
      display: block;
    }
    .pick {
      display: inline-flex;
    }
    .list {
      display: block;
    }
    .tabs {
      padding: 7px 12px;
    }
  }
  @media (prefers-reduced-motion: reduce) {
    .pick svg {
      transition: none;
    }
  }
</style>
