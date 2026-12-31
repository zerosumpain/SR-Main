<script lang="ts">
  // The last looks, oldest first: a column for each, a block for each thing in
  // it, in the paint of what weighed most. Pick one and the engine plays it.
  import { WEIGHT, WEIGHTS, mostly, type Thing } from '$lib/daydream/engine';
  import type { Look } from '$lib/daydream/looks';

  interface Shown { id: number; at: string; kind: Look['kind']; things: Thing[] }
  let { looks, picked, onpick }: { looks: Shown[]; picked: number | null; onpick: (id: number) => void } = $props();

  const LANES: Array<{ kind: Look['kind']; name: string; rows: number }> = [
    { kind: 'mail', name: 'The queue', rows: 12 },
    { kind: 'joined', name: 'What goes together', rows: 4 },
    { kind: 'question', name: 'One question', rows: 1 },
  ];
  const time = (iso: string) => new Date(iso).toLocaleTimeString('en-GB', { hour: '2-digit', minute: '2-digit', timeZone: 'Europe/London' });
  const day = (iso: string) => new Date(iso).toLocaleDateString('en-GB', { weekday: 'short', day: 'numeric', month: 'short', timeZone: 'Europe/London' });
  const kept = (s: Shown) => s.things.filter((t) => t.came === 'note').length;
  const lanes = $derived(LANES.filter((l) => looks.some((x) => x.kind === l.kind)));
  const marks = $derived(looks.map((l, i) => (i === 0 || day(looks[i - 1].at) !== day(l.at) ? day(l.at) : null)));
  /** Newest at the right, and that is the end to be looking at. */
  const atEnd = (el: HTMLElement) => void (el.scrollLeft = el.scrollWidth);
  const keyed = $derived(WEIGHTS.filter((w) => w !== 'ambition' || looks.some((l) => l.things.some((t) => t.segs.some((s) => s.weight === w)))));
</script>

<ul class="key" aria-label="What the colours mean">
  {#each keyed as w (w)}<li><i style="background: {WEIGHT[w].paint}"></i>{WEIGHT[w].label}</li>{/each}
  <li><i class="solid"></i>Kept</li><li><i class="faint"></i>Passed over</li>
</ul>

<div class="wrap">
  <div class="names" aria-hidden="true">{#each lanes as l (l.kind)}<span style="height: {l.rows * 11 + 10}px">{l.name}</span>{/each}</div>
  <div class="scroll" use:atEnd>
    {#each looks as l, i (l.id)}
      <button type="button" aria-pressed={picked === l.id} onclick={() => onpick(l.id)} aria-label="{day(l.at)}, {time(l.at)}. {LANES.find((x) => x.kind === l.kind)?.name}: {l.things.length} looked at, {kept(l)} kept">
        {#each lanes as lane (lane.kind)}
          <span class="lane" style="height: {lane.rows * 11 + 10}px">
            {#if lane.kind === l.kind}
              {#each l.things as t (t.id)}{@const m = mostly(t)}<i class:kept={t.came === 'note'} style="background: {m ? WEIGHT[m].paint : 'var(--c-ink)'}"></i>{/each}
            {/if}
          </span>
        {/each}
        <span class="when">{time(l.at)}</span>
        <span class="when day">{marks[i] ?? ''}</span>
      </button>
    {/each}
  </div>
</div>

<style>
  .key { display: flex; flex-wrap: wrap; gap: 6px 18px; margin: 0 0 14px; padding: 0; list-style: none; font-size: var(--fs-label); }
  .key li { display: flex; align-items: center; gap: 7px; }
  .key i { width: 14px; height: 14px; }
  .key .solid { background: var(--c-ink); }
  .key .faint { background: color-mix(in srgb, var(--c-ink) 32%, var(--c-paper)); }
  .wrap { display: grid; grid-template-columns: auto minmax(0, 1fr); gap: 12px; }
  .names { display: grid; gap: 4px; align-content: start; font-size: var(--fs-label); font-weight: 600; }
  .names span { display: flex; align-items: flex-end; padding-bottom: 4px; box-sizing: border-box; }
  .scroll { display: flex; overflow-x: auto; }
  button { display: grid; flex: 1 0 44px; gap: 4px; align-content: start; max-width: 74px; padding: 0 0 6px; border: 0; background: none; color: inherit; font: inherit; cursor: pointer; }
  .lane { display: flex; flex-direction: column-reverse; gap: 2px; box-sizing: border-box; margin-right: 3px; padding: 4px; background: var(--c-cream); }
  .lane i { flex: none; height: 9px; opacity: 0.36; }
  .lane i.kept { opacity: 1; outline: 2px solid var(--c-ink); outline-offset: -1px; }
  button:hover .lane { background: color-mix(in srgb, var(--c-ink) 14%, var(--c-cream)); }
  button[aria-pressed='true'] .lane { background: color-mix(in srgb, var(--c-ink) 22%, var(--c-cream)); }
  button[aria-pressed='true'] .when { font-weight: 700; }
  button:focus-visible { outline: 3px solid var(--c-burnt); outline-offset: -3px; }
  .when { font-size: var(--fs-label-xs); text-align: center; white-space: nowrap; font-variant-numeric: tabular-nums; }
  .day { min-height: 1.4em; overflow: visible; color: var(--soft); text-align: left; }
  @media (max-width: 640px) {
    .wrap { grid-template-columns: minmax(0, 1fr); }
    .names { display: none; }
  }
</style>
