<script lang="ts">
  // The projects people actually open, one press from the top of the page, in
  // whichever of the four views is set. For the owner it is his own habit; for
  // anyone else it is what other readers opened this month.
  let { items, owner, edge = false }: { items: { label: string; href: string; external?: boolean }[]; owner: boolean; /** Lined up with the page's own edge, as the posters are. */ edge?: boolean } = $props();
</script>

{#if items.length}
  <nav class="mo" aria-label={owner ? 'The projects you use most' : 'The most opened projects this month'}>
    <div class="mo-in" class:edge>
    <span class="mo-l">{owner ? 'You use most' : 'Most opened'}</span>
    <ul>
      {#each items as p (p.href)}<li><a href={p.href} data-sveltekit-reload={p.external ? '' : undefined}>{p.label}</a></li>{/each}
    </ul>
    </div>
  </nav>
{/if}

<style>
  .mo { background: var(--chrome-bg); color: var(--chrome-ink); border-bottom: 1px solid var(--on-ink-14); }
  /* The views' own measure, so the label stands over the title. */
  .mo-in { display: flex; align-items: center; gap: 6px 18px; box-sizing: border-box; max-width: 1312px; margin: 0 auto; padding: 10px clamp(16px, 4vw, 64px); }
  .edge { max-width: none; padding-inline: var(--gutter); }
  .mo-l { flex: none; font-family: var(--font-mono); font-size: var(--fs-label-xs); letter-spacing: var(--tracking-label); text-transform: uppercase; color: var(--on-ink-70); }
  /* One line that scrolls on a phone: a second line would push the page down. */
  ul { display: flex; gap: 8px; min-width: 0; margin: 0; padding: 2px; list-style: none; overflow-x: auto; scrollbar-width: none; }
  ul::-webkit-scrollbar { display: none; }
  a { display: block; padding: 5px 12px; border: 1px solid var(--on-ink-30); color: var(--chrome-ink); font-size: var(--fs-label); white-space: nowrap; text-decoration: none; }
  a:hover { border-color: var(--accent-on-dark); color: var(--accent-on-dark); }
  a:focus-visible { outline: 2px solid var(--accent-on-dark); outline-offset: 1px; }
</style>
