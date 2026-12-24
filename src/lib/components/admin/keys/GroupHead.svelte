<script lang="ts">
  /** The heading over one group of panels on the Keys page. */
  import type { Snippet } from 'svelte';

  let { id, title, note, actions }: { id: string; title: string; note?: Snippet; actions?: Snippet } = $props();
</script>

<header {id}>
  <h2>{title}</h2>
  {#if actions}<div class="act">{@render actions()}</div>{/if}
  {#if note}<p>{@render note()}</p>{/if}
</header>

<style>
  header {
    display: flex;
    flex-wrap: wrap;
    align-items: baseline;
    justify-content: space-between;
    gap: 4px 16px;
    margin: 28px 0 12px;
    scroll-margin-top: var(--layout-sticky-top, 0);
  }
  h2 {
    margin: 0;
    font-family: var(--font-display);
    font-size: var(--fs-display-xs);
    font-weight: var(--font-display-weight);
    letter-spacing: var(--tracking-display);
    color: var(--text-primary);
  }
  p {
    flex-basis: 100%;
    margin: 0;
    font-size: var(--fs-body-sm);
    color: var(--text-secondary);
  }
  p :global(a) {
    color: var(--accent-text);
  }
  .act {
    display: flex;
    align-items: center;
    gap: 12px;
  }
</style>
