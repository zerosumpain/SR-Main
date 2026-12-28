<script lang="ts">
  // A score as its weights, stacked: as long as it scored, out of 100.
  import { WEIGHT, type Seg } from '$lib/daydream/engine';
  let { segs, gained = segs.length, height = 14, figures = false }: { segs: Seg[]; gained?: number; height?: number; figures?: boolean } = $props();
  const said = $derived(segs.map((s) => `${WEIGHT[s.weight].label} ${s.points}`).join(', '));
</script>

<span class="bar" class:figures style="--h: {height}px" role="img" aria-label={said || 'Nothing'} title={said}>
  {#each segs as s, i (s.weight)}
    <i style="width: {i < gained ? s.points : 0}%; background: {WEIGHT[s.weight].paint}; color: {WEIGHT[s.weight].on}">{#if figures && s.points >= 6}{s.points}{/if}</i>
  {/each}
</span>

<style>
  .bar { display: flex; width: 100%; height: var(--h); background: color-mix(in srgb, var(--c-ink) 9%, var(--c-paper)); }
  /* A line of paper between two paints, so they never touch. */
  i { display: block; flex: none; overflow: hidden; height: 100%; box-sizing: border-box; border-right: 2px solid var(--c-paper); font: 700 var(--fs-label-xs) / var(--h) var(--font-body); font-style: normal; text-align: center; transition: width 0.18s ease-out; }
  @media (prefers-reduced-motion: reduce) { i { transition: none; } }
</style>
