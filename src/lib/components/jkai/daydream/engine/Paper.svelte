<script lang="ts">
  // A sheet of the poster's paper: the same by day and by night, because the
  // engine's five paints were chosen against it and against nothing else.
  import type { Snippet } from 'svelte';
  let { children }: { children: Snippet } = $props();
</script>

<div class="paper">{@render children()}</div>

<style>
  .paper {
    --soft: color-mix(in srgb, var(--c-ink) 74%, var(--c-paper));
    --text-primary: var(--c-ink);
    --text-secondary: var(--soft);
    --text-muted: var(--soft);
    --accent: var(--c-burnt);
    --accent-text: var(--c-burnt);
    --bg: var(--c-paper);
    --surface-card: var(--c-cream);
    --line: color-mix(in srgb, var(--c-ink) 26%, var(--c-paper));
    --line-hair: color-mix(in srgb, var(--c-ink) 15%, var(--c-paper));
    --line-strong: var(--c-ink);
    min-width: 0;
    padding: clamp(14px, 1.8vw, 26px);
    background: var(--c-paper);
    color: var(--c-ink);
  }
</style>
