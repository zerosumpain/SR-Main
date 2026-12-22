<script lang="ts">
  // HitRing — the one score that counts, as a cake: of the notes I rated, the slice I called
  // useful. With no live figure there is no slice and the words say so; a dash is honest, a
  // zero would lie.
  import Figure from '$lib/components/now/Figure.svelte';
  import { useStage } from '$lib/now/stage.svelte';

  interface Props { rate: number | null; rated: number | null; windowDays: number }
  let { rate, rated, windowDays }: Props = $props();
  const pct = $derived(rate == null ? null : Math.round(rate * 100));
  const arrive = useStage()?.arrive;
</script>

<div class="hr" {@attach arrive}>
  <svg viewBox="0 0 200 200" role="img" aria-label={pct == null ? 'The live score is not available right now.' : `${pct} percent of the ${rated} notes I rated in the last ${windowDays} days were useful.`}>
    <circle cx="100" cy="100" r="100" fill="var(--c-deep)" />
    <!-- A stroke as wide as the circle is deep fills it, and can be wound round. -->
    <circle class="slice" cx="100" cy="100" r="50" pathLength="100" style="--v: {pct ?? 0}" />
    <circle cx="100" cy="100" r="56" fill="var(--p-ground)" />
  </svg>
  <p class="mid"><Figure value={pct} /><span>{pct == null ? 'not available right now' : '% were useful'}</span></p>
</div>

<style>
  .hr { position: relative; width: 100%; max-width: 560px; aspect-ratio: 1; margin: 0 auto; }
  svg { width: 100%; height: 100%; display: block; }
  .slice { fill: none; stroke: var(--p-mark); stroke-width: 100; stroke-dasharray: var(--v) 100; transform: rotate(-90deg); transform-origin: 100px 100px; transition: stroke-dasharray 1.6s cubic-bezier(0.2, 0.9, 0.2, 1); }
  .hr:global([data-wait]) .slice { stroke-dasharray: 0 100; }
  .mid { position: absolute; inset: 0; margin: 0; display: grid; place-content: center; justify-items: center; text-align: center; font-size: clamp(4.5rem, 11cqi, 10rem); line-height: 1; }
  .mid > span:last-child { font-size: var(--fs-body-lg); font-weight: 700; }
</style>
