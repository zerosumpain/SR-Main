<script lang="ts">
  // The bar at the head of the log. A plain GET form, so every view it makes is
  // a shareable address and it works with JavaScript off; with it on, a choice
  // applies as it is made and the page keeps its place.
  //
  // It carries no `page`, which is deliberate: a new filter lands on the first
  // page of its result, not on page 7 of it.
  //
  // Impact and source are the owner's: an anonymous reader is served the
  // user-facing half already, so "impact" would offer one real choice and one
  // empty one.
  import { goto } from '$app/navigation';
  import { full } from '$lib/now/maths';
  import { chartHref, type ChartFilters } from '$lib/releases/chart-links';
  import { shortDate } from '$lib/releases/seam';
  import { KIND_LABEL, RELEASE_ITEM_KINDS, type ReleaseItemKind } from '$lib/releases/types';

  interface Props {
    filters: ChartFilters;
    today: string;
    /** The kinds worth offering: all six for the owner, the public corpus's own for everybody else. */
    kinds?: string[];
    /** Owner only. */
    vias?: { via: string; count: number }[];
    repos?: { repo: string; count: number }[];
    owner?: boolean;
    /** `357 entries matched` — what the current filter found. */
    result: string;
  }
  let { filters, today, kinds = [...RELEASE_ITEM_KINDS], vias = [], repos = [], owner = false, result }: Props = $props();

  let form: HTMLFormElement;
  let when: HTMLDetailsElement;

  const repoName = (slug: string) => slug.split('/').pop() ?? slug;
  const kindName = (k: string) => KIND_LABEL[k as ReleaseItemKind] ?? k;

  function daysBack(days: number): string {
    const date = new Date(`${today}T00:00:00Z`);
    date.setUTCDate(date.getUTCDate() - days + 1);
    return date.toISOString().slice(0, 10);
  }
  const PRESETS = $derived([
    { label: 'Last 7 days', from: daysBack(7) },
    { label: 'Last 30 days', from: daysBack(30) },
    { label: 'Last 90 days', from: daysBack(90) },
    { label: 'Last year', from: daysBack(365) },
  ]);
  const dates = $derived.by(() => {
    const { from, to } = filters;
    if (!from && !to) return 'Any time';
    const preset = PRESETS.find((p) => p.from === from && to === today);
    if (preset) return preset.label;
    if (from === to) return shortDate(from);
    if (!from) return `Up to ${shortDate(to)}`;
    return to ? `${shortDate(from)} to ${shortDate(to)}` : `Since ${shortDate(from)}`;
  });

  interface InUse {
    label: string;
    /** What takes it off again. */
    patch: Partial<ChartFilters>;
  }
  const on = $derived(
    ([
      filters.q && { label: `“${filters.q}”`, patch: { q: '' } },
      filters.repo && filters.repo !== 'all' && { label: repoName(filters.repo), patch: { repo: 'all' } },
      filters.kind !== 'all' && { label: kindName(filters.kind), patch: { kind: 'all' } },
      (filters.from || filters.to) && { label: dates, patch: { from: '', to: '' } },
      filters.impact && filters.impact !== 'all' && { label: filters.impact === 'internal' ? 'Internal' : 'User-facing', patch: { impact: 'all' } },
      filters.via && filters.via !== 'all' && { label: `Source: ${filters.via}`, patch: { via: 'all' } },
    ] as (InUse | false | '' | undefined)[]).filter((f): f is InUse => Boolean(f)),
  );

  function apply(e?: SubmitEvent) {
    e?.preventDefault();
    const d = new FormData(form);
    const next = Object.fromEntries([...d].map(([k, v]) => [k, String(v).trim()])) as Partial<ChartFilters>;
    when.open = false;
    void goto(chartHref(filters, next).replace('#release-log', ''), { noScroll: true, keepFocus: true });
  }
</script>

<svelte:window
  onclick={(e) => { if (when?.open && !when.contains(e.target as Node)) when.open = false; }}
  onkeydown={(e) => { if (e.key === 'Escape' && when?.open) { when.open = false; when.querySelector('summary')?.focus(); } }}
/>

<form class="bar" method="get" action="/releases" bind:this={form} onsubmit={apply}>
  <label class="cell find">
    <span>Find</span>
    <input type="search" name="q" value={filters.q} placeholder={owner ? 'a feature, a version, a sha' : 'a feature, a page, a version'} aria-label="Search the releases" enterkeyhint="search" />
  </label>
  {#if owner}
    <label class="cell pick">
      <span>From</span>
      <select name="repo" value={filters.repo} onchange={() => apply()}>
        <option value="all">All repositories</option>
        {#each repos as r (r.repo)}<option value={r.repo}>{repoName(r.repo)} ({r.count})</option>{/each}
      </select>
    </label>
  {/if}
  <label class="cell pick">
    <span>Kind</span>
    <select name="kind" value={filters.kind} onchange={() => apply()}>
      <option value="all">All kinds</option>
      {#each kinds as k (k)}<option value={k}>{kindName(k)}</option>{/each}
    </select>
  </label>
  {#if owner}
    <label class="cell pick">
      <span>Impact</span>
      <select name="impact" value={filters.impact} onchange={() => apply()}>
        <option value="all">Any impact</option>
        <option value="user-facing">User-facing</option>
        <option value="internal">Internal</option>
      </select>
    </label>
    <label class="cell pick">
      <span>Source</span>
      <select name="via" value={filters.via} onchange={() => apply()}>
        <option value="all">All sources</option>
        {#each vias as v (v.via)}<option value={v.via}>{v.via} ({v.count})</option>{/each}
      </select>
    </label>
  {/if}
  <details class="cell when" bind:this={when}>
    <summary><span>When</span>{dates}</summary>
    <div class="panel">
      <nav aria-label="Quick time ranges">
        <a href={chartHref(filters, { from: '', to: '' })} data-sveltekit-noscroll aria-current={!filters.from && !filters.to ? 'true' : undefined} onclick={() => (when.open = false)}>Any time</a>
        {#each PRESETS as p (p.label)}
          <a href={chartHref(filters, { from: p.from, to: today })} data-sveltekit-noscroll aria-current={filters.from === p.from && filters.to === today ? 'true' : undefined} onclick={() => (when.open = false)}>{p.label}</a>
        {/each}
      </nav>
      <div class="dates">
        <label>First day <input type="date" name="from" value={filters.from} max={today} /></label>
        <label>Last day <input type="date" name="to" value={filters.to} max={today} /></label>
        <button type="submit" class="btn">Use these dates</button>
      </div>
    </div>
  </details>
  <button type="submit" class="go">Find</button>
</form>

<div class="found">
  <p role="status">{result}</p>
  {#if on.length}
    <ul aria-label="Filters in use">
      {#each on as f (f.label)}
        <li><a class="chip picked" href={chartHref(filters, f.patch)} data-sveltekit-noscroll aria-label="Take off {f.label}">{f.label}<span aria-hidden="true">×</span></a></li>
      {/each}
      {#if on.length > 1}<li><a class="link" href="/releases" data-sveltekit-noscroll>Clear all</a></li>{/if}
    </ul>
  {/if}
</div>

<style>
  .bar { display: flex; align-items: stretch; min-height: 52px; background: var(--chrome-bg); color: var(--chrome-ink); border: 1px solid var(--on-ink-16); }
  .cell { position: relative; display: flex; align-items: center; gap: 10px; min-width: 0; padding-inline-start: 15px; border-inline-start: 1px solid var(--on-ink-16); font-size: var(--fs-label); }
  .cell:first-child { border-inline-start: 0; }
  .cell > span, summary > span { color: var(--on-ink-70); }
  .find { flex: 1 1 200px; }
  .cell :is(input, select) { align-self: stretch; min-width: 0; border: 0; border-radius: 0; background: transparent; color: var(--chrome-ink); font-family: var(--font-body); }
  /* 16px and up: under it mobile Safari zooms the page and strands the rest of the row. */
  .find input { width: 100%; padding: 0 10px 0 0; font-size: var(--fs-body); }
  .find input::placeholder { color: var(--on-ink-55); opacity: 1; }
  .pick select { field-sizing: content; max-width: 200px; padding: 0 32px 0 0; appearance: none; font-size: var(--fs-body-sm); font-weight: 700; cursor: pointer; text-overflow: ellipsis; }
  .pick option { background: var(--chrome-bg); color: var(--chrome-ink); }
  .pick::after, summary::after { content: ''; position: absolute; right: 14px; top: 50%; width: 6px; height: 6px; border-right: 2px solid var(--accent-on-dark); border-bottom: 2px solid var(--accent-on-dark); transform: translateY(-70%) rotate(45deg); pointer-events: none; }
  .bar :is(input, select, summary, button, a):focus-visible { outline: 3px solid var(--accent-on-dark); outline-offset: -3px; }
  .cell:hover { background: var(--on-ink-08); }

  .when { display: block; padding: 0; }
  summary { position: relative; display: flex; align-items: center; gap: 10px; height: 100%; min-height: 50px; padding: 0 34px 0 15px; font-size: var(--fs-body-sm); font-weight: 700; white-space: nowrap; list-style: none; cursor: pointer; }
  summary > span { font-size: var(--fs-label); font-weight: 400; }
  summary::-webkit-details-marker { display: none; }
  .panel { position: absolute; z-index: 20; inset: calc(100% + 1px) 0 auto auto; display: flex; background: var(--chrome-bg); border: 1px solid var(--on-ink-30); box-shadow: var(--elev-pop); }
  .panel nav { display: grid; align-content: start; }
  .panel nav a { padding: 11px 26px 11px 16px; color: var(--chrome-ink); text-decoration: none; white-space: nowrap; border-bottom: 1px solid var(--on-ink-16); }
  .panel nav a:hover { background: var(--on-ink-12); }
  .panel nav a[aria-current] { background: var(--chrome-ink); color: var(--chrome-bg); font-weight: 700; }
  .dates { display: grid; gap: 12px; align-content: start; padding: 16px; border-inline-start: 1px solid var(--on-ink-16); }
  .dates label { display: grid; gap: 5px; color: var(--on-ink-70); }
  .dates input { min-height: 40px; padding: 0 10px; border: 1px solid var(--on-ink-30); color-scheme: dark; font-size: var(--fs-body); }
  .dates .btn { color: var(--chrome-ink); border-color: var(--on-ink-45); }
  .go { padding: 0 22px; border: 0; border-radius: 0; background: var(--chrome-ink); color: var(--chrome-bg); font-family: var(--font-body); font-size: var(--fs-body-sm); font-weight: 700; cursor: pointer; }
  .go:hover { background: var(--accent-on-dark); }

  .found { display: flex; flex-wrap: wrap; align-items: center; gap: 8px 18px; min-height: 40px; margin-top: 12px; }
  .found p { margin: 0; font-size: var(--fs-body-sm); color: var(--text-secondary); font-variant-numeric: tabular-nums; }
  .found ul { display: flex; flex-wrap: wrap; align-items: center; gap: 8px; margin: 0; padding: 0; list-style: none; }
  .found .chip { display: inline-flex; gap: 8px; text-transform: none; }

  @media (max-width: 1180px) {
    .bar { flex-wrap: wrap; }
    .cell { min-height: 48px; }
    .find { flex: 1 0 calc(100% - 90px); }
    .find + .cell { border-inline-start: 0; }
    .go { order: 1; width: 88px; min-height: 48px; }
    .cell:not(.find) { order: 2; flex: 1 1 auto; border-top: 1px solid var(--on-ink-16); }
    .pick select { flex: 1; max-width: none; }
  }
  @media (max-width: 680px) {
    .cell:not(.find) { flex: 1 1 46%; }
    .pick > span, summary > span { display: none; }
    .panel { inset-inline: auto 0; flex-direction: column; width: min(86vw, 340px); }
    .dates { border-inline-start: 0; }
  }
</style>
