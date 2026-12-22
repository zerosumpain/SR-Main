<script lang="ts">
  // Split — a section's words beside whatever proves them. The two stand side by side while
  // there is room for both and stack when there isn't, by their own widths, not the window's.
  import type { Snippet } from 'svelte';
  interface Props { intro: Snippet; children: Snippet; /** Line the tops up, for two long columns. */ top?: boolean; /** Give the proof more room. */ wide?: boolean }
  let { intro, children, top = false, wide = false }: Props = $props();
</script>

<div class="split" class:top class:wide>
  <div class="sp-words">{@render intro()}</div>
  <div class="sp-proof">{@render children()}</div>
</div>

<style>
  .split { display: flex; flex-wrap: wrap; align-items: center; gap: clamp(28px, 3.6vw, 48px) clamp(32px, 5cqi, 88px); }
  .top { align-items: flex-start; }
  .sp-words { flex: 1 1 380px; min-width: 0; }
  .sp-proof { flex: 1.15 1 420px; min-width: 0; display: grid; gap: 24px; }
  .wide .sp-proof { flex-grow: 1.7; }
  @container (max-width: 480px) { .sp-words, .sp-proof { flex-basis: 100%; } }
</style>
