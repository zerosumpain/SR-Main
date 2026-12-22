<script lang="ts">
  // Stats — a row of figures. As many across as fit; the rule over each is what joins them.
  import type { Snippet } from 'svelte';
  let { children, min = 200 }: { children: Snippet; /** The narrowest one may get, in pixels. */ min?: number } = $props();
</script>

<div class="stats-row" style="--least: {min}px">{@render children()}</div>

<style>
  .stats-row { display: grid; grid-template-columns: repeat(auto-fit, minmax(min(var(--least), 100%), 1fr)); gap: clamp(22px, 2.6cqi, 40px) clamp(18px, 2.4cqi, 36px); }
  @container (max-width: 480px) { .stats-row { --least: 140px !important; } }
</style>
