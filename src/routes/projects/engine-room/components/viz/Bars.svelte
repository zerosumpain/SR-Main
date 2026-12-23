<script lang="ts">
  // Bars — "this against that, to scale". Thick, flat, longest first or in the order given,
  // with the figure at the end of each.
  import { useStage } from '$lib/now/stage.svelte';
  interface Item { label: string; value: number; note?: string }
  interface Props { items: Item[]; /** Suffix on the value. */ unit?: string; /** Force the scale; otherwise the largest is full width. */ max?: number }
  let { items, unit = '', max }: Props = $props();

  const top = $derived(max ?? Math.max(...items.map((i) => i.value), 0));
  const pct = (v: number) => (top > 0 ? Math.max((v / top) * 100, v > 0 ? 0.8 : 0) : 0);
  const fmt = (v: number) => v.toLocaleString('en-GB');
  const arrive = useStage()?.arrive;
</script>

<ul class="bars" {@attach arrive}>
  {#each items as it, i (it.label)}
    <li style="--i: {i}">
      <span class="b-lab">{it.label}</span><b class="b-val">{fmt(it.value)}{unit}</b>
      <span class="b-track" aria-hidden="true"><span class="b-fill" style="width: {pct(it.value)}%"></span></span>
      {#if it.note}<span class="b-note">{it.note}</span>{/if}
    </li>
  {/each}
</ul>

<style>
  .bars { list-style: none; margin: 0; padding: 0; display: grid; gap: 18px; }
  li { display: grid; grid-template-columns: minmax(0, 1fr) auto; gap: 4px 16px; align-items: baseline; }
  .b-lab { font-size: var(--fs-body-lg); font-weight: 600; line-height: 1.2; }
  .b-lab::first-letter { text-transform: uppercase; }
  .b-val { font-family: var(--font-display); font-weight: var(--font-display-weight); font-size: var(--fs-display-sm); line-height: 1; letter-spacing: var(--tracking-title); }
  .b-track, .b-note { grid-column: 1 / -1; }
  .b-track { height: 30px; background: var(--p-line); }
  .b-fill { display: block; height: 100%; background: var(--p-mark); transform-origin: left; transition: transform 0.9s cubic-bezier(0.2, 0.9, 0.2, 1) calc(var(--i) * 70ms); }
  .bars:global([data-wait]) .b-fill { transform: scaleX(0); }
  .b-note { font-size: var(--fs-body-sm); line-height: 1.4; color: var(--p-soft); }
</style>
