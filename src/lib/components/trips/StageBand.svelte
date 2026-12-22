<script lang="ts">
  /**
   * One stage of a day in the trip studio (v4): breakfast & morning, lunch,
   * afternoon, or dinner & evening. Each stage is one `.card` whose left rule
   * and dot are the stage's own mark (2026-12-12: the four kinds of notebook
   * paper went with the notes-paper dialect), and its name always says which
   * stage it is. All tokens; none of the reserved categorical hues. Stops show their times, the leg that brings you there (with its
   * guidance) and, for wishes, quick edits; "Ask about this stage" pre-fills
   * the conversation.
   *
   * v8: "Fill" asks for checked proposals for the stage (from the research
   * pack, in seconds), and each planned stop's Adjust has "Swap" — both come
   * back as a group of cards in the Decisions rail. While a proposal is
   * previewed, the stops it would move or take out are marked.
   */
  import { DAY_STAGE_LABEL, type DayStage, type TravelMode, type Wish } from '$lib/trips/model';
  import type { StageItem } from '$lib/trips/stages';
  import IdeaTray from './IdeaTray.svelte';

  let {
    stage,
    items,
    dayName,
    wishes,
    dates,
    highlight,
    live = {},
    date,
    busy = false,
    onAsk,
    onPatch,
    dateLabel,
    base,
    dayStopIds = [],
    onAdded = async () => {},
    marked = new Set<string>(),
    onSwap,
    onFill,
    asking = null,
  }: {
    stage: DayStage;
    items: StageItem[];
    dayName: string;
    wishes: Wish[];
    dates: string[];
    highlight: Set<string>;
    live?: Record<string, number | null>;
    date: string;
    busy?: boolean;
    onAsk: (text: string) => void;
    onPatch: (w: Wish, patch: Record<string, unknown>, done?: string) => void;
    dateLabel: (d: string) => string;
    /** The trip's API base, for the idea tray. */
    base: string;
    /** Every stop id of the day in order, so a gap can name the stops either side. */
    dayStopIds?: string[];
    /** After an idea is added: reload, and highlight what moved. */
    onAdded?: () => Promise<void>;
    /** v8: stops a previewed proposal would move or take out. */
    marked?: Set<string>;
    /** v8: ask for swaps for a planned stop (cards arrive in the rail). */
    onSwap?: (stop: { id: string; wishId: string | null; title: string }) => void;
    /** v8: ask for proposals to fill this stage. */
    onFill?: () => void;
    /** v8: the request key that is working (`swap:<stopId>`, `fill:<date>:<stage>`). */
    asking?: string | null;
  } = $props();

  /** Stops whose quick edits (day, lock, must/nice) are open. Closed by default, so the day reads as a plan. */
  let adjusting = $state<Set<string>>(new Set());
  function toggleAdjust(id: string) {
    const next = new Set(adjusting);
    if (next.has(id)) next.delete(id);
    else next.add(id);
    adjusting = next;
  }

  /** The open idea tray: the whole stage, or the gap between two stops. */
  let tray = $state<{ afterStopId: string | null; beforeStopId: string | null } | null>(null);
  const around = (id: string) => {
    const i = dayStopIds.indexOf(id);
    return { afterStopId: i > 0 ? dayStopIds[i - 1] : null, beforeStopId: i >= 0 && i + 1 < dayStopIds.length ? dayStopIds[i + 1] : null };
  };
  /** Free time at the stay mid-day, or a long wait before a stop, is a gap worth filling. */
  const isGap = (item: StageItem) =>
    (item.stop.kind === 'stay' && item.index > 0 && item.index < dayStopIds.length - 1 && item.stop.departMin - item.stop.arriveMin >= 45) ||
    (item.stop.kind !== 'stay' && item.stop.waitSec >= 45 * 60);

  const MODE: Record<TravelMode, string> = { walk: 'Walk', cycle: 'Cycle', drive: 'Drive', transit: 'Public transport', taxi: 'Taxi' };
  const hhmm = (m: number) => `${String(Math.floor(m / 60) % 24).padStart(2, '0')}:${String(Math.round(m) % 60).padStart(2, '0')}`;
  const visible = $derived(items);
  const span = $derived.by(() => {
    const real = items.filter((i) => i.stop.kind !== 'stay');
    if (!real.length) return null;
    return `${hhmm(real[0].stop.arriveMin)}–${hhmm(real[real.length - 1].stop.departMin)}`;
  });
  const wishOf = (id: string | null) => (id ? wishes.find((w) => w.id === id) : undefined);
  const waitText = (sec: number) => {
    const m = Math.round(sec / 60);
    return m > 45 ? `free time ${m} min` : `wait ${m} min`;
  };
  const ASK: Record<DayStage, string> = {
    morning: 'breakfast and the morning',
    lunch: 'lunch',
    afternoon: 'the afternoon',
    evening: 'dinner and the evening',
  };
</script>

<section class="card stage stage-{stage}" aria-label="{DAY_STAGE_LABEL[stage]}, {dayName}">
  <header class="stage-hd">
    <span class="dot" aria-hidden="true"></span>
    <h3>{DAY_STAGE_LABEL[stage]}</h3>
    {#if span}<span class="span mono">{span}</span>{/if}
    <span class="hd-acts">
      {#if onFill}<button class="btn sm" type="button" disabled={!!asking} onclick={onFill}>{asking === `fill:${date}:${stage}` ? 'Finding…' : 'Fill'}</button>{/if}
      {#if !tray}<button class="btn sm" type="button" onclick={() => (tray = { afterStopId: null, beforeStopId: null })}>{onFill ? 'Search further' : 'Find an idea'}</button>{/if}
      <button class="btn sm" type="button" disabled={busy} onclick={() => onAsk(`For ${dayName}, ${ASK[stage]}: `)}>Ask the planner</button>
    </span>
  </header>

  {#if !items.some((i) => i.stop.kind !== 'stay' || i.stop.id.endsWith(':rest'))}
    <p class="free">Free — nothing planned yet.</p>
  {/if}
  {#if tray}
    <IdeaTray {base} {date} {stage} {dayName} afterStopId={tray.afterStopId} beforeStopId={tray.beforeStopId} {onAdded} onClose={() => (tray = null)} />
  {/if}

  <ol class="stops">
    {#each visible as item (item.stop.id)}
      {@const s = item.stop}
      {@const leg = item.legIn}
      {#if leg && leg.durationSec >= 60}
        {@const liveMin = live[`${date}|${leg.fromStopId}|${leg.toStopId}`]}
        <li class="leg">
          <span class="leg-line" aria-hidden="true"></span>
          <span class="leg-body">
            <span class="mono">{MODE[leg.mode]} {Math.round(leg.durationSec / 60)} min{leg.estimated ? ' · est.' : ''}{liveMin !== undefined && liveMin !== null ? ` · live ${liveMin} min` : ''}</span>
            {#if leg.guidance}
              {@const g = leg.guidance}
              <details class="guide">
                <summary>{g.summary}</summary>
                {#if g.transit?.length}
                  <ul>
                    {#each g.transit as t, ti (ti)}
                      <li>{t.vehicle} {t.line}: {t.fromStop} → {t.toStop}{t.stops ? ` (${t.stops} stops)` : ''}{t.departuresMin.length ? ` · leaves ${t.departuresMin.map(hhmm).join(', ')}` : ''}</li>
                    {/each}
                  </ul>
                {/if}
                {#if g.steps.length}<ol class="steps">{#each g.steps as st, sti (sti)}<li>{st}</li>{/each}</ol>{/if}
                {#if g.booking}
                  <p>{g.booking.how}</p>
                  {#if g.booking.links.length}<p>{#each g.booking.links as l, li (l.url)}{li ? ' · ' : ''}<a href={l.url} target="_blank" rel="noopener noreferrer">{l.label}</a>{/each}</p>{/if}
                {/if}
                {#if g.tips.length}<ul>{#each g.tips as t, ti (ti)}<li>{t}</li>{/each}</ul>{/if}
              </details>
            {/if}
          </span>
        </li>
      {/if}
      <li class="stop kind-{s.kind}" class:changed={highlight.has(s.id)} class:marked={marked.has(s.id)}>
        <span class="time mono">{hhmm(s.arriveMin)}{#if s.departMin !== s.arriveMin}<span class="t-to">–{hhmm(s.departMin)}</span>{/if}</span>
        <span class="body">
          {#if s.kind === 'transport'}<span class="tag">{s.id.endsWith(':arrive') ? 'Arrive' : 'Leave'}</span>{:else if s.kind === 'meal'}<span class="tag">Meal</span>{/if}
          <strong class="title">{s.title}</strong>
          {#if marked.has(s.id)}<span class="tag t-action would">would change</span>{/if}
          {#if s.bookingId}<span class="tag">booked</span>{/if}
          {#if s.waitSec >= 60}<span class="sb-note"> · {waitText(s.waitSec)}</span>{/if}
          {#if isGap(item) && !tray}
            <button class="sb-link gap" type="button" onclick={() => (tray = s.kind === 'stay' ? around(s.id) : { afterStopId: around(s.id).afterStopId, beforeStopId: s.id })}>Ideas for this gap</button>
          {/if}
          {#each s.warnings as wn, wi (wi)}<span class="sb-warn">{wn}</span>{/each}
          {#if s.kind === 'wish' && s.wishId}
            {@const w = wishOf(s.wishId)}
            {#if w}
              {#if w.locked || w.priority === 'must'}<span class="marks">{#if w.priority === 'must'}<span class="tag">must</span>{/if}{#if w.locked}<span class="tag">locked</span>{/if}</span>{/if}
              <button class="adjust" type="button" aria-expanded={adjusting.has(s.id)} onclick={() => toggleAdjust(s.id)}>{adjusting.has(s.id) ? 'Done' : 'Adjust'}</button>
              {#if adjusting.has(s.id)}
                <span class="edits">
                  <label>Day
                    <select class="text-input select" aria-label="Move {s.title} to another day" value={w.fixedDate ?? ''} disabled={busy} onchange={(e) => onPatch(w, { fixedDate: e.currentTarget.value || null }, 'Moved.')}>
                      <option value="">any day</option>
                      {#each dates as d (d)}<option value={d}>{dateLabel(d)}</option>{/each}
                    </select>
                  </label>
                  <button type="button" class="btn sm" disabled={busy} aria-pressed={w.locked} onclick={() => onPatch(w, { locked: !w.locked }, w.locked ? 'Unlocked.' : 'Locked to this day and time.')}>{w.locked ? 'Unlock' : 'Lock day and time'}</button>
                  <button type="button" class="btn sm" disabled={busy} onclick={() => onPatch(w, { priority: w.priority === 'must' ? 'nice' : 'must' })}>{w.priority === 'must' ? 'Make it a nice-to-have' : 'Make it a must'}</button>
                  {#if onSwap && !w.locked && !s.bookingId}
                    <button type="button" class="btn sm swap" disabled={!!asking} onclick={() => onSwap({ id: s.id, wishId: s.wishId, title: s.title })}>{asking === `swap:${s.id}` ? 'Finding swaps…' : 'Swap'}</button>
                  {/if}
                </span>
              {/if}
              {#if w.guide}
                <details class="guide">
                  <summary>When you get there</summary>
                  <p>{w.guide.summary}</p>
                  {#if w.guide.tips.length}<ul>{#each w.guide.tips as t, ti (ti)}<li>{t}</li>{/each}</ul>{/if}
                  {#if w.guide.links.length}<p>{#each w.guide.links as l, li (l.url)}{li ? ' · ' : ''}<a href={l.url} target="_blank" rel="noopener noreferrer">{l.label}</a>{/each}</p>{/if}
                </details>
              {/if}
            {/if}
          {/if}
        </span>
      </li>
    {/each}
  </ol>
</section>

<style>
  /* One card per stage; the stage's mark is the card's left rule and dot
     (the same marks as the overview's day cards), and its name says which. */
  .stage {
    --tone: var(--accent-ink);
    padding: 14px 18px 12px;
  }
  .stage-lunch {
    --tone: var(--accent);
  }
  .stage-afternoon {
    --tone: var(--warn);
  }
  .stage-evening {
    --tone: var(--text-primary);
  }
  .stage-hd {
    display: flex;
    align-items: baseline;
    flex-wrap: wrap;
    gap: 4px 12px;
    margin-bottom: 8px;
  }
  .dot {
    align-self: center;
    width: 10px;
    height: 10px;
    border-radius: 50%;
    background: var(--tone);
  }
  .stage-hd h3 {
    margin: 0;
    font-family: var(--font-display);
    font-weight: var(--font-display-weight);
    font-size: var(--fs-body-lg);
    line-height: 32px;
    letter-spacing: var(--tracking-display);
    color: var(--text-primary);
  }
  .span {
    font-size: var(--fs-label-xs);
    color: var(--text-muted);
  }
  .hd-acts {
    display: inline-flex;
    flex-wrap: wrap;
    gap: 6px;
    margin-left: auto;
  }
  .free {
    margin: 0 0 4px;
    font-size: var(--fs-body-sm);
    color: var(--text-ghost);
  }
  .sb-link {
    background: none;
    border: 0;
    padding: 0;
    color: var(--accent-ink);
    text-decoration: underline;
    text-underline-offset: 3px;
    cursor: pointer;
    font: inherit;
  }
  .sb-link:hover {
    color: var(--accent-text);
  }
  .gap {
    display: inline-block;
    margin-left: 8px;
    font-family: var(--font-mono);
    font-size: var(--fs-label-xs);
  }
  .stops {
    list-style: none;
    margin: 0;
    padding: 0;
  }
  .stop {
    display: grid;
    grid-template-columns: 96px minmax(0, 1fr);
    gap: 10px;
    padding: 4px 4px;
    line-height: 24px;
  }
  .stop.changed {
    animation: changed 3.5s ease-out;
  }
  /* A previewed proposal would move or take out this stop. */
  .stop.marked {
    outline: 2px dashed var(--accent-ink);
    outline-offset: -1px;
  }
  .would {
    margin-left: 6px;
    border-style: dashed;
  }
  @keyframes changed {
    0%,
    40% {
      background: var(--accent-tint-14);
      outline: 2px solid var(--accent);
    }
    100% {
      background: transparent;
      outline: 2px solid transparent;
    }
  }
  @media (prefers-reduced-motion: reduce) {
    .stop.changed {
      animation: none;
      outline: 2px solid var(--accent);
    }
  }
  .time {
    font-size: var(--fs-label);
    color: var(--text-muted);
    font-variant-numeric: tabular-nums;
  }
  .title {
    font-weight: 600;
    color: var(--text-primary);
  }
  .kind-stay .title,
  .kind-meal .title {
    font-weight: 400;
  }
  .kind-stay .title {
    color: var(--text-secondary);
  }
  .kind-transport .title {
    color: var(--accent-ink);
  }
  .body .tag {
    margin-right: 6px;
  }
  .marks {
    margin-left: 8px;
  }
  .sb-note {
    color: var(--text-muted);
    font-size: var(--fs-label);
  }
  .sb-warn {
    display: block;
    color: var(--warn);
    font-size: var(--fs-label);
  }
  .adjust {
    margin-left: 8px;
    padding: 0;
    border: 0;
    background: none;
    font-family: var(--font-mono);
    font-size: var(--fs-label-xs);
    color: var(--text-muted);
    text-decoration: underline dotted;
    text-underline-offset: 3px;
    cursor: pointer;
  }
  .adjust:hover,
  .adjust:focus-visible,
  .adjust[aria-expanded='true'] {
    color: var(--accent-text);
  }
  .edits {
    display: flex;
    flex-wrap: wrap;
    align-items: center;
    gap: 6px 10px;
    margin: 6px 0 4px;
    padding: 8px 10px;
    border: 1px solid var(--line-hair);
    background: var(--surface-sunken);
  }
  .edits label {
    display: inline-flex;
    align-items: center;
    gap: 6px;
    font-family: var(--font-mono);
    font-size: var(--fs-label-xs);
    color: var(--text-muted);
  }
  .edits select {
    padding: 4px 8px;
    font-size: var(--fs-label-xs);
  }
  .edits .swap {
    border-color: var(--accent-ink);
    color: var(--accent-ink);
  }
  .leg {
    display: grid;
    grid-template-columns: 96px minmax(0, 1fr);
    gap: 10px;
    padding: 0 4px;
    font-size: var(--fs-label-xs);
    line-height: 20px;
    color: var(--text-muted);
  }
  .leg-line {
    justify-self: center;
    width: 0;
    border-left: 2px dotted var(--tone);
    min-height: 20px;
    opacity: 0.7;
  }
  .guide {
    margin: 2px 0 4px;
    font-size: var(--fs-label);
    line-height: 22px;
    color: var(--text-secondary);
  }
  .guide summary {
    cursor: pointer;
    color: var(--accent-ink);
  }
  .guide ul,
  .guide ol {
    margin: 4px 0;
    padding-left: 18px;
  }
  .guide p {
    margin: 4px 0;
  }
  .guide a {
    color: var(--accent-ink);
  }
  .mono {
    font-family: var(--font-mono);
  }
  @media (max-width: 640px) {
    .stage {
      padding: 12px 12px 10px;
    }
    .stop,
    .leg {
      grid-template-columns: 52px minmax(0, 1fr);
      gap: 8px;
    }
    .time {
      font-size: var(--fs-label-xs);
      line-height: 20px;
      padding-top: 2px;
    }
    .t-to {
      display: block;
      opacity: 0.75;
    }
    .hd-acts {
      margin-left: 0;
      width: 100%;
    }
  }
</style>
