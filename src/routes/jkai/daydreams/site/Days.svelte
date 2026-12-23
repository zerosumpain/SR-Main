<script lang="ts">
  // Thirty days of reviews. One square is one idea it thought of: filled if it
  // reached him, an outline if the second model turned it down. A thick floor
  // with nothing on it is a day it looked and had nothing to say.
  import type { ReviewDay } from '$lib/site-review/view';

  let { days }: { days: ReviewDay[] } = $props();

  let pick = $state<number | null>(null);
  const lastRun = $derived(Math.max(0, days.findLastIndex((d) => d.looked !== null)));
  const on = $derived(pick ?? lastRun);
  const d = $derived(days[on]);

  const over = (e: PointerEvent) => {
    const box = (e.currentTarget as HTMLElement).getBoundingClientRect();
    pick = Math.min(days.length - 1, Math.max(0, Math.floor(((e.clientX - box.left) / box.width) * days.length)));
  };
  function keys(e: KeyboardEvent) {
    const to = { ArrowLeft: on - 1, ArrowDown: on - 1, ArrowRight: on + 1, ArrowUp: on + 1, Home: 0, End: days.length - 1, PageDown: on - 7, PageUp: on + 7 }[e.key];
    if (to === undefined) return;
    e.preventDefault();
    pick = Math.min(days.length - 1, Math.max(0, to));
  }
</script>

<div class="days">
  <!-- A slider because that is what it is: one of thirty days, moved along with the arrow keys. -->
  <div
    class="plot"
    role="slider"
    tabindex="0"
    aria-label="Reviews, day by day"
    aria-valuemin={1}
    aria-valuemax={days.length}
    aria-valuenow={on + 1}
    aria-valuetext="{d.label}{d.looked ? `, ${d.looked}` : ''}. {d.say}"
    onpointermove={over}
    onpointerdown={over}
    onpointerleave={(e) => e.pointerType === 'mouse' && (pick = null)}
    onblur={() => (pick = null)}
    onkeydown={keys}
  >
    {#each days as day, i (i)}
      <span class="day" class:looked={day.looked !== null} class:on={i === on}>
        {#each { length: day.rejected } as _, n (n)}<i></i>{/each}
        {#each { length: day.through } as _, n (n)}<i class="through"></i>{/each}
      </span>
    {/each}
  </div>
  <p class="axis" aria-hidden="true"><span>{days[0].label}</span><span class="read"><b>{d.label}</b> {d.looked ? `${d.looked}. ` : ''}{d.say}</span><span>Today</span></p>
</div>

<style>
  .plot { display: grid; grid-template-columns: repeat(30, minmax(0, 1fr)); align-items: end; min-height: clamp(96px, 13cqi, 176px); cursor: crosshair; touch-action: pan-y; }
  .day { --s: calc(100cqi / 30 * 0.62); display: flex; flex-direction: column; align-items: center; justify-content: flex-end; gap: calc(100cqi / 30 * 0.12); height: 100%; padding-bottom: calc(100cqi / 30 * 0.14); border-bottom: 2px solid var(--p-line); margin-right: 3px; }
  .looked { border-bottom: 6px solid var(--p-text); }
  .day i { box-sizing: border-box; width: var(--s); height: var(--s); border: 2px solid var(--p-text); }
  .day .through { background: var(--p-mark); border-color: var(--p-mark); }
  .on { background: color-mix(in srgb, var(--p-text) 9%, transparent); }
  .axis { display: flex; justify-content: space-between; gap: 20px; margin: 10px 0 0; color: var(--p-soft); }
  .axis > span:not(.read) { flex: none; }
  .read { color: var(--p-text); text-align: center; }
  @media (max-width: 700px) { .axis { flex-wrap: wrap; } .read { order: 3; flex-basis: 100%; text-align: left; } }
</style>
