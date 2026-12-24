<script lang="ts">
  // One idea on a line with five stops. The big disc is where it has got to; the
  // last stop is the check a month after it goes live.
  import { STOPS, type LineItem } from '$lib/site-review/view';

  let { item: i }: { item: Pick<LineItem, 'stop' | 'worked'> } = $props();
</script>

<ol class="track" style="--stops: {STOPS.length}; --at: {i.stop}" aria-label="How far it has got">
  {#each STOPS as s, n (s)}<li aria-current={n === i.stop ? 'step' : undefined}><i class:past={n < i.stop} class:here={n === i.stop} data-worked={n === 4 ? i.worked : null} aria-hidden="true"></i>{s}</li>{/each}
</ol>

<style>
  .track { position: relative; display: grid; grid-template-columns: repeat(var(--stops), minmax(0, 1fr)); list-style: none; margin: 0; padding: 0; font-size: var(--fs-body-sm); font-weight: 600; text-align: center; }
  .track::before, .track::after { content: ''; position: absolute; left: 10%; top: 24px; translate: 0 -50%; background: var(--text-primary); }
  .track::before { width: 80%; height: 2px; }
  .track::after { width: calc(var(--at) * 20%); height: 8px; }
  li { display: grid; grid-template-rows: 48px auto; place-items: center; gap: 8px; }
  i { z-index: 1; box-sizing: border-box; width: 18px; height: 18px; border-radius: 50%; border: 2px solid var(--text-primary); background: var(--surface-page, var(--bg-primary)); }
  .past { background: var(--text-primary); }
  .here { width: 44px; height: 44px; border-width: 8px; background: var(--accent); }
  /* The verdict: a full disc worked, half of one partly, an empty one did not. */
  [data-worked='worked'] { background: var(--text-primary); }
  [data-worked='partly'] { background: linear-gradient(90deg, var(--text-primary) 50%, var(--accent) 50%); }
  [data-worked='no'] { background: transparent; }
  @media (max-width: 640px) { .track { font-size: var(--fs-label); } }
</style>
