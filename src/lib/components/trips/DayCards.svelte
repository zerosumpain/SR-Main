<script lang="ts">
  /**
   * The Overview's days as cards (the system's `.card`): the day's number
   * and weekday, then its four stages in brief, each marked with that
   * stage's pencil (morning petrol, lunch orange, afternoon ochre, evening
   * ink — the same pencils as the stage bands, and always with the stage's
   * name beside them). A card opens that day's tab. v8: while a proposal is
   * previewed, the days it would change are marked.
   */
  import { DAY_STAGES, DAY_STAGE_LABEL, type PlannedDay } from '$lib/trips/model';
  import { dayBrief } from '$lib/trips/stages';
  import { stampDate, weekday } from './notes/notes';

  let {
    days,
    loadOf,
    onOpen,
    marked = new Set<string>(),
  }: { days: PlannedDay[]; loadOf: (date: string) => string; onOpen: (date: string) => void; marked?: Set<string> } = $props();

</script>

<ol class="day-cards sr-grid" data-kind="tiles">
  {#each days as d, di (d.date)}
    {@const brief = dayBrief(d)}
    <li>
      <button class="day-card card plain" class:marked={marked.has(d.date)} type="button" onclick={() => onOpen(d.date)} aria-label="Open day {di + 1}, {weekday(d.date)} {stampDate(d.date)}{marked.has(d.date) ? ' — the previewed proposal changes this day' : ''}">
        <span class="dc-hd">
          <span class="dc-num">{di + 1}</span>
          <span class="dc-day">{weekday(d.date)}</span>
          <span class="dc-date">{stampDate(d.date)}</span>
          {#if marked.has(d.date)}<span class="dc-load would">would change</span>{:else if loadOf(d.date) !== 'normal'}<span class="dc-load">{loadOf(d.date)} day</span>{/if}
        </span>
        {#each DAY_STAGES as st (st)}
          <span class="dc-stage sr-grid" data-kind="split" data-ratio="rail" data-stage={st}>
            <span class="dcs-label"><span class="dcs-dot" aria-hidden="true"></span>{DAY_STAGE_LABEL[st]}</span>
            <span class="dcs-what" class:free={!brief[st].length}>{brief[st].join(' · ') || 'free'}</span>
          </span>
        {/each}
        <span class="dc-open" aria-hidden="true">Open the day →</span>
      </button>
    </li>
  {/each}
</ol>

<style>
  .day-cards {
    list-style: none;
    margin: 0;
    padding: 0;
    display: grid;
    --layout-tile-min: var(--layout-card-min);
    gap: var(--tile-gap);
  }
  .day-card {
    display: grid;
    align-content: start;
    width: 100%;
    height: 100%;
    box-sizing: border-box;
    text-align: left;
    font: inherit;
    color: var(--text-primary);
    cursor: pointer;
    transition: border-color var(--t-border) var(--ease-out);
  }
  .day-card:hover,
  .day-card:focus-visible {
    border-color: var(--accent);
  }
  .day-card:focus-visible {
    outline: 2px solid var(--accent);
    outline-offset: 2px;
  }
  .dc-hd {
    display: flex;
    align-items: baseline;
    gap: 8px;
    padding-bottom: 8px;
    margin-bottom: 8px;
    border-bottom: 1px solid var(--line-hair);
  }
  .dc-num {
    font-family: var(--font-display);
    font-weight: var(--font-display-weight);
    font-size: var(--fs-display-xs);
    line-height: 1;
    color: var(--text-primary);
    font-variant-numeric: tabular-nums;
  }
  .dc-day {
    font-family: var(--font-display);
    font-weight: var(--font-display-weight);
    font-size: var(--fs-body-lg);
    letter-spacing: var(--tracking-display);
  }
  .dc-date {
    font-family: var(--font-mono);
    font-size: var(--fs-label-xs);
    letter-spacing: var(--tracking-note);
    color: var(--text-muted);
  }
  .dc-load {
    margin-left: auto;
    font-family: var(--font-mono);
    font-size: var(--fs-label-xs);
    letter-spacing: var(--tracking-label);
    text-transform: uppercase;
    color: var(--accent-ink);
  }
  .day-card.marked {
    outline: 2px dashed var(--accent-ink);
    outline-offset: 2px;
  }
  .would {
    color: var(--accent-text);
  }
  /* Each stage keeps its own mark, always beside its name. */
  .dc-stage {
    --pencil: var(--accent-ink);
    display: grid;
    --split-aside: 9.6rem;
    gap: 8px;
    font-size: var(--fs-label);
    line-height: 24px;
  }
  .dc-stage[data-stage='lunch'] {
    --pencil: var(--accent);
  }
  .dc-stage[data-stage='afternoon'] {
    --pencil: var(--warn);
  }
  .dc-stage[data-stage='evening'] {
    --pencil: var(--text-primary);
  }
  .dcs-label {
    display: inline-flex;
    align-items: center;
    gap: 6px;
    font-family: var(--font-mono);
    font-size: var(--fs-label-xs);
    letter-spacing: 0.04em;
    text-transform: uppercase;
    color: var(--text-secondary);
    white-space: nowrap;
  }
  .dcs-dot {
    flex: none;
    width: 8px;
    height: 8px;
    border-radius: 50%;
    background: var(--pencil);
  }
  .dcs-what {
    overflow: hidden;
    text-overflow: ellipsis;
    white-space: nowrap;
    color: var(--text-secondary);
  }
  .dcs-what.free {
    color: var(--text-ghost);
  }
  .dc-open {
    margin-top: 10px;
    font-family: var(--font-mono);
    font-size: var(--fs-label-xs);
    letter-spacing: var(--tracking-control);
    text-transform: uppercase;
    line-height: 24px;
    color: var(--text-muted);
  }
  .day-card:hover .dc-open {
    color: var(--accent-text);
  }
  @media (prefers-reduced-motion: reduce) {
    .day-card {
      transition: none;
    }
  }
  @media (max-width: 640px) {
    .dc-stage {
      grid-template-columns: minmax(0, 1fr);
      gap: 0;
      line-height: 22px;
      padding-bottom: 2px;
    }
  }
</style>
