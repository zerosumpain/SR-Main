<script lang="ts">
  /**
   * One day: a poster in the day's colour that says how it stands, beside its
   * map, then its four parts as a two-by-two grid.
   */
  import type { Snippet } from 'svelte';
  import type { PlannedDay } from '$lib/trips/model';
  import type { DecisionDesk } from '$lib/trips/decisions-desk.svelte';
  import type { StageGroup } from '$lib/trips/stages';
  import { dayLabel } from '$lib/trips/changes';
  import type { DayStop, View } from '../line/trip-line';
  import { listText } from '$lib/trips/decisions-view';

  let {
    day,
    stop,
    stops,
    days,
    load,
    from,
    desk,
    onGo,
    map,
    part,
    extra,
    groups,
  }: {
    day: PlannedDay;
    stop: DayStop;
    stops: DayStop[];
    days: PlannedDay[];
    load: string;
    /** Where the day starts from, when somewhere is booked. */
    from: string | null;
    desk: DecisionDesk;
    onGo: (v: View) => void;
    map: Snippet;
    part: Snippet<[StageGroup]>;
    /** Whole-day suggestions and drive times. */
    extra?: Snippet;
    groups: StageGroup[];
  } = $props();

  const i = $derived(stops.findIndex((s) => s.date === day.date));
  const prev = $derived(stops[i - 1] ?? null);
  const next = $derived(stops[i + 1] ?? null);
  const NAMES: Record<string, string> = { morning: 'the morning', lunch: 'lunch', afternoon: 'the afternoon', evening: 'dinner' };
  const free = $derived(stop.meter.filter((m) => !m.full).map((m) => NAMES[m.stage]));
  const places = $derived(day.stops.filter((s) => s.kind === 'wish').length);
  const says = $derived.by(() => {
    const head = `${places === 0 ? 'Nothing planned yet' : places === 1 ? 'One place' : `${places} places`}${load === 'normal' ? '' : `, a ${load} day`}${from ? `, starting from ${from}` : ''}.`;
    if (stop.gone) return head;
    return `${head} ${free.length ? `Still open: ${listText(free)}.` : 'Every part has a plan.'}`;
  });
  const others = $derived(days.filter((d) => d.date !== day.date));
  let withDate = $state('');
  const busyWith = (v: string) => desk.busy === `day:${day.date}:${v}`;
  function ask(variant: 'fuller' | 'lighter' | 'rainy' | 'swap-days') {
    void desk.request({ kind: 'day', target: { date: day.date }, variant, ...(variant === 'swap-days' ? { withDate } : {}) }, `day:${day.date}:${variant}`, 'day');
  }
</script>

<div class="top sr-grid" data-kind="split" data-ratio="even">
  <header class="poster" data-ground={stop.ground}>
    <p class="n" aria-hidden="true">{stop.n}</p>
    <div>
      <h2 id="view-h" tabindex="-1"><span class="dx-vh">Day {stop.n}, </span>{stop.weekday} <span class="stamp">{stop.stamp}</span></h2>
      <p class="says">{says}</p>
    </div>
    {#if !stop.gone}
      <div class="acts">
        {#if free.length}<button class="cta" type="button" disabled={!!desk.busy} onclick={() => ask('fuller')}>{busyWith('fuller') ? 'Working it out…' : 'Fill this day for me'}</button>{/if}
        <details>
          <summary>Change the day</summary>
          <div class="ways">
            <button class="btn sm" type="button" disabled={!!desk.busy} onclick={() => ask('lighter')}>{busyWith('lighter') ? 'Finding…' : 'Make it lighter'}</button>
            <button class="btn sm" type="button" disabled={!!desk.busy} onclick={() => ask('rainy')}>{busyWith('rainy') ? 'Finding…' : 'Plan for rain'}</button>
            {#if others.length}
              <label>Swap with
                <select class="text-input" bind:value={withDate} onchange={() => withDate && ask('swap-days')} disabled={!!desk.busy}>
                  <option value="">a day…</option>
                  {#each others as o (o.date)}<option value={o.date}>{dayLabel(o.date)}</option>{/each}
                </select>
              </label>
            {/if}
          </div>
        </details>
      </div>
    {/if}
  </header>
  <div class="map">{@render map()}</div>
</div>

{#if desk.problem?.where === 'day'}<p class="dx-err" role="alert">{desk.problem.text}</p>{/if}
{#if desk.note?.where === 'day'}<p class="dx-note" role="status">{desk.note.text}</p>{/if}
{@render extra?.()}
{#each day.warnings as wn, wi (wi)}<p class="warn">{wn}</p>{/each}

<div class="parts sr-grid" data-kind="cols">
  {#each groups as g (g.stage)}{@render part(g)}{/each}
</div>

<p class="steps">
  {#if prev}<button class="dx-link" type="button" onclick={() => onGo(prev.date)}>← {prev.weekday}</button>{:else}<span></span>{/if}
  {#if next}<button class="dx-link" type="button" onclick={() => onGo(next.date)}>{next.weekday} →</button>{/if}
</p>

<style>
  .top {
    gap: var(--tile-gap);
    align-items: stretch;
    margin-bottom: var(--tile-gap);
  }
  .poster {
    display: flex;
    flex-direction: column;
    justify-content: space-between;
    gap: 18px;
    min-height: 300px;
    box-sizing: border-box;
    padding: 22px;
    border-radius: var(--radius-card);
  }
  .n {
    margin: 0;
    font-family: var(--font-display);
    font-weight: var(--font-display-weight);
    font-size: var(--fs-num-xl);
    line-height: 0.85;
    letter-spacing: var(--tracking-display);
    color: var(--p-mark);
  }
  h2 {
    margin: 0 0 8px;
    font-family: var(--font-display);
    font-weight: var(--font-display-weight);
    font-size: var(--fs-display-sm);
    line-height: 1.05;
    letter-spacing: var(--tracking-display);
    color: var(--p-text);
  }
  h2:focus {
    outline: none;
  }
  .stamp {
    color: var(--p-soft);
  }
  .says {
    margin: 0;
    font-size: var(--fs-body);
    line-height: 1.45;
    color: var(--p-text);
  }
  .acts {
    display: flex;
    flex-wrap: wrap;
    align-items: flex-start;
    gap: 10px 18px;
  }
  summary {
    cursor: pointer;
    padding: 9px 0;
    font-size: var(--fs-label);
    text-decoration: underline;
    text-underline-offset: 3px;
  }
  .ways {
    display: flex;
    flex-wrap: wrap;
    align-items: center;
    gap: 8px;
    padding-top: 6px;
  }
  .ways label {
    display: inline-flex;
    align-items: center;
    gap: 6px;
    font-size: var(--fs-label);
  }
  .ways select {
    width: auto;
    padding: 5px 8px;
    font-size: var(--fs-label);
    background: var(--p-ground);
    color: var(--p-text);
  }
  .map {
    min-width: 0;
  }
  .parts {
    --cols: 2;
    gap: var(--tile-gap);
    align-items: start;
  }
  .warn {
    margin: 0 0 12px;
    font-size: var(--fs-label);
    color: var(--warn);
  }
  .steps {
    display: flex;
    justify-content: space-between;
    margin: 22px 0 0;
  }
  @media (max-width: 1240px) {
    .parts {
      --cols: 1;
    }
  }
  @media (max-width: 760px) {
    .poster {
      min-height: 0;
    }
    .n {
      font-size: var(--fs-num-lg);
    }
  }
</style>
