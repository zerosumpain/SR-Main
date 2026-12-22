<script lang="ts">
  // One toy block: a box for a field study, a ball for a game, a wedge for a
  // tool, an arch for something an agent built alone. Its colour is its poster's.
  import type { ProjectFamily } from '$lib/projects/views';
  import { HOLE } from './cuts';

  let { family }: { family: ProjectFamily } = $props();
  const r = 100 * HOLE;
</script>

<svg class="block" viewBox="0 0 100 100" aria-hidden="true" focusable="false">
  {#if family === 'study'}<rect width="100" height="100" fill="var(--c-orange)" />
  {:else if family === 'game'}<circle cx="50" cy="50" r="50" fill="var(--c-pale)" />
  {:else if family === 'tool'}<path d="M50 0L100 100H0Z" fill="var(--c-page-text)" />
  {:else}<path d="M0 0H100V100H{50 + r}A{r} {r} 0 0 0 {50 - r} 100H0Z" fill="var(--c-olive)" />{/if}
</svg>

<style>
  .block { display: block; width: 100%; height: 100%; overflow: visible; }
</style>
