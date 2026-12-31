<script lang="ts">
  /**
   * The phone's bar along the foot of every /jkai page, the same in SR-Main and
   * SR-Jkai-Core. The columns are counted from the list, so a sixth cannot
   * push the last one off the screen the way a seventh once did.
   */
  import { page } from '$app/state';
  import { closeNavMap, navMap, openNavMap } from '$lib/nav/nav-map.svelte';

  type Tab = { label: string; href: string; icon: string; here: (path: string) => boolean };
  const under = (root: string) => (path: string) => path === root || path.startsWith(`${root}/`);
  // Drawn on a 20 grid at one stroke weight, like the house in the header.
  const TABS: readonly Tab[] = [
    { label: 'Studio', href: '/jkai', here: (p) => p === '/jkai', icon: 'M2 6h16M4 6v10M16 6v10M4 10h12' },
    { label: 'Factory', href: '/jkai/factory', here: under('/jkai/daydreams'), icon: 'M10 2.5v3M10 14.5v3M2.5 10h3M14.5 10h3M10 7l1 2 2 1-2 1-1 2-1-2-2-1 2-1z' },
    { label: 'Talk', href: '/jkai?new=1', here: () => false, icon: 'M3 4h14v10H9l-4 3v-3H3z' },
    { label: 'Workflows', href: '/jkai/canvas', here: under('/jkai/canvas'), icon: 'M2.5 7.5h5v5h-5zM12.5 3h5v5h-5zM12.5 12h5v5h-5zM7.5 10H10V5.5h2.5M10 10v4.5h2.5' },
  ];
  const MORE = 'M3 5h14M3 10h14M3 15h14';
  const path = $derived<string>(page.url.pathname);
</script>

{#snippet icon(d: string)}
  <svg viewBox="0 0 20 20" width="20" height="20" fill="none" stroke="currentColor" stroke-width="1.4" aria-hidden="true"><path {d} /></svg>
{/snippet}

<nav class="tab-bar" style:--tabs={TABS.length + 1} aria-label="jkai">
  {#each TABS as t (t.href)}
    <a class="tab" class:here={t.here(path)} href={t.href} aria-current={t.here(path) ? 'page' : undefined}>
      {@render icon(t.icon)}<span>{t.label}</span>
    </a>
  {/each}
  <button type="button" class="tab" class:here={navMap.open} aria-expanded={navMap.open} aria-haspopup="dialog" onclick={(e) => (navMap.open ? closeNavMap() : openNavMap(e.currentTarget))}>
    {@render icon(MORE)}<span>More</span>
  </button>
</nav>

<style>
  .tab-bar {
    display: none;
  }
  @media (max-width: 799px) {
    .tab-bar {
      display: grid;
      grid-template-columns: repeat(var(--tabs), minmax(0, 1fr));
      flex: none;
      height: 56px;
      background: var(--chrome-bg);
      /* The strip under the bar on a phone with no home button. */
      padding-bottom: env(safe-area-inset-bottom);
      box-sizing: content-box;
    }
    .tab {
      display: flex;
      flex-direction: column;
      align-items: center;
      justify-content: center;
      gap: 4px;
      min-width: 0;
      height: 56px;
      padding: 0;
      border: 0;
      background: none;
      font-family: var(--font-body);
      font-size: var(--fs-label-xs);
      line-height: 1;
      text-decoration: none;
      color: var(--on-ink-70);
      cursor: pointer;
    }
    /* A seam, not a fill: the accent is never a selected ground. */
    .tab.here {
      color: var(--chrome-ink);
      background: var(--on-ink-08);
      box-shadow: inset 0 -3px 0 var(--accent-on-dark);
    }
    .tab:focus-visible {
      outline: 2px solid var(--accent-on-dark);
      outline-offset: -3px;
    }
  }
</style>
