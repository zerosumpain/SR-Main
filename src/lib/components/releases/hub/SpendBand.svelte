<script lang="ts">
  // C (owner) — WHAT IT COST. The Claude Code spend behind the record above:
  // how much, where it went, and what it bought.
  //
  // Owner-only by construction: the loader builds `spend` inside its owner
  // branch, so the public payload has no such member to render.
  //
  // Colour jobs, following the dataviz method:
  //  - shipped vs not-shipped is IDENTITY over two series → the site's validated
  //    pair, `--accent` (shipped) and `--accent-ink` (no released PR), with a
  //    legend, a 2px surface gap between stacked fills, and text in text tokens.
  //    Spend whose PRs were never recorded is neither, so it is a neutral grey
  //    third segment rather than a third hue — "unknown" carries no identity;
  //  - every other bar is MAGNITUDE in one dimension → one hue, direct labels;
  //  - the hour-of-week grid is SEQUENTIAL → one hue stepped light to dark.
  // Weekly and cumulative are different scales, so they are two views of one
  // panel, never two axes on one.
  import SectionHead from '$lib/components/shell/SectionHead.svelte';
  import FeatureLedger from './FeatureLedger.svelte';
  import { chartHref, weekDates, type ChartFilters } from '$lib/releases/chart-links';
  import { gbp, type SpendBand, type SpendWeek } from '$lib/releases/spend';

  interface Props {
    spend: SpendBand;
    filters: ChartFilters;
    kicker: string;
  }

  let { spend, filters, kicker }: Props = $props();
  let view = $state<'weekly' | 'cumulative'>('weekly');
  let hover = $state<SpendWeek | null>(null);

  const t = $derived(spend.totals);
  const weeks = $derived(spend.weeks.slice(-40));
  const peak = $derived(Math.max(1, ...weeks.map((w) => w.linked + w.unlinked + w.unrecorded)));
  const recorded = $derived(t.linkedUsd + t.unlinkedUsd);
  const anyUnrecorded = $derived(weeks.some((w) => w.unrecorded > 0));
  const cumPeak = $derived(Math.max(1, ...weeks.map((w) => w.cumulative)));
  const readout = $derived(hover ?? weeks[weeks.length - 1] ?? null);

  function share(n: number, of: number): string {
    return of > 0 ? `${Math.round((n / of) * 100)}%` : '—';
  }

  function weekLabel(week: string): string {
    const [year, w] = week.split('-');
    return `${w} '${year.slice(2)}`;
  }

  function weekHref(week: string): string {
    const range = weekDates(week);
    const active = filters.from === range.from && filters.to === range.to;
    return chartHref(filters, active ? { from: '', to: '' } : range).replace('#release-log', '#spend');
  }

  const tiles = $derived([
    {
      label: 'Estimated spend',
      value: gbp(t.costUsd),
      note: `${t.sessions.toLocaleString('en-GB')} sessions${t.partialSessions ? ` · ${t.partialSessions} partial` : ''}`,
    },
    {
      label: 'Became releases',
      value: gbp(t.linkedUsd),
      note: `${share(t.linkedUsd, recorded)} of PR-recorded spend · ${t.prs} PRs${t.unrecordedUsd ? ` · ${gbp(t.unrecordedUsd)} unrecorded` : ''}`,
    },
    { label: 'Per released PR', value: t.prs ? gbp(t.linkedUsd / t.prs) : '—', note: t.releases ? `${gbp(t.linkedUsd / t.releases)} per release` : 'no linked releases' },
    { label: 'Per 1k lines', value: t.churn ? gbp((t.linkedUsd / t.churn) * 1000) : '—', note: `${Math.round(t.churn / 1000).toLocaleString('en-GB')}k lines changed` },
    { label: 'Typical session', value: gbp(t.medianSessionUsd), note: `median · 90th pct ${gbp(t.p90SessionUsd)}` },
    {
      label: 'Subagents',
      value: t.subagentMeasuredSessions ? gbp(t.subagentUsd) : '—',
      note: t.subagentMeasuredSessions ? `in ${t.subagentMeasuredSessions} sessions that record them` : 'recorded from parser v5',
    },
    { label: 'Follow-up fixes', value: t.reworkShare === null ? '—' : `${Math.round(t.reworkShare * 100)}%`, note: 'of stage cost after a first result' },
    { label: 'Cache reads', value: t.cacheReadShare === null ? '—' : `${Math.round(t.cacheReadShare * 100)}%`, note: `of input · ~${gbp(t.cacheSavingsUsd)} avoided` },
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
    { name: 'By stage', rows: spend.byStage },
  ]);

  // ——— per repository: every row, no "Other" fold ————————————————————
  const repoMax = $derived(Math.max(1, ...spend.byRepository.map((r) => r.costUsd)));
  function shortDay(day: string | null): string {
    return day ? new Date(`${day}T00:00:00Z`).toLocaleDateString('en-GB', { day: 'numeric', month: 'short', timeZone: 'UTC' }) : '—';
  }

  // ——— hour-of-week: five sequential steps of one hue ——————————————————
  const DAYS = ['Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat', 'Sun'];
  const heatMax = $derived(Math.max(0, ...spend.heat.flat()));
  function step(v: number): number {
    if (v <= 0 || heatMax <= 0) return 0;
    return Math.min(5, Math.ceil((v / heatMax) * 5));
  }
</script>

<section class="d" id="spend">
  <div class="d-inner">
    <SectionHead
      {kicker}
      title={['What the work', 'cost']}
      strap="Estimated at API list prices from each Claude Code transcript, subagents included where recorded. Shipped spend is the share whose pull requests reached a release; the rest is review, operations, exploration and unshipped work."
    />

    <div class="tiles">
      {#each tiles as tile (tile.label)}
        <div class="tile">
          <span class="tile-label">{tile.label}</span>
          <span class="tile-value">{tile.value}</span>
          <span class="tile-note">{tile.note}</span>
        </div>
      {/each}
    </div>

    {#if spend.insights.length}
      <ul class="insights" aria-label="Insights">
        {#each spend.insights as line, i (i)}
          <li>{line}</li>
        {/each}
      </ul>
    {/if}

    <div class="grid">
      <figure class="panel wide">
        <figcaption class="panel-hd">
          <span class="panel-name">Spend by week · {weeks.length} week{weeks.length === 1 ? '' : 's'}</span>
          <span class="view" aria-label="Chart view">
            <button type="button" aria-pressed={view === 'weekly'} onclick={() => (view = 'weekly')}>Weekly</button>
            <button type="button" aria-pressed={view === 'cumulative'} onclick={() => (view = 'cumulative')}>Cumulative</button>
          </span>
        </figcaption>

        <div class="legend">
          {#if view === 'weekly'}
            <span class="key"><span class="swatch shipped"></span>Became releases</span>
            <span class="key"><span class="swatch other"></span>No released PR</span>
            {#if anyUnrecorded}
              <span class="key"><span class="swatch unrecorded"></span>PR not recorded</span>
            {/if}
          {:else}
            <span class="key"><span class="swatch shipped"></span>Running total</span>
          {/if}
          {#if readout}
            <span class="readout" aria-live="polite">
              {weekLabel(readout.week)} ·
              {#if view === 'weekly'}
                {gbp(readout.linked + readout.unlinked + readout.unrecorded)} · shipped {gbp(readout.linked)} · other {gbp(readout.unlinked)}{readout.unrecorded ? ` · not recorded ${gbp(readout.unrecorded)}` : ''}
              {:else}
                {gbp(readout.cumulative)} to date
              {/if}
            </span>
          {/if}
        </div>

        {#if weeks.length === 0}
          <p class="empty">No sessions in this window.</p>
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
                  aria-current={filters.from === weekDates(w.week).from && filters.to === weekDates(w.week).to ? 'true' : undefined}
                  aria-label="{w.week}: {gbp(w.linked + w.unlinked + w.unrecorded)}, of which {gbp(w.linked)} became releases{w.unrecorded ? ` and ${gbp(w.unrecorded)} has no PR record` : ''}. Filter to this week."
                  onpointerenter={() => (hover = w)}
                  onfocus={() => (hover = w)}
                  onblur={() => (hover = null)}
                >
                  {#if view === 'weekly'}
                    <span class="seg unrecorded" style="height: {(w.unrecorded / peak) * 100}%"></span>
                    <span class="seg other" style="height: {(w.unlinked / peak) * 100}%"></span>
                    <span class="seg shipped" style="height: {(w.linked / peak) * 100}%"></span>
                  {/if}
                </a>
              {/each}
            </div>
            <div class="axis">
              <span>{weekLabel(weeks[0].week)}</span>
              <span class="axis-note">Select a week to filter this page</span>
              <span>{weekLabel(weeks[weeks.length - 1].week)}</span>
            </div>
          </div>
        {/if}
      </figure>

      <figure class="panel">
        <figcaption class="panel-hd">
          <span class="panel-name">When it runs</span>
          <span class="panel-meta">session starts · UK time</span>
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
            <span class="panel-name">{b.name}</span>
            <span class="panel-meta">estimated $</span>
          </figcaption>
          {#if b.rows.length === 0}
            <p class="empty">Nothing recorded.</p>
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

    <figure class="panel repos" aria-labelledby="repo-spend-title">
      <figcaption class="panel-hd">
        <span class="panel-name" id="repo-spend-title">Spend by repository · {spend.byRepository.length}</span>
        <span class="panel-meta">estimated at API list prices{filters.from || filters.to ? ' · filtered window' : ''}</span>
      </figcaption>
      {#if spend.byRepository.length === 0}
        <p class="empty">No sessions in this window.</p>
      {:else}
        <div class="repo-scroll" role="region" aria-label="Spend by repository" tabindex="0">
          <table class="repo-table">
            <thead>
              <tr>
                <th scope="col">Repository</th>
                <th scope="col" class="num">Spend</th>
                <th scope="col" class="bar-col"><span class="a-sr">Share of the largest</span></th>
                <th scope="col" class="num">Share</th>
                <th scope="col" class="num">Sessions</th>
                <th scope="col" class="num">Per session</th>
                <th scope="col" class="num">Subagents</th>
                <th scope="col">Sessions from</th>
              </tr>
            </thead>
            <tbody>
              {#each spend.byRepository as r (r.key)}
                <tr>
                  <th scope="row">{r.label}{#if r.partialSessions}<small> · {r.partialSessions} partial</small>{/if}</th>
                  <td class="num strong">{gbp(r.costUsd)}</td>
                  <td class="bar-col"><span class="track"><span class="fill" style="width: {(r.costUsd / repoMax) * 100}%"></span></span></td>
                  <td class="num">{share(r.costUsd, t.costUsd)}</td>
                  <td class="num">{r.sessions.toLocaleString('en-GB')}</td>
                  <td class="num">{gbp(r.costUsd / Math.max(1, r.sessions))}</td>
                  <td class="num">{r.subagentUsd > 0 ? gbp(r.subagentUsd) : '—'}</td>
                  <td class="dates">{shortDay(r.first)} – {shortDay(r.last)}</td>
                </tr>
              {/each}
            </tbody>
            <tfoot>
              <tr>
                <th scope="row">All repositories</th>
                <td class="num strong">{gbp(t.costUsd)}</td>
                <td class="bar-col"></td>
                <td class="num">100%</td>
                <td class="num">{t.sessions.toLocaleString('en-GB')}</td>
                <td class="num">{gbp(t.costUsd / Math.max(1, t.sessions))}</td>
                <td class="num">{t.subagentUsd > 0 ? gbp(t.subagentUsd) : '—'}</td>
                <td></td>
              </tr>
            </tfoot>
          </table>
        </div>
      {/if}
    </figure>

    <FeatureLedger areas={spend.areas} groupTotals={spend.groups} sessions={spend.sessions} />
  </div>
</section>

<style>
  .d { background: var(--bg); color: var(--text-primary); padding: clamp(28px, 3vw, 46px) clamp(20px, 3vw, 44px); }
  .d-inner { max-width: 1400px; margin: 0 auto; border-top: 1px solid var(--line-strong); padding-top: clamp(20px, 2.5vw, 34px); }
  .d :global(.hd) { margin-bottom: 20px; }

  .tiles { display: grid; grid-template-columns: repeat(auto-fit, minmax(150px, 1fr)); border: 1px solid var(--line-strong); margin-bottom: 14px; }
  .tile { display: flex; flex-direction: column; gap: 4px; padding: 12px 14px; border-right: 1px solid var(--line-hair); border-bottom: 1px solid var(--line-hair); min-width: 0; }
  .tile-label, .tile-note, .panel-name, .panel-meta, .key, .readout, .axis, .peak, .row-lbl, .row-val, .heat-day, .heat-axis, .heat-legend {
    font-family: var(--font-mono); font-size: var(--fs-label-xs); font-variant-numeric: tabular-nums;
  }
  .tile-label { text-transform: uppercase; letter-spacing: 0.12em; color: var(--text-muted); }
  .tile-value { font-family: var(--font-display, var(--font-body)); font-weight: 800; font-size: clamp(1.4rem, 2.2vw, 1.9rem); line-height: 1.1; font-variant-numeric: tabular-nums; }
  .tile-note { color: var(--text-ghost); }

  .insights { list-style: none; margin: 0 0 16px; padding: 0; display: grid; grid-template-columns: repeat(auto-fit, minmax(320px, 1fr)); gap: 0 24px; }
  .insights li { font-size: var(--fs-body-sm); line-height: 1.5; color: var(--text-secondary); padding: 8px 0 8px 14px; border-top: 1px solid var(--line-hair); position: relative; }
  .insights li::before { content: ''; position: absolute; left: 0; top: 15px; width: 6px; height: 6px; background: var(--accent); }

  .grid { display: grid; grid-template-columns: repeat(3, minmax(0, 1fr)); gap: 12px; margin-bottom: 18px; }
  @media (max-width: 1100px) { .grid { grid-template-columns: repeat(2, minmax(0, 1fr)); } }
  @media (max-width: 700px) { .grid { grid-template-columns: minmax(0, 1fr); } }
  .panel { border: 1px solid var(--line-strong); padding: 15px 17px; margin: 0; min-width: 0; }
  .panel.wide { grid-column: span 2; }
  @media (max-width: 1100px) { .panel.wide { grid-column: 1 / -1; } }
  .panel-hd { display: flex; align-items: baseline; justify-content: space-between; gap: 14px; flex-wrap: wrap; margin-bottom: 8px; }
  .panel-name { text-transform: uppercase; letter-spacing: 0.15em; font-weight: 500; }
  .panel-meta { text-transform: uppercase; letter-spacing: 0.1em; color: var(--text-ghost); }

  .view { display: flex; border: 1px solid var(--line-strong); }
  .view button { border: 0; background: transparent; color: var(--text-muted); font: var(--fs-label-xs) var(--font-mono); padding: 5px 9px; cursor: pointer; }
  .view button + button { border-left: 1px solid var(--line-strong); }
  .view button[aria-pressed='true'] { background: var(--text-primary); color: var(--bg); }
  .view button:focus-visible { outline: 2px solid var(--accent); outline-offset: 2px; }

  .legend { display: flex; gap: 12px; flex-wrap: wrap; align-items: center; margin-bottom: 8px; }
  .key { display: inline-flex; align-items: center; gap: 7px; text-transform: uppercase; letter-spacing: 0.1em; color: var(--text-muted); }
  .swatch { width: 10px; height: 10px; }
  .swatch.shipped { background: var(--accent); }
  .swatch.other { background: var(--accent-ink); }
  .swatch.unrecorded, .seg.unrecorded { background: var(--text-ghost); }
  .readout { margin-left: auto; color: var(--text-secondary); }

  .plot { position: relative; padding-left: 46px; }
  .peak { position: absolute; left: 0; top: 0; color: var(--text-ghost); }
  .cum { position: absolute; left: 46px; right: 0; top: 0; height: 160px; width: calc(100% - 46px); }
  .cum-area { fill: var(--accent-tint-14); }
  .cum-line { fill: none; stroke: var(--accent); stroke-width: 2; }
  .cols { position: relative; display: flex; align-items: stretch; gap: 3px; height: 160px; border-bottom: 1px solid var(--line-strong); }
  .col { flex: 1; min-width: 0; display: flex; flex-direction: column; justify-content: flex-end; gap: 2px; text-decoration: none; }
  .col:hover { background: var(--accent-tint-14); }
  .cols.overlay .col:hover { background: color-mix(in srgb, var(--accent) 10%, transparent); }
  .col[aria-current='true'] { background: var(--accent-tint-25); }
  .col:focus-visible { outline: 2px solid var(--accent); outline-offset: 2px; }
  .seg { display: block; width: 100%; }
  .seg.shipped { background: var(--accent); }
  .seg.other { background: var(--accent-ink); }
  .seg[style*='height: 0%'] { display: none; }
  .axis { display: flex; justify-content: space-between; gap: 14px; flex-wrap: wrap; margin-top: 10px; text-transform: uppercase; letter-spacing: 0.1em; color: var(--text-ghost); }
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
  .track { height: 10px; background: var(--accent-tint-14); }
  .fill { display: block; height: 100%; background: var(--accent); }
  .row-val { text-align: right; color: var(--text-primary); }
  .empty { color: var(--text-muted); font-size: var(--fs-label); margin: 0; }

  .repos { margin-bottom: 18px; }
  .repo-scroll { overflow-x: auto; }
  .repo-scroll:focus-visible { outline: 2px solid var(--accent); outline-offset: 2px; }
  .repo-table { width: 100%; border-collapse: collapse; font-family: var(--font-mono); font-size: var(--fs-label-xs); font-variant-numeric: tabular-nums; }
  .repo-table th, .repo-table td { padding: 6px 10px 6px 0; border-bottom: 1px solid var(--line-hair); text-align: left; white-space: nowrap; vertical-align: middle; }
  .repo-table thead th { text-transform: uppercase; letter-spacing: 0.1em; color: var(--text-muted); font-weight: 500; border-bottom-color: var(--line-strong); }
  .repo-table tbody th { font-weight: 500; color: var(--text-primary); }
  .repo-table small { color: var(--text-ghost); font-size: inherit; }
  .repo-table tfoot th, .repo-table tfoot td { border-top: 1px solid var(--line-strong); border-bottom: 0; color: var(--text-primary); }
  .repo-table .num { text-align: right; }
  .repo-table .strong { font-weight: 600; }
  .repo-table .bar-col { width: 28%; min-width: 120px; }
  .repo-table .dates { color: var(--text-muted); }
  .a-sr { position: absolute; width: 1px; height: 1px; overflow: hidden; clip: rect(0 0 0 0); white-space: nowrap; }
</style>
