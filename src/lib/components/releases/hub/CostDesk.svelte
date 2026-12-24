<script lang="ts">
  // WHAT IT COST: the Claude Code spend behind the releases. How much, where it
  // went, and what it bought.
  //
  // Colour jobs, following the dataviz method:
  //  - shipped vs not-shipped is IDENTITY over two series, so it takes the site's
  //    validated pair, `--accent` (shipped) and `--accent-ink` (no released PR),
  //    with a legend and a 2px gap between stacked fills. Spend whose PRs were
  //    never recorded is neither, so it is a neutral third segment: "unknown"
  //    carries no identity;
  //  - every other bar is MAGNITUDE in one dimension: one hue, direct labels;
  //  - the hour-of-week grid is SEQUENTIAL: one hue stepped light to dark.
  // Weekly and cumulative are different scales, so they are two views of one
  // chart, never two axes on one.
  import CoverBand from '$lib/components/sr/CoverBand.svelte';
  import PageFrame from '$lib/components/sr/PageFrame.svelte';
  import SectionHead from '$lib/components/sr/SectionHead.svelte';
  import StatDeck, { type StatTile } from '$lib/components/sr/StatDeck.svelte';
  import { weekDates } from '$lib/releases/chart-links';
  import { shortDate } from '$lib/releases/seam';
  import { gbp, type SpendBand, type SpendWeek } from '$lib/releases/spend';
  import FeatureLedger from './FeatureLedger.svelte';
  import Rooms from './Rooms.svelte';

  interface Props {
    spend: SpendBand;
    from: string;
    to: string;
    today: string;
  }
  let { spend, from, to, today }: Props = $props();
  let view = $state<'weekly' | 'cumulative'>('weekly');
  let hover = $state<SpendWeek | null>(null);

  const t = $derived(spend.totals);
  const weeks = $derived(spend.weeks.slice(-40));
  const peak = $derived(Math.max(1, ...weeks.map((w) => w.linked + w.unlinked + w.unrecorded)));
  const recorded = $derived(t.linkedUsd + t.unlinkedUsd);
  const anyUnrecorded = $derived(weeks.some((w) => w.unrecorded > 0));
  const cumPeak = $derived(Math.max(1, ...weeks.map((w) => w.cumulative)));
  const readout = $derived(hover ?? weeks[weeks.length - 1] ?? null);

  const costHref = (f: string, l: string) => (f || l ? `/releases/cost?${new URLSearchParams({ ...(f && { from: f }), ...(l && { to: l }) })}` : '/releases/cost');
  function daysBack(days: number): string {
    const date = new Date(`${today}T00:00:00Z`);
    date.setUTCDate(date.getUTCDate() - days + 1);
    return date.toISOString().slice(0, 10);
  }
  const RANGES = $derived([
    { label: 'All of it', from: '', to: '' },
    ...[[30, 'Last 30 days'], [90, 'Last 90 days'], [365, 'Last year']].map(([n, label]) => ({ label: String(label), from: daysBack(Number(n)), to: today })),
  ]);
  const inRange = $derived(from || to ? `${from ? shortDate(from) : 'the start'} to ${to ? shortDate(to) : 'today'}` : 'since June 2026');

  function share(n: number, of: number): string {
    return of > 0 ? `${Math.round((n / of) * 100)}%` : '—';
  }

  const weekLabel = (week: string) => shortDate(weekDates(week).from);

  function weekHref(week: string): string {
    const range = weekDates(week);
    return from === range.from && to === range.to ? costHref('', '') : costHref(range.from, range.to);
  }

  const cover = $derived<StatTile[]>([
    { label: 'Spent', value: gbp(t.costUsd), sub: `${t.sessions.toLocaleString('en-GB')} sessions${t.partialSessions ? `, ${t.partialSessions} partly priced` : ''}` },
    { label: 'Reached a release', value: gbp(t.linkedUsd), sub: `${share(t.linkedUsd, recorded)} of what kept a record, ${t.prs} pull requests` },
    { label: 'For each pull request', value: t.prs ? gbp(t.linkedUsd / t.prs) : '—', sub: t.releases ? `${gbp(t.linkedUsd / t.releases)} for each release` : 'none reached a release' },
    { label: 'A typical session', value: gbp(t.medianSessionUsd), sub: `one in ten is over ${gbp(t.p90SessionUsd)}` },
  ]);
  const more = $derived<StatTile[]>([
    { label: 'Per 1,000 lines', value: t.churn ? gbp((t.linkedUsd / t.churn) * 1000) : '—', sub: `${Math.round(t.churn / 1000).toLocaleString('en-GB')}k lines changed` },
    { label: 'Subagents', value: t.subagentMeasuredSessions ? gbp(t.subagentUsd) : '—', sub: t.subagentMeasuredSessions ? `in the ${t.subagentMeasuredSessions} sessions that record them` : 'not recorded in these sessions' },
    { label: 'Follow-up fixes', value: t.reworkShare === null ? '—' : `${Math.round(t.reworkShare * 100)}%`, sub: 'of the cost, after a first result' },
    { label: 'Read from cache', value: t.cacheReadShare === null ? '—' : `${Math.round(t.cacheReadShare * 100)}%`, sub: `of the input, saving about ${gbp(t.cacheSavingsUsd)}` },
  ]);

  // ——— breakdowns: top entries, the rest folded into "Other" ———————————
  function top(slices: { key: string; costUsd: number }[], n: number) {
    if (slices.length <= n) return slices;
    const rest = slices.slice(n - 1).reduce((sum, s) => sum + s.costUsd, 0);
    return [...slices.slice(0, n - 1), { key: `Other (${slices.length - n + 1})`, costUsd: rest }];
  }
  const breakdowns = $derived([
    { name: 'By repository', rows: top(spend.byRepository.map((r) => ({ key: r.label, costUsd: r.costUsd })), 8) },
    { name: 'By model', rows: top(spend.byModel, 6) },
    { name: 'By kind of step', rows: spend.byStage },
  ]);

  // ——— hour-of-week: five sequential steps of one hue ——————————————————
  const DAYS = ['Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat', 'Sun'];
  const heatMax = $derived(Math.max(0, ...spend.heat.flat()));
  function step(v: number): number {
    if (v <= 0 || heatMax <= 0) return 0;
    return Math.min(5, Math.ceil((v / heatMax) * 5));
  }
</script>

<PageFrame type="report" path="/releases/cost" footer={['strangeramblings.com/releases/cost', 'Estimated at API list prices', 'Owner only']}>
  {#snippet head()}
    <CoverBand kicker="Shipped, {inRange}" title={['What it cost']} strap="Every Claude Code session priced at API list rates, subagents included where they were recorded. It is what the work would have cost, not what was paid." deck={cover} />
  {/snippet}
  {#snippet nav()}<Rooms here="cost" />{/snippet}

  <section class="band" id="spend">
    <div class="inner">
      <nav class="ranges" aria-label="Dates">
        {#each RANGES as r (r.label)}<a class="chip" class:picked={r.from === from && r.to === to} href={costHref(r.from, r.to)} data-sveltekit-noscroll aria-current={r.from === from && r.to === to ? 'true' : undefined}>{r.label}</a>{/each}
        {#if (from || to) && !RANGES.some((r) => r.from === from && r.to === to)}<a class="chip picked" href="/releases/cost" data-sveltekit-noscroll aria-label="Take off {inRange}">{inRange}<span aria-hidden="true">×</span></a>{/if}
      </nav>

      <SectionHead kicker="A / Where it went" title={['The money,', 'by week and hour']} strap="Shipped is the share whose pull requests reached a release. The rest is review, running the servers, exploring, and work that never went out." />

    <div class="sp-grid sr-grid" data-kind="cols">
      <figure class="panel wide">
        <figcaption class="panel-hd">
          <h3>Week by week</h3>
          <span class="view" aria-label="Chart view">
            <button type="button" aria-pressed={view === 'weekly'} onclick={() => (view = 'weekly')}>Weekly</button>
            <button type="button" aria-pressed={view === 'cumulative'} onclick={() => (view = 'cumulative')}>Cumulative</button>
          </span>
        </figcaption>

        <div class="legend">
          {#if view === 'weekly'}
            <span class="key"><span class="swatch shipped"></span>Reached a release</span>
            <span class="key"><span class="swatch other"></span>Did not</span>
            {#if anyUnrecorded}
              <span class="key"><span class="swatch unrecorded"></span>Not recorded</span>
            {/if}
          {:else}
            <span class="key"><span class="swatch shipped"></span>Running total</span>
          {/if}
          {#if readout}
            <span class="readout" aria-live="polite">
              Week of {weekLabel(readout.week)}:{' '}
              {#if view === 'weekly'}
                {gbp(readout.linked + readout.unlinked + readout.unrecorded)}, {gbp(readout.linked)} of it shipped
              {:else}
                {gbp(readout.cumulative)} to date
              {/if}
            </span>
          {/if}
        </div>

        {#if weeks.length === 0}
          <p class="sp-empty">No sessions in this window.</p>
        {:else}
          <div class="plot">
            <span class="peak">{gbp(view === 'weekly' ? peak : cumPeak)}</span>
            {#if view === 'cumulative'}
              <svg class="cum" viewBox="0 0 {weeks.length} 100" preserveAspectRatio="none" aria-hidden="true">
                <path
                  class="cum-area"
                  d="M0 100 {weeks.map((w, i) => `L${i} ${100 - (w.cumulative / cumPeak) * 100} L${i + 1} ${100 - (w.cumulative / cumPeak) * 100}`).join(' ')} L{weeks.length} 100 Z"
                />
                <path
                  class="cum-line"
                  vector-effect="non-scaling-stroke"
                  d="M0 100 {weeks.map((w, i) => `L${i} ${100 - (w.cumulative / cumPeak) * 100} L${i + 1} ${100 - (w.cumulative / cumPeak) * 100}`).join(' ')}"
                />
              </svg>
            {/if}
            <div class="cols" class:overlay={view === 'cumulative'} role="group" aria-label="Weeks" onpointerleave={() => (hover = null)}>
              {#each weeks as w (w.week)}
                <a
                  class="col"
                  href={weekHref(w.week)}
                  aria-current={from === weekDates(w.week).from && to === weekDates(w.week).to ? 'true' : undefined}
                  data-sveltekit-noscroll
                  aria-label="Week of {weekLabel(w.week)}: {gbp(w.linked + w.unlinked + w.unrecorded)}, of which {gbp(w.linked)} reached a release{w.unrecorded ? ` and ${gbp(w.unrecorded)} has no PR record` : ''}. Show only this week."
                  onpointerenter={() => (hover = w)}
                  onfocus={() => (hover = w)}
                  onblur={() => (hover = null)}
                >
                  {#if view === 'weekly'}
                    <span class="sp-seg unrecorded" style="height: {(w.unrecorded / peak) * 100}%"></span>
                    <span class="sp-seg other" style="height: {(w.unlinked / peak) * 100}%"></span>
                    <span class="sp-seg shipped" style="height: {(w.linked / peak) * 100}%"></span>
                  {/if}
                </a>
              {/each}
            </div>
            <div class="axis">
              <span>{weekLabel(weeks[0].week)}</span>
              <span class="axis-note">Pick a week to see only that</span>
              <span>{weekLabel(weeks[weeks.length - 1].week)}</span>
            </div>
          </div>
        {/if}
      </figure>

      <figure class="panel">
        <figcaption class="panel-hd">
          <h3>When it runs</h3>
          <span class="panel-meta">when sessions start, UK time</span>
        </figcaption>
        <div class="heat" role="table" aria-label="Spend by day of week and hour">
          {#each spend.heat as row, d (d)}
            <div class="heat-row" role="row">
              <span class="heat-day" role="rowheader">{DAYS[d]}</span>
              {#each row as v, h (h)}
                <span
                  class="cell"
                  role="cell"
                  data-step={step(v)}
                  title="{DAYS[d]} {String(h).padStart(2, '0')}:00 · {gbp(v)}"
                  aria-label="{DAYS[d]} {h}:00, {gbp(v)}"
                ></span>
              {/each}
            </div>
          {/each}
          <div class="heat-axis" aria-hidden="true">
            <span></span><span>00</span><span>06</span><span>12</span><span>18</span><span>23</span>
          </div>
        </div>
        <div class="heat-legend" aria-hidden="true">
          <span>Less</span>
          {#each [1, 2, 3, 4, 5] as s (s)}<span class="cell" data-step={s}></span>{/each}
          <span>More · peak {gbp(heatMax)}</span>
        </div>
      </figure>

      {#each breakdowns as b (b.name)}
        {@const max = Math.max(1, ...b.rows.map((r) => r.costUsd))}
        <figure class="panel">
          <figcaption class="panel-hd">
            <h3>{b.name}</h3>
          </figcaption>
          {#if b.rows.length === 0}
            <p class="sp-empty">Nothing recorded.</p>
          {:else}
            <div class="rows">
              {#each b.rows as r (r.key)}
                <div class="row">
                  <span class="row-lbl" title={r.key}>{r.key}</span>
                  <span class="track"><span class="fill" style="width: {(r.costUsd / max) * 100}%"></span></span>
                  <span class="row-val">{gbp(r.costUsd)}</span>
                </div>
              {/each}
            </div>
          {/if}
        </figure>
      {/each}
    </div>

      {#if spend.insights.length}
        <ul class="insights sr-grid" data-kind="tiles" data-fit aria-label="What stands out">
          {#each spend.insights as line, i (i)}<li>{line}</li>{/each}
        </ul>
      {/if}
      <StatDeck tiles={more} />
    </div>
  </section>

  <section class="band tint" id="features">
    <div class="inner">
      <SectionHead kicker="B / What it bought" title={['The price', 'of a feature']} strap="Tick areas, or name what you are after, and it adds up every session that worked on it. A session's cost is shared between areas by what its released pull requests changed." />
      <FeatureLedger areas={spend.areas} groupTotals={spend.groups} sessions={spend.sessions} />
    </div>
  </section>
</PageFrame>

<style>
  .ranges { display: flex; flex-wrap: wrap; gap: 8px; margin-bottom: clamp(28px, 3.4vw, 48px); }
  .ranges .chip { display: inline-flex; gap: 8px; }
  .panel-meta, .key, .readout, .axis, .peak, .row-lbl, .row-val, .heat-day, .heat-axis, .heat-legend { font-size: var(--fs-label); font-variant-numeric: tabular-nums; }

  .insights { list-style: none; margin: 0 0 clamp(28px, 3vw, 44px); padding: 0; display: grid; --layout-tile-min: var(--layout-card-min); gap: 0 24px; }
  .insights li { font-size: var(--fs-body-sm); line-height: 1.5; color: var(--text-secondary); padding: 8px 0 8px 14px; border-top: 1px solid var(--line-hair); position: relative; }
  .insights li::before { content: ''; position: absolute; left: 0; top: 15px; width: 6px; height: 6px; background: var(--accent); }

  .sp-grid { display: grid; --cols: 3; gap: clamp(28px, 3vw, 44px) clamp(20px, 2.4vw, 36px); margin-bottom: clamp(32px, 3.6vw, 52px); }
  @media (max-width: 1100px) { .sp-grid { --cols: 2; } }
  @media (max-width: 700px) { .sp-grid { grid-template-columns: minmax(0, 1fr); --cols: 1; } }
  /* A figure's frame on a Report: hairline-topped, not a boxed card (D6). */
  .panel { border-top: 4px solid var(--text-primary); padding: 14px 0 0; margin: 0; min-width: 0; }
  .panel.wide { grid-column: span 2; }
  @media (max-width: 1100px) { .panel.wide { grid-column: 1 / -1; } }
  .panel-hd { display: flex; align-items: baseline; justify-content: space-between; gap: 14px; flex-wrap: wrap; margin-bottom: 8px; }
  h3 { margin: 0; font-family: var(--font-display); font-weight: var(--font-display-weight); font-size: var(--fs-display-xs); line-height: 1.1; letter-spacing: var(--tracking-heading); }
  .panel-meta { color: var(--text-muted); }

  .view { display: flex; border: 2px solid var(--text-primary); }
  .view button { border: 0; background: transparent; color: var(--text-muted); font: 700 var(--fs-label) var(--font-body); padding: 6px 12px; cursor: pointer; }
  .view button[aria-pressed='true'] { background: var(--text-primary); color: var(--bg); }
  .view button:focus-visible { outline: 2px solid var(--accent); outline-offset: 2px; }

  .legend { display: flex; gap: 12px; flex-wrap: wrap; align-items: center; margin-bottom: 8px; }
  .key { display: inline-flex; align-items: center; gap: 7px; color: var(--text-muted); }
  .swatch { width: 10px; height: 10px; }
  .swatch.shipped { background: var(--accent); }
  .swatch.other { background: var(--accent-ink); }
  .swatch.unrecorded, .sp-seg.unrecorded { background: var(--text-ghost); }
  .readout { margin-left: auto; color: var(--text-secondary); }

  .plot { position: relative; padding-left: 46px; }
  .peak { position: absolute; left: 0; top: 0; color: var(--text-ghost); }
  .cum { position: absolute; left: 46px; right: 0; top: 0; height: 240px; width: calc(100% - 46px); }
  .cum-area { fill: var(--accent-tint-14); }
  .cum-line { fill: none; stroke: var(--accent); stroke-width: 2; }
  .cols { position: relative; display: flex; align-items: stretch; gap: 3px; height: 240px; border-bottom: 1px solid var(--line-strong); }
  .col { flex: 1; min-width: 0; display: flex; flex-direction: column; justify-content: flex-end; gap: 2px; text-decoration: none; }
  .col:hover { background: var(--accent-tint-14); }
  .cols.overlay .col:hover { background: color-mix(in srgb, var(--accent) 10%, transparent); }
  .col[aria-current='true'] { background: var(--accent-tint-25); }
  .col:focus-visible { outline: 2px solid var(--accent); outline-offset: 2px; }
  .sp-seg { display: block; width: 100%; }
  .sp-seg.shipped { background: var(--accent); }
  .sp-seg.other { background: var(--accent-ink); }
  .sp-seg[style*='height: 0%'] { display: none; }
  .axis { display: flex; justify-content: space-between; gap: 14px; flex-wrap: wrap; margin-top: 10px; color: var(--text-ghost); }
  .axis-note { color: var(--text-muted); }

  .heat { display: flex; flex-direction: column; gap: 2px; }
  .heat-row, .heat-axis { display: grid; grid-template-columns: 2.4rem repeat(24, minmax(0, 1fr)); gap: 2px; align-items: center; }
  .heat-axis { grid-template-columns: 2.4rem repeat(5, 1fr); color: var(--text-ghost); margin-top: 4px; }
  .heat-day { color: var(--text-muted); }
  .cell { display: block; aspect-ratio: 1; min-height: 8px; background: var(--line-hair); }
  .cell[data-step='1'] { background: color-mix(in srgb, var(--accent) 22%, var(--bg)); }
  .cell[data-step='2'] { background: color-mix(in srgb, var(--accent) 42%, var(--bg)); }
  .cell[data-step='3'] { background: color-mix(in srgb, var(--accent) 62%, var(--bg)); }
  .cell[data-step='4'] { background: color-mix(in srgb, var(--accent) 82%, var(--bg)); }
  .cell[data-step='5'] { background: var(--accent); }
  .heat-legend { display: flex; align-items: center; gap: 4px; margin-top: 10px; color: var(--text-ghost); }
  .heat-legend .cell { width: 12px; min-height: 12px; }

  .rows { display: flex; flex-direction: column; gap: 7px; }
  .row { display: grid; grid-template-columns: minmax(0, 9.5rem) 1fr 3.6rem; gap: 10px; align-items: center; }
  .row-lbl { color: var(--text-secondary); overflow: hidden; text-overflow: ellipsis; white-space: nowrap; }
  .track { height: 14px; background: var(--accent-tint-14); }
  .fill { display: block; height: 100%; background: var(--accent); }
  .row-val { text-align: right; color: var(--text-primary); }
  .sp-empty { color: var(--text-muted); font-size: var(--fs-label); margin: 0; }

</style>
