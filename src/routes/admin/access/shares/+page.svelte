<svelte:head><title>Share links — Admin</title></svelte:head>
<script lang="ts">
  import type { PageData } from './$types';
  import PageWrap from '$lib/components/admin/PageWrap.svelte';
  import PageHeader from '$lib/components/admin/PageHeader.svelte';
  import { KIND_LABEL, type LedgerKind, type LedgerLink } from '$lib/shares/ledger';

  let { data }: { data: PageData } = $props();

  const ledger = $derived(data.ledger);
  const links = $derived(ledger.links as LedgerLink[]);

  let kind = $state<'all' | LedgerKind>('all');
  let status = $state<'all' | 'live' | 'closed'>('all');
  let query = $state('');
  let open = $state<Record<string, boolean>>({});
  let copied = $state<string | null>(null);

  const kindsPresent = $derived([...new Set(links.map((l) => l.kind))] as LedgerKind[]);

  const shown = $derived(
    links.filter((l) => {
      if (kind !== 'all' && l.kind !== kind) return false;
      if (status === 'live' && l.status !== 'live') return false;
      if (status === 'closed' && l.status === 'live') return false;
      const q = query.trim().toLowerCase();
      if (!q) return true;
      return [l.title, l.label ?? '', l.url ?? l.shape, l.kindLabel, l.createdBy ?? '', ...l.opens.sources.map((s) => s.label)]
        .join(' ')
        .toLowerCase()
        .includes(q);
    }),
  );

  const totals = $derived({
    links: links.length,
    live: links.filter((l) => l.status === 'live').length,
    people: links.reduce((n, l) => n + l.opens.people, 0),
    sealed: links.filter((l) => l.url).length,
  });

  const key = (l: LedgerLink) => `${l.kind}:${l.id}`;

  function toggle(l: LedgerLink) {
    open = { ...open, [key(l)]: !open[key(l)] };
  }

  async function copy(l: LedgerLink) {
    if (!l.url) return;
    try {
      await navigator.clipboard.writeText(l.url);
      copied = key(l);
      setTimeout(() => {
        if (copied === key(l)) copied = null;
      }, 1500);
    } catch {
      copied = null;
    }
  }

  const fmtDay = new Intl.DateTimeFormat('en-GB', { day: 'numeric', month: 'short', year: 'numeric' });
  const fmtTime = new Intl.DateTimeFormat('en-GB', { day: 'numeric', month: 'short', hour: '2-digit', minute: '2-digit' });

  function ago(isoText: string | null): string {
    if (!isoText) return 'never';
    const ms = Date.now() - new Date(isoText).getTime();
    if (ms < 60_000) return 'just now';
    if (ms < 3_600_000) return `${Math.floor(ms / 60_000)}m ago`;
    if (ms < 86_400_000) return `${Math.floor(ms / 3_600_000)}h ago`;
    if (ms < 30 * 86_400_000) return `${Math.floor(ms / 86_400_000)}d ago`;
    return fmtDay.format(new Date(isoText));
  }

  function when(isoText: string | null): string {
    return isoText ? fmtTime.format(new Date(isoText)) : '—';
  }

  function plural(n: number, one: string, many = `${one}s`): string {
    return `${n.toLocaleString()} ${n === 1 ? one : many}`;
  }

  // The chart: one series (people's opens per day), so one colour and no legend.
  const CHART_W = 720;
  const CHART_H = 120;
  const SPARK_DAYS = 30;

  function bars(series: { day: string; opens: number }[], w: number, h: number) {
    const max = Math.max(1, ...series.map((d) => d.opens));
    const step = w / series.length;
    const bw = Math.max(1, step - 2);
    return {
      max,
      bars: series.map((d, i) => {
        const bh = d.opens === 0 ? 0 : Math.max(2, (d.opens / max) * (h - 4));
        return { ...d, x: i * step + 1, y: h - bh, w: bw, h: bh, step };
      }),
    };
  }

  let hover = $state<{ key: string; day: string; opens: number; x: number } | null>(null);

  function dayLabel(day: string): string {
    return fmtDay.format(new Date(`${day}T00:00:00Z`));
  }
</script>

<PageWrap width="wide">
  {#snippet head()}
    <PageHeader
      kicker="Access"
      title="Share links"
      sub="Every link the site has handed out, of every kind: the address, what it opens, who has opened it, when, and where they came from. Owner only: the addresses here work."
    />
  {/snippet}

  <div class="stat-row sr-grid" data-kind="tiles" data-fit>
    <div class="stat"><span class="sr-label-tight">Links</span><strong>{totals.links}</strong></div>
    <div class="stat"><span class="sr-label-tight">Live now</span><strong>{totals.live}</strong></div>
    <div class="stat"><span class="sr-label-tight">Opens by people</span><strong>{totals.people.toLocaleString()}</strong><small>since the open log began, 11 Dec 2026</small></div>
    <div class="stat"><span class="sr-label-tight">Full address known</span><strong>{totals.sealed}</strong><small>sealed at mint; older links keep only a hash</small></div>
  </div>

  {#if !ledger.canOpen}
    <p class="note warn">This host has no <code>SHARE_LINK_OPEN_KEY</code>, so sealed addresses cannot be shown. Chat links, which were never hashed, still are.</p>
  {/if}
  {#each ledger.problems as p (p.kind)}
    <p class="note warn">Could not read {p.kind}: {p.message}</p>
  {/each}

  <div class="filters" role="search">
    <label>
      <span class="sr-label-tight">Kind</span>
      <select class="nm-text-input" bind:value={kind}>
        <option value="all">All kinds</option>
        {#each kindsPresent as k (k)}<option value={k}>{KIND_LABEL[k]}</option>{/each}
      </select>
    </label>
    <label>
      <span class="sr-label-tight">State</span>
      <select class="nm-text-input" bind:value={status}>
        <option value="all">Any</option>
        <option value="live">Live</option>
        <option value="closed">Expired, revoked or ended</option>
      </select>
    </label>
    <label class="grow">
      <span class="sr-label-tight">Find</span>
      <input class="nm-text-input" type="search" placeholder="Title, label, address, source…" bind:value={query} />
    </label>
    <span class="count">{plural(shown.length, 'link')}</span>
  </div>

  <section class="nm-sec">
    {#if shown.length === 0}
      <p class="muted">No links match.</p>
    {:else}
      <div class="ledger-scroll">
      <table class="ledger">
        <colgroup>
          <col style="width: 7.5rem" />
          <col />
          <col style="width: 9rem" />
          <col style="width: 8rem" />
          <col style="width: 7rem" />
        </colgroup>
        <thead>
          <tr>
            <th>Kind</th>
            <th>What it shares · address</th>
            <th>Opened</th>
            <th>Last opened</th>
            <th>30 days</th>
          </tr>
        </thead>
        <tbody>
          {#each shown as l (key(l))}
            {@const spark = bars(l.opens.series.slice(-SPARK_DAYS), 96, 22)}
            <tr class="row" class:closed={l.status !== 'live'}>
              <td>
                <span class="kind">{l.kindLabel}</span>
                <span class="status status-{l.status}">{l.status}</span>
              </td>
              <td class="what">
                <button class="title" type="button" aria-expanded={!!open[key(l)]} onclick={() => toggle(l)}>
                  {l.title}{#if l.label}<span class="link-label"> · {l.label}</span>{/if}
                </button>
                <div class="url">
                  {#if l.url}
                    <code title={l.url}>{l.url}</code>
                    <button class="row-link" type="button" onclick={() => copy(l)}>{copied === key(l) ? 'Copied' : 'Copy'}</button>
                  {:else}
                    <code class="shape" title={l.urlMissing ?? ''}>{l.shape}</code>
                    <span class="missing">{l.urlMissing}</span>
                  {/if}
                </div>
              </td>
              <td class="num">
                {#if l.useCount != null}<div>{plural(l.useCount, 'open')}</div>{/if}
                <div class="sub">{plural(l.opens.browsers, 'browser')}{#if l.opens.likelyForwarded} · <span class="fwd">likely forwarded</span>{/if}</div>
              </td>
              <td class="num">{ago(l.lastUsedAt)}</td>
              <td>
                <svg class="spark" viewBox="0 0 96 22" role="img" aria-label="{l.opens.series.slice(-SPARK_DAYS).reduce((n, d) => n + d.opens, 0)} opens by people in the last 30 days">
                  <line x1="0" x2="96" y1="21.5" y2="21.5" class="base" />
                  {#each spark.bars as b (b.day)}{#if b.h > 0}<rect x={b.x} y={b.y} width={b.w} height={b.h} rx="1" class="bar" />{/if}{/each}
                </svg>
              </td>
            </tr>
            {#if open[key(l)]}
              {@const chart = bars(l.opens.series, CHART_W, CHART_H)}
              <tr class="share-detail">
                <td colspan="5">
                  <div class="facts">
                    <div><span class="sr-label-tight">Made</span>{when(l.createdAt)}{#if l.createdBy}{` by ${l.createdBy}`}{/if}</div>
                    <div><span class="sr-label-tight">Expires</span>{l.expiresAt ? when(l.expiresAt) : l.kind === 'route' ? 'with the walk' : 'never'}</div>
                    {#if l.revokedAt}<div><span class="sr-label-tight">Revoked</span>{when(l.revokedAt)}</div>{/if}
                    <div><span class="sr-label-tight">First opened</span>{when(l.opens.firstOpen)}</div>
                    <div><span class="sr-label-tight">Networks</span>{l.opens.networks}</div>
                    <div><span class="sr-label-tight">Countries</span>{l.opens.countries.join(', ') || '—'}</div>
                    {#each l.notes as n (n)}<div><span class="sr-label-tight">Note</span>{n}</div>{/each}
                    {#if l.manageHref}<div><a class="row-link" href={l.manageHref}>Manage where it was shared →</a></div>{/if}
                  </div>

                  <h3 class="sr-label-tight">Opens by people per day, last {l.opens.series.length} days</h3>
                  <div class="chart">
                    <svg viewBox="0 0 {CHART_W} {CHART_H + 18}" role="img" aria-label="Opens per day">
                      <line x1="0" x2={CHART_W} y1={CHART_H + 0.5} y2={CHART_H + 0.5} class="base" />
                      <text x="0" y={CHART_H + 14} class="axis">{dayLabel(l.opens.series[0].day)}</text>
                      <text x={CHART_W} y={CHART_H + 14} class="axis" text-anchor="end">today</text>
                      <text x="0" y="10" class="axis">peak {plural(chart.max, 'open')} a day</text>
                      {#each chart.bars as b (b.day)}
                        {#if b.h > 0}<rect x={b.x} y={b.y} width={b.w} height={b.h} rx="2" class="bar" class:hot={hover?.key === key(l) && hover.day === b.day} />{/if}
                        <rect
                          x={b.x - 1}
                          y="0"
                          width={b.step}
                          height={CHART_H}
                          class="hit"
                          role="presentation"
                          onmouseenter={() => (hover = { key: key(l), day: b.day, opens: b.opens, x: b.x + b.w / 2 })}
                          onmouseleave={() => (hover = null)}
                        />
                      {/each}
                    </svg>
                    {#if hover && hover.key === key(l)}
                      <div class="tip" style="left: {(hover.x / CHART_W) * 100}%">{dayLabel(hover.day)}: <strong>{plural(hover.opens, 'open')}</strong></div>
                    {/if}
                  </div>
                  {#if l.opens.people === 0}
                    <p class="muted small">No opens by people logged yet{l.useCount ? `; the link's own counter says ${plural(l.useCount, 'open')} before the log began or by previewers` : ''}.</p>
                  {:else}
                    <details class="table-view">
                      <summary class="sr-label-tight">Days with opens, as a table</summary>
                      <table class="mini">
                        <tbody>
                          {#each l.opens.series.filter((d) => d.opens > 0).reverse() as d (d.day)}
                            <tr><td>{dayLabel(d.day)}</td><td class="num">{d.opens}</td></tr>
                          {/each}
                        </tbody>
                      </table>
                    </details>
                  {/if}

                  <div class="cols sr-grid" data-kind="tiles" data-fit>
                    <div>
                      <h3 class="sr-label-tight">Where they came from</h3>
                      {#if l.opens.sources.length === 0}
                        <p class="muted small">Nothing logged yet.</p>
                      {:else}
                        <ul class="tally">
                          {#each l.opens.sources as s (s.label)}
                            <li><span title={s.hosts.join(', ')}>{s.label}</span><span class="num">{s.count}</span></li>
                          {/each}
                        </ul>
                        <p class="muted small">No referrer is usual from apps (WhatsApp, Messages, Mail) and pasted addresses.</p>
                      {/if}
                      {#if l.opens.previews.length > 0}
                        <h3 class="sr-label-tight">Previewed by</h3>
                        <ul class="tally">
                          {#each l.opens.previews as p (p.label)}<li><span>{p.label}</span><span class="num">{p.count}</span></li>{/each}
                        </ul>
                      {/if}
                    </div>
                    <div>
                      <h3 class="sr-label-tight">Pages it landed on</h3>
                      {#if l.opens.pages.length === 0}
                        <p class="muted small">Nothing logged yet.</p>
                      {:else}
                        <ul class="tally">
                          {#each l.opens.pages as p (p.label)}<li><code>{p.label}</code><span class="num">{p.count}</span></li>{/each}
                        </ul>
                      {/if}
                    </div>
                  </div>

                  <h3 class="sr-label-tight">Who opened it</h3>
                  {#if l.opens.visitors.length === 0}
                    <p class="muted small">No visitors recorded.</p>
                  {:else}
                    <table class="mini visitors">
                      <thead><tr><th>Visitor</th><th>Network</th><th>Device</th><th>Country</th><th class="num">Opens</th><th>First</th><th>Last</th></tr></thead>
                      <tbody>
                        {#each l.opens.visitors as v, i (i)}
                          <tr class:auto={v.browser == null}>
                            <td>{v.browser == null ? 'Preview or bot' : `Browser ${v.browser}`}</td>
                            <td>{v.network ?? '—'}</td>
                            <td>{v.agent ?? '—'}</td>
                            <td>{v.country ?? '—'}</td>
                            <td class="num">{v.opens}</td>
                            <td>{when(v.firstSeen)}</td>
                            <td>{when(v.lastSeen)}</td>
                          </tr>
                        {/each}
                      </tbody>
                    </table>
                    <p class="muted small">An estimate: one person on a phone and a laptop is two browsers; a household behind one router is one network.</p>
                  {/if}
                </td>
              </tr>
            {/if}
          {/each}
        </tbody>
      </table>
      </div>
    {/if}
  </section>
</PageWrap>

<style>
  .stat-row {
    display: grid;
    --layout-tile-min: var(--layout-figure-min);
    gap: 0.75rem;
    margin: 1.25rem 0;
  }
  .stat {
    border: 1px solid var(--line-hair);
    padding: 0.75rem 0.9rem;
    display: flex;
    flex-direction: column;
    gap: 0.2rem;
  }
  .stat strong {
    font-family: var(--font-display);
    font-size: 1.6rem;
  }
  .stat small,
  .small {
    color: var(--text-muted);
    font-size: 0.8rem;
  }
  .filters {
    display: flex;
    flex-wrap: wrap;
    gap: 0.75rem;
    align-items: flex-end;
    margin: 1rem 0;
  }
  .filters label {
    display: flex;
    flex-direction: column;
    gap: 0.25rem;
  }
  .filters .grow {
    flex: 1 1 16rem;
  }
  .count {
    font-family: var(--font-mono);
    font-size: 0.8rem;
    color: var(--text-muted);
    padding-bottom: 0.5rem;
  }
  .ledger {
    width: 100%;
    border-collapse: collapse;
    table-layout: fixed;
  }
  .ledger th {
    text-align: left;
    font-family: var(--font-mono);
    font-size: 0.75rem;
    font-weight: 500;
    color: var(--text-muted);
    text-transform: uppercase;
    letter-spacing: 0.04em;
    padding: 0.4rem 0.5rem;
    border-bottom: 2px solid var(--text-primary);
  }
  .ledger td {
    padding: 0.6rem 0.5rem;
    border-bottom: 1px solid var(--line-hair);
    vertical-align: top;
  }
  .row.closed .title,
  .row.closed .url code {
    color: var(--text-muted);
  }
  .kind {
    display: block;
    font-family: var(--font-mono);
    font-size: 0.8rem;
  }
  .status {
    font-family: var(--font-mono);
    font-size: 0.75rem;
    color: var(--text-muted);
  }
  .status-live {
    color: var(--success);
  }
  .status-revoked,
  .status-expired {
    color: var(--error);
  }
  .what {
    min-width: 0;
  }
  .title {
    all: unset;
    cursor: pointer;
    font-weight: 600;
  }
  .title:hover,
  .title:focus-visible {
    text-decoration: underline;
  }
  .link-label {
    font-weight: 400;
    color: var(--text-secondary);
    letter-spacing: normal;
    text-transform: none;
  }
  .url {
    display: flex;
    gap: 0.5rem;
    align-items: baseline;
    margin-top: 0.25rem;
    min-width: 0;
  }
  .url code {
    font-family: var(--font-mono);
    font-size: 0.8rem;
    letter-spacing: 0;
    overflow: hidden;
    text-overflow: ellipsis;
    white-space: nowrap;
    min-width: 0;
    user-select: all;
  }
  .url .shape {
    color: var(--text-muted);
    flex: 0 1 auto;
  }
  .missing {
    font-size: 0.75rem;
    color: var(--text-muted);
    white-space: nowrap;
    overflow: hidden;
    text-overflow: ellipsis;
  }
  .row-link {
    all: unset;
    cursor: pointer;
    font-family: var(--font-mono);
    font-size: 0.75rem;
    color: var(--accent-ink);
    white-space: nowrap;
  }
  .row-link:hover {
    text-decoration: underline;
  }
  .num {
    font-variant-numeric: tabular-nums;
  }
  .sub {
    font-size: 0.8rem;
    color: var(--text-muted);
  }
  .fwd {
    color: var(--accent);
  }
  .spark {
    width: 96px;
    height: 22px;
    display: block;
  }
  .base {
    stroke: var(--text-ghost);
    stroke-width: 1;
  }
  .bar {
    fill: var(--accent-ink);
  }
  .bar.hot {
    fill: var(--accent);
  }
  .share-detail > td {
    background: var(--bg-section);
    padding: 1rem 1rem 1.25rem;
  }
  .facts {
    display: flex;
    flex-wrap: wrap;
    gap: 0.5rem 1.5rem;
    margin-bottom: 1rem;
  }
  .facts > div {
    display: flex;
    flex-direction: column;
    gap: 0.15rem;
    font-size: 0.9rem;
  }
  h3.sr-label-tight {
    margin: 1rem 0 0.4rem;
  }
  .ledger-scroll {
    overflow-x: auto;
  }
  .chart {
    position: relative;
    max-width: 760px;
  }
  .chart svg {
    width: 100%;
    height: auto;
    display: block;
  }
  .axis {
    font-family: var(--font-mono);
    font-size: var(--fs-label-xs);
    fill: var(--text-muted);
  }
  .hit {
    fill: transparent;
  }
  .tip {
    position: absolute;
    top: -0.25rem;
    transform: translate(-50%, -100%);
    /* A tooltip is chrome: dark in both themes. */
    background: var(--chrome-bg);
    color: var(--chrome-ink);
    font-family: var(--font-mono);
    font-size: 0.75rem;
    padding: 0.2rem 0.45rem;
    border-radius: 0;
    white-space: nowrap;
    pointer-events: none;
  }
  .cols {
    display: grid;
    --layout-tile-min: var(--layout-card-min);
    gap: 1.5rem;
  }
  .tally {
    list-style: none;
    margin: 0;
    padding: 0;
    max-width: 26rem;
  }
  .tally li {
    display: flex;
    justify-content: space-between;
    gap: 1rem;
    padding: 0.2rem 0;
    border-bottom: 1px solid var(--line-hair);
    font-size: 0.9rem;
  }
  .tally code {
    font-family: var(--font-mono);
    font-size: 0.8rem;
    overflow-wrap: anywhere;
  }
  .mini {
    border-collapse: collapse;
    font-size: 0.85rem;
  }
  .mini th,
  .mini td {
    text-align: left;
    padding: 0.25rem 0.75rem 0.25rem 0;
    border-bottom: 1px solid var(--line-hair);
  }
  .mini th {
    font-family: var(--font-mono);
    font-size: 0.75rem;
    font-weight: 500;
    color: var(--text-muted);
  }
  .mini .num {
    text-align: right;
  }
  .visitors tr.auto td {
    color: var(--text-muted);
  }
  .table-view {
    margin-top: 0.5rem;
  }
  .table-view summary {
    cursor: pointer;
  }
  .muted {
    color: var(--text-muted);
  }
  @media (max-width: 720px) {
    .ledger col:nth-child(5),
    .ledger th:nth-child(5),
    .ledger td:nth-child(5) {
      display: none;
    }
  }
</style>
