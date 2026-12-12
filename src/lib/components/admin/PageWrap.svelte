<script lang="ts">
  // The admin page body. A three-column grid so the workbench opener
  // (PageHeader → TitleBand) can run full-bleed while everything else keeps
  // the page's measure — no 100vw arithmetic, so no sideways scroll when the
  // window has a scrollbar. `--admin-measure` is read by PageHeader to line the
  // band's copy up with the content below it.
  let {
    children,
    width = 'standard',
  }: {
    children: import('svelte').Snippet;
    width?: 'standard' | 'wide' | 'full';
  } = $props();
</script>

<div class="page-wrap" data-width={width}>
  {@render children()}
</div>

<style>
  .page-wrap {
    /* Decision 11: admin pages fill the site's page width; 'standard' and
       'wide' are kept as names for callers but no longer narrow the page. */
    --admin-measure: var(--page-max);
    display: grid;
    grid-template-columns:
      [full-start] minmax(var(--gutter), 1fr)
      [content-start] minmax(0, var(--admin-measure))
      [content-end] minmax(var(--gutter), 1fr)
      [full-end];
    align-content: start;
    width: 100%;
    padding: 0 0 4rem;
    color: var(--text-primary);
    font-family: var(--font-body);
  }
  .page-wrap[data-width='full'] {
    --admin-measure: none;
    grid-template-columns:
      [full-start] var(--gutter)
      [content-start] minmax(0, 1fr)
      [content-end] var(--gutter)
      [full-end];
  }
  .page-wrap > :global(*) {
    grid-column: content;
  }
  .page-wrap > :global(.admin-opener) {
    grid-column: full;
  }
</style>
