<script lang="ts">
  /** A small coloured tile on the trip's overview: one fact, and where it leads. */
  import type { Ground } from '$lib/now/palette';

  let { ground, label, title, line = null, href, onclick }: { ground: Ground; label: string; title: string; line?: string | null; href: string; onclick?: (e: MouseEvent) => void } = $props();
</script>

<a class="tile" data-ground={ground} {href} {onclick}>
  <span class="label">{label}</span>
  <span class="title">{title}</span>
  {#if line}<span class="tail">{line}</span>{/if}
</a>

<style>
  .tile {
    display: flex;
    flex-direction: column;
    gap: 6px;
    box-sizing: border-box;
    min-height: 148px;
    padding: 16px 18px;
    border-radius: var(--radius-card);
    text-decoration: none;
  }
  .tile:hover .title {
    text-decoration: underline;
    text-decoration-thickness: 2px;
    text-underline-offset: 4px;
  }
  .tile:focus-visible {
    outline: 2px solid var(--p-text);
    outline-offset: -6px;
  }
  .label {
    font-size: var(--fs-label);
    color: var(--p-soft);
  }
  .title {
    font-family: var(--font-display);
    font-weight: var(--font-display-weight);
    font-size: var(--fs-display-xs);
    line-height: 1.15;
    letter-spacing: var(--tracking-display);
    color: var(--p-text);
  }
  .tail {
    margin-top: auto;
    font-size: var(--fs-label);
    line-height: 1.4;
    color: var(--p-soft);
  }
</style>
