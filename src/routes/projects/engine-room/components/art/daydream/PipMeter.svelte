<script lang="ts">
  // PipMeter — a small cap drawn as the marks it allows, so "at most six" is six things you
  // can count rather than a numeral to take on trust.
  import Figure from '$lib/components/now/Figure.svelte';
  import { useStage } from '$lib/now/stage.svelte';
  let { value, label, sub }: { value: number; label: string; sub?: string } = $props();
  const arrive = useStage()?.arrive;
</script>

<div class="pm" {@attach arrive}>
  <p class="n"><Figure {value} /></p>
  <div class="what">
    <div class="pips" aria-hidden="true">{#each Array(Math.min(value, 40)) as _, i (i)}<span style="--k: {i}"></span>{/each}</div>
    <p class="say">{label}</p>
    {#if sub}<p class="sub">{sub}</p>{/if}
  </div>
</div>

<style>
  .pm { display: flex; gap: 24px; align-items: center; padding-top: 18px; border-top: 4px solid var(--p-text); }
  .n { flex: none; margin: 0; min-width: 1.35em; font-size: clamp(3.5rem, 8cqi, 7.5rem); line-height: 1; }
  .what { flex: 1; min-width: 0; display: grid; gap: 8px; }
  .pips { display: flex; flex-wrap: wrap; gap: 6px; }
  .pips span { width: 28px; height: 28px; background: var(--p-mark); transition: transform 0.45s cubic-bezier(0.3, 1.5, 0.6, 1) calc(var(--k) * 50ms); }
  .pm:global([data-wait]) .pips span { transform: scale(0); }
</style>
