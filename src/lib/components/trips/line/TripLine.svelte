<script lang="ts">
  /**
   * The Line: the trip down the left of the page, as the iPhone app draws a
   * day. It opens on a sentence; then the whole trip, each day in its own
   * colour with what it holds, and the few things to deal with. The line is
   * solid to a day that is planned and dotted to one with room in it. It is
   * the page's only navigation. On a phone it is the first thing on the page;
   * inside a day it folds to a row of discs that stays under your thumb.
   */
  import type { DayStop, View } from './trip-line';
  import { viewHref } from './trip-line';

  let {
    sentence,
    when,
    stops,
    view,
    onGo,
    toBook,
    toDecide,
    toCheck,
  }: {
    sentence: string;
    when: string;
    stops: DayStop[];
    view: View;
    onGo: (v: View) => void;
    toBook: number;
    toDecide: number;
    /** Assumptions to confirm. */
    toCheck: number;
  } = $props();

  function go(e: MouseEvent, v: View) {
    // A new tab, a new window: the address does it.
    if (e.metaKey || e.ctrlKey || e.shiftKey || e.button !== 0) return;
    e.preventDefault();
    onGo(v);
  }
  const STAGE: Record<string, string> = { morning: 'morning', lunch: 'lunch', afternoon: 'afternoon', evening: 'evening' };
  const meterText = (s: DayStop) => {
    const free = s.meter.filter((m) => !m.full).map((m) => STAGE[m.stage]);
    return free.length ? `Still open: ${free.join(', ')}` : 'Every part planned';
  };
  const extras = $derived([
    { v: 'book' as const, short: 'Book', title: 'Travel and bookings', line: toBook ? 'Most urgent first' : 'Nothing left to book', figure: toBook ? `${toBook} to book` : null },
    { v: 'decide' as const, short: 'Decide', title: 'To decide', line: toDecide ? 'Suggestions and quick questions' : 'Nothing waiting for you', figure: toDecide ? String(toDecide) : null },
    { v: 'know' as const, short: 'Notes', title: 'What it knows', line: 'The trip, your notes, what it assumed', figure: toCheck ? `${toCheck} to check` : null },
  ]);
</script>

<nav class="line" class:inside={view !== 'trip'} aria-label="The trip, day by day">
  <p class="say">{sentence}</p>
  <ol>
    <li class="stop" class:dots={(stops[0]?.open ?? 0) > 0 && !stops[0]?.gone}>
      <a href={viewHref('trip')} aria-current={view === 'trip' ? 'page' : undefined} onclick={(e) => go(e, 'trip')}>
        <span class="mark whole" aria-hidden="true"></span>
        <span class="words"><span class="t">The whole trip</span><span class="s">{when}</span></span>
        <span class="short">Trip</span>
      </a>
    </li>
    {#each stops as s, i (s.date)}
      {@const next = stops[i + 1]}
      <li class="stop day" class:gone={s.gone} class:dots={!!next && next.open > 0 && !next.gone}>
        <a href={viewHref(s.date)} aria-current={view === s.date ? 'page' : undefined} onclick={(e) => go(e, s.date)}>
          <span class="mark num" data-ground={s.ground}>{s.n}</span>
          <span class="words">
            <span class="t">{s.weekday} <span class="stamp">{s.stamp}</span></span>
            <span class="s">{s.line}</span>
            <span class="meter" role="img" aria-label={meterText(s)} title={meterText(s)}>{#each s.meter as m (m.stage)}<i class:full={m.full}></i>{/each}</span>
          </span>
          {#if s.open && !s.gone}<span class="fig">{s.open} open</span>{/if}
          <span class="short">{s.weekday.slice(0, 3)}</span>
        </a>
      </li>
    {/each}
    {#each extras as x, i (x.v)}
      <li class="stop" class:first={i === 0} class:last={i === extras.length - 1}>
        <a href={viewHref(x.v)} aria-current={view === x.v ? 'page' : undefined} onclick={(e) => go(e, x.v)}>
          <span class="mark dot" class:lit={!!x.figure} aria-hidden="true"></span>
          <span class="words"><span class="t">{x.title}</span><span class="s">{x.line}</span></span>
          {#if x.figure}<span class="fig">{x.figure}</span>{/if}
          <span class="short">{x.short}</span>
        </a>
      </li>
    {/each}
  </ol>
</nav>

<style>
  .line {
    --rail: 27px;
    min-width: 0;
  }
  .say {
    margin: 0 0 18px;
    font-family: var(--font-display);
    font-weight: var(--font-display-weight);
    font-size: var(--fs-display-xs);
    line-height: 1.2;
    letter-spacing: var(--tracking-display);
    color: var(--text-primary);
  }
  ol {
    margin: 0;
    padding: 0;
    list-style: none;
  }
  .stop {
    position: relative;
  }
  /* The line itself, from this stop's mark to the next. */
  .stop::before {
    content: '';
    position: absolute;
    left: calc(var(--rail) - 1px);
    top: 27px;
    bottom: -27px;
    border-left: 2px solid var(--line-strong);
  }
  .stop.dots::before {
    border-left-style: dotted;
  }
  .stop.last::before {
    display: none;
  }
  .stop.first {
    margin-top: 6px;
  }
  a {
    position: relative;
    display: flex;
    align-items: flex-start;
    gap: 12px;
    padding: 10px 12px 10px 10px;
    border-radius: var(--radius-control);
    color: var(--text-primary);
    text-decoration: none;
  }
  a:hover .t {
    text-decoration: underline;
    text-underline-offset: 3px;
  }
  a:focus-visible {
    outline: 2px solid var(--accent);
    outline-offset: -2px;
  }
  /* D4: where you are is an ink fill. */
  a[aria-current] {
    background: var(--text-primary);
    color: var(--bg);
  }
  .mark {
    position: relative;
    z-index: 1;
    flex: none;
    box-sizing: border-box;
    width: 34px;
    height: 34px;
    display: grid;
    place-items: center;
    border-radius: 100px;
  }
  .num {
    border: 1px solid var(--line-strong);
    font-family: var(--font-display);
    font-weight: var(--font-display-weight);
    font-size: var(--fs-body);
    line-height: 1;
  }
  .whole::before,
  .dot::before {
    content: '';
    box-sizing: border-box;
    width: 18px;
    height: 18px;
    border: 3px solid var(--text-primary);
    border-radius: 100px;
    background: var(--bg);
  }
  .dot::before {
    width: 12px;
    height: 12px;
    border-width: 2px;
  }
  .dot.lit::before {
    background: var(--accent);
    border-color: var(--accent);
  }
  a[aria-current] .whole::before {
    border-color: var(--bg);
    background: var(--text-primary);
  }
  .gone .words {
    opacity: 0.7;
  }
  .words {
    flex: 1;
    min-width: 0;
    display: grid;
    gap: 2px;
  }
  .t {
    font-weight: 600;
    font-size: var(--fs-body-sm);
    line-height: 1.3;
  }
  .stamp {
    font-weight: 400;
    opacity: 0.75;
  }
  .s {
    font-size: var(--fs-label);
    line-height: 1.4;
    color: var(--text-secondary);
  }
  a[aria-current] .s {
    color: inherit;
    opacity: 0.85;
  }
  .fig {
    flex: none;
    font-family: var(--font-mono);
    font-size: var(--fs-label-xs);
    line-height: 1.6;
    color: var(--accent-text);
  }
  a[aria-current] .fig {
    color: inherit;
  }
  .meter {
    display: flex;
    gap: 3px;
    margin-top: 4px;
  }
  .meter i {
    box-sizing: border-box;
    width: 20px;
    height: 5px;
    border: 1px solid currentColor;
    opacity: 0.55;
  }
  .meter i.full {
    background: currentColor;
    opacity: 1;
  }
  .short {
    display: none;
  }

  @media (max-width: 980px) {
    /* Inside a day the Line lies down: a row of discs, under your thumb. */
    .inside .say,
    .inside .words,
    .inside .fig {
      display: none;
    }
    .inside ol {
      display: flex;
      gap: 2px;
      overflow-x: auto;
      scrollbar-width: none;
    }
    .inside .stop {
      flex: none;
      margin: 0;
    }
    .inside .stop::before {
      left: 50%;
      right: -50%;
      top: 23px;
      bottom: auto;
      border-left: 0;
      border-top: 2px solid var(--line-strong);
    }
    .inside .stop.dots::before {
      border-top-style: dotted;
    }
    .inside a {
      flex-direction: column;
      align-items: center;
      gap: 2px;
      min-width: 50px;
      box-sizing: border-box;
      padding: 6px 6px 5px;
    }
    .inside .short {
      display: block;
      font-family: var(--font-mono);
      font-size: var(--fs-label-xs);
    }
  }
</style>
