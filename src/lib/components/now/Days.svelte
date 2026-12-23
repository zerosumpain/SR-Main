<script lang="ts">
  // Every page view of the last 28 days, a dot each, dropped into a column a
  // day. A small figure walks along the tops, a second a day, and its label
  // says which day and how many. Pointing, tapping or the arrow keys take it
  // over; the same figures are there as a table.
  import { bestDay, columnAt, DOT_CAP, dayDots, layDays, topOf, touching, walker, type Spot } from '$lib/now/days';
  import { eachWords, full, plural, tally } from '$lib/now/maths';
  import { useStage } from '$lib/now/stage.svelte';
  import Change from './Change.svelte';
  import DayTable from './DayTable.svelte';
  import Drawing from './Drawing.svelte';
  import Figure from './Figure.svelte';
  import Key from './Key.svelte';
  import Poster from './Poster.svelte';

  /** Oldest first, today last. Empty when the counter isn't answering. */
  let { days }: { days: { date: string; count: number }[] } = $props();

  const stage = useStage();
  const counts = $derived(days.map((d) => d.count));
  const total = $derived(counts.reduce((n, c) => n + c, 0));
  const best = $derived(bestDay(counts));
  const today = $derived(counts.at(-1) ?? 0);
  const per = $derived(tally(total, DOT_CAP).per);
  const name = (i: number, long = false) =>
    i === days.length - 1 && !long ? 'Today so far' : new Date(`${days[i].date}T12:00:00Z`).toLocaleDateString('en-GB', { weekday: long ? 'long' : 'short', day: 'numeric', month: long ? 'long' : 'short', timeZone: 'UTC' });

  let pick = $state<number | null>(null);
  let day = $state(0);
  let near = $state(false);
  /** Held still, the walker stands on the best day, and its label moves over for it. */
  let beside = $state(false);
  let w = $state(0);
  let h = $state(0);
  let tag = $state<HTMLElement>();
  let label = $state<HTMLElement>();
  /** Where the best day's label hangs, once the plot has a size. */
  const peak = $derived(w && total ? topOf(layDays({ w, h }, counts), best) : null);
  /** The foot of that label: just clear of its column. */
  const hang = $derived(Math.max(50, (peak?.y ?? 0) - 10));
  const walk = $derived({ counts, pick });

  function tell(s: Spot) {
    if (day !== s.day) day = s.day;
    if (!tag || !label || !peak) return;
    const right = s.x > w * 0.6;
    const [x, foot] = [Math.round(s.x + (right ? 14 : -14)), Math.round(Math.max(52, s.y))];
    // The best day's label steps aside only when the walker or its own label would be on top of it.
    const [wide, tall] = [label.offsetWidth, label.offsetHeight];
    const from = peak.x > w * 0.6 ? peak.x + 14 - wide : peak.x - 14;
    const box = [from - 6, hang - tall - 4, from + wide + 6, hang + 4] as const;
    const tagged = right ? ([x - tag.offsetWidth, foot - tag.offsetHeight, x, foot] as const) : ([x, foot - tag.offsetHeight, x + tag.offsetWidth, foot] as const);
    const hide = s.out && (s.day === best || touching(box, tagged) || touching(box, [s.x - 12, s.y, s.x + 12, s.y + 60]));
    if (near !== hide) near = hide;
    if (beside === s.out) beside = !s.out;
    tag.style.transform = `translate(${x}px, ${foot}px) translate(${right ? '-100%' : '0'}, -100%)`;
    tag.dataset.out = s.out ? '1' : '0';
    tag.style.textAlign = right ? 'right' : 'left';
  }
  const painting = walker(tell);

  const over = (e: PointerEvent) => {
    const box = (e.currentTarget as HTMLElement).getBoundingClientRect();
    pick = columnAt(e.clientX - box.left, box.width, days.length);
  };
  function keys(e: KeyboardEvent) {
    // From the day that was read out, not from wherever the walker happens to be.
    const from = pick ?? best;
    const to = { ArrowLeft: from - 1, ArrowDown: from - 1, ArrowRight: from + 1, ArrowUp: from + 1, Home: 0, End: days.length - 1, PageDown: from - 7, PageUp: from + 7 }[e.key];
    if (e.key === 'Escape') pick = null;
    if (to === undefined) return;
    e.preventDefault();
    pick = Math.min(days.length - 1, Math.max(0, to));
  }
</script>

<Poster id="days" ground="ink" label="Page views, 28 days" quiet={days.length ? null : 'Four weeks of dots go here as soon as the counter wakes up.'}>
  {#snippet key()}
    <Key colour="text" round>{eachWords('dot', per, 'view', 'views')}</Key>
    <Key round>Today so far</Key>
  {/snippet}
  <div class="top">
    <div class="total"><Figure value={total} hero /></div>
    <div class="words">
      {#if total}
        <p class="say">{plural(total, 'view')} in four weeks, {#if today}<b>{full(today)}</b>{:else}none{/if} of them today{today ? ' so far' : ', yet'}. {per === 1 ? 'Every one of them is on this poster.' : 'Every one of them is in there somewhere.'}</p>
        <p class="sub">The busiest day was {name(best, true)}, with {full(counts[best])}. My own signed-in visits are taken off.</p>
      {:else}
        <p class="say">views in four weeks. Not one. Either I have upset everyone or the counter has only just been switched on.</p>
      {/if}
      <Change value={today} say={(by) => (by > 0 ? `+${full(by)} just counted` : null)} />
    </div>
  </div>
  <div class="foot">
    <!-- A slider because that is what it is: one of 28 days, moved along with the arrow keys. -->
    <div
      class="plot"
      role="slider"
      tabindex="0"
      aria-label="Views, day by day"
      aria-valuemin={1}
      aria-valuemax={days.length}
      aria-valuenow={(pick ?? best) + 1}
      aria-valuetext={days.length ? `${name(pick ?? best, true)}, ${full(counts[pick ?? best])} ${plural(counts[pick ?? best], 'view')}` : undefined}
      bind:clientWidth={w}
      bind:clientHeight={h}
      onpointermove={over}
      onpointerdown={over}
      onpointerleave={(e) => e.pointerType === 'mouse' && (pick = null)}
      onblur={() => (pick = null)}
      onkeydown={keys}
      {@attach stage?.arrive}
    >
      <div class="over" data-cut-from><Drawing painting={dayDots} data={counts} /></div>
      <div class="over" data-cut-from="walker"><Drawing {painting} data={walk} /></div>
      {#if peak}
        <p class="peak" class:near class:beside class:right={peak.x > w * 0.6} bind:this={label} aria-hidden="true" style="left: {peak.x}px; top: {hang}px"><b>{full(counts[best])}</b> best day, {name(best)}</p>
        <p class="nameday" bind:this={tag} data-out="0" aria-hidden="true"><b>{full(counts[day])}</b> {name(day)}</p>
      {/if}
    </div>
    <p class="axis"><span>{days.length ? name(0) : ''}</span><span><span class="point">Point at a column, or use the arrow keys, for its day</span><span class="tap">Tap a column for its day</span></span><span>Today</span></p>
    <DayTable {days} unit="Views" />
  </div>
</Poster>

<style>
  .top { --hero-fit: 56cqi; --hero-max: min(23rem, 31svh); position: relative; z-index: 2; display: flex; flex-wrap: wrap; align-items: flex-end; gap: 16px 48px; }
  .total { flex: none; }
  .words { flex: 1 1 320px; min-width: 0; display: grid; gap: 10px; }
  .words b { font-weight: 700; }
  .foot { flex: 1; display: flex; flex-direction: column; }
  .plot { position: relative; flex: 1; min-height: 340px; margin-top: -52px; cursor: crosshair; touch-action: pan-y; }
  .over { position: absolute; inset: 0; }
  .peak, .nameday { position: absolute; margin: 0; pointer-events: none; white-space: nowrap; font-size: var(--fs-body-sm); line-height: 1.25; }
  :is(.peak, .nameday) b { display: block; font-family: var(--font-display); font-weight: var(--font-display-weight); font-size: var(--fs-num-md); letter-spacing: -0.04em; line-height: 1.05; }
  .peak { translate: -14px -100%; transition: opacity 0.3s 0.1s; }
  .peak.right { translate: calc(14px - 100%) -100%; text-align: right; }
  /* It would only have dots falling through it before they have landed. */
  .plot:global([data-wait]) .peak { opacity: 0; transition: none; }
  .plot:not(:global([data-wait])) .peak { animation: settle 2.8s; }
  .peak.beside { translate: 24px -100%; }
  .peak.right.beside { translate: calc(-100% - 24px) -100%; }
  .peak.near { opacity: 0; }
  @keyframes settle { 0%, 86% { opacity: 0; } }
  .nameday { top: 0; left: 0; padding: 6px 10px 7px; background: var(--p-text); color: var(--p-ground); }
  .nameday:global([data-out='0']) { visibility: hidden; }
  .axis { display: flex; justify-content: space-between; gap: 16px; margin: 10px 0 0; font-size: var(--fs-body-sm); color: var(--p-soft); }
  .tap { display: none; }
  @media (max-width: 820px) {
    .top { --hero-fit: calc(100cqi - 2 * var(--pad)); --hero-max: 8.5rem; }
    .words { flex-basis: 100%; }
    .plot { flex: none; height: 420px; margin-top: -44px; }
    .point { display: none; }
    .tap { display: inline; }
  }
</style>
