<script lang="ts">
  import { enhance } from '$app/forms';
  import PageWrap from '$lib/components/admin/PageWrap.svelte';
  import PageHeader from '$lib/components/admin/PageHeader.svelte';
  import type { Severity } from '$lib/advisories/types';
  import { groupFindings, type FindingGroup } from '$lib/advisories/report';

  let { data, form } = $props();

  const run = $derived(data.latest);
  type View = 'running' | 'build' | 'accepted' | 'all';
  let view = $state<View>('running');
  let pending = $state(false);

  const groups = $derived(run ? groupFindings(run.findings, run.newKeys) : []);
  const inView = (g: FindingGroup, v: View) =>
    v === 'all' ? true : v === 'accepted' ? g.open.length === 0 : g.open.length > 0 && (v === 'build' ? g.dev : !g.dev);
  const shown = $derived(groups.filter((g) => inView(g, view)));
  const counts = $derived({
    running: groups.filter((g) => inView(g, 'running')).length,
    build: groups.filter((g) => inView(g, 'build')).length,
    accepted: groups.filter((g) => inView(g, 'accepted')).length,
    all: groups.length,
  });
  const newGroups = $derived(groups.filter((g) => g.fresh.length).length);
  const resolvedGroups = $derived(new Set((run?.resolvedKeys ?? []).map((k) => k.slice(0, k.lastIndexOf('|')))).size);
  const failedSources = $derived((run?.coverage ?? []).filter((c) => !c.ok));

  const VIEWS: { id: View; label: string }[] = [
    { id: 'running', label: 'Running code' },
    { id: 'build', label: 'Build tooling' },
    { id: 'accepted', label: 'Accepted' },
    { id: 'all', label: 'All' },
  ];
  const SEV_LABEL: Record<Severity, string> = { critical: 'Critical', high: 'High', moderate: 'Moderate', low: 'Low', unknown: 'Unrated' };

  const when = (iso: string | null) =>
    iso ? new Date(iso).toLocaleString('en-GB', { weekday: 'short', day: 'numeric', month: 'short', hour: '2-digit', minute: '2-digit' }) : '—';
</script>

<svelte:head><title>Security advisories — Admin</title></svelte:head>

<PageWrap>
  {#snippet head()}
    <PageHeader
      kicker="Ops"
      title="Security advisories"
      sub="Once a week, what the estate runs is matched against the published advisories: every app's npm lockfile, and what each host's inventory says is running there (Node, Postgres, Caddy, Umami, cloudflared, Tailscale, pending OS security updates)."
    />
  {/snippet}

  <div class="filter-row">
    <span class="host-note">
      {#if run}
        Last run {when(run.startedAt)} · {run.trigger === 'manual' ? 'run by hand' : 'weekly'} · {run.subjects.toLocaleString('en-GB')} things checked
        {#if run.status !== 'ok'}· <span class={run.status === 'failed' ? 'bad' : 'warn'}>{run.status}</span>{/if}
      {:else if data.loadFailed}
        <span class="bad">Could not read the stored runs.</span>
      {:else}
        No run yet. The weekly check runs in the 06:00–07:00 window; run it now to see today's picture.
      {/if}
    </span>
    <form
      method="POST"
      action="?/run"
      use:enhance={() => {
        pending = true;
        return async ({ update }) => {
          await update();
          pending = false;
        };
      }}
    >
      <button class="run-btn" type="submit" disabled={pending || data.running}>
        {pending || data.running ? 'Checking… (up to a minute)' : 'Run the check now'}
      </button>
    </form>
  </div>
  {#if form?.error}<p class="empty-note bad">The run failed: {form.error}</p>{/if}

  {#if run}
    <div class="stat-grid sr-grid" data-kind="tiles" data-fit>
      {#each ['critical', 'high', 'moderate', 'low'] as const as s (s)}
        <div class="stat sev-{s}">
          <span class="stat-v">{run.counts[s]}</span>
          <span class="stat-l">{SEV_LABEL[s]} · to upgrade</span>
        </div>
      {/each}
      <div class="stat">
        <span class="stat-v">{newGroups}</span>
        <span class="stat-l">With something new</span>
      </div>
      <div class="stat">
        <span class="stat-v">{resolvedGroups}</span>
        <span class="stat-l">Upgraded or gone</span>
      </div>
    </div>

    {#if failedSources.length}
      <section class="nm-sec warn-sec">
        <div class="nm-sec-hd">
          <span class="sr-label-tight">Could not check</span>
          <span class="nm-sec-meta">the counts above leave these out</span>
        </div>
        <ul class="cov-list">
          {#each failedSources as c (c.source)}
            <li><span class="mono">{c.source}</span> — {c.detail}</li>
          {/each}
        </ul>
      </section>
    {/if}

    <section class="nm-sec">
      <div class="nm-sec-hd">
        <span class="tele-days">
          {#each VIEWS as v (v.id)}
            <button type="button" class="day-pill" class:active={view === v.id} onclick={() => (view = v.id)}>{v.label} · {counts[v.id]}</button>
          {/each}
        </span>
        <span class="nm-sec-meta">
          {#if view === 'running'}in code and software that serves requests{:else if view === 'build'}reachable only through devDependencies{:else if view === 'accepted'}reviewed in $lib/advisories/accepted.ts{:else}everything this run found{/if}
        </span>
      </div>
      {#if shown.length === 0}
        <p class="empty-note">Nothing here.</p>
      {:else}
        <div class="nm-table-scroll">
          <table class="nm-table">
            <thead>
              <tr><th>Severity</th><th>What</th><th>Where</th><th>Advisories</th><th class="minor">Upgrade to</th></tr>
            </thead>
            <tbody>
              {#each shown as g (g.key)}
                {@const list = g.open.length ? g.open : g.accepted}
                <tr class:accepted={g.open.length === 0}>
                  <td class="sev-cell">
                    <span class="sev sev-{g.severity}">{SEV_LABEL[g.severity]}</span>
                    {#if g.fresh.length}<span class="new-tag">{g.fresh.length} new</span>{/if}
                  </td>
                  <td>
                    <span class="proc-sm">{g.name}</span>
                    <span class="proc-id mono">{g.version}{g.dev ? ' · build' : ''}{g.kind === 'behind' ? ' · behind' : ''}</span>
                  </td>
                  <td class="where"><span title={g.where}>{g.where}</span></td>
                  <td class="summary">
                    {#each list.slice(0, 3) as f (f.key)}
                      <span class="adv">
                        <a href={f.url} target="_blank" rel="noopener noreferrer" class="mono adv-id">{f.id}</a>
                        <span class="adv-sev">{SEV_LABEL[f.severity]}</span>
                        <span class="adv-sum">{f.summary}</span>
                        {#if f.accepted}<span class="accepted-why">Accepted {f.accepted.reviewed}: {f.accepted.reason}</span>{/if}
                      </span>
                    {/each}
                    {#if list.length > 3}
                      <details class="more">
                        <summary>{list.length - 3} more</summary>
                        {#each list.slice(3) as f (f.key)}
                          <span class="adv">
                            <a href={f.url} target="_blank" rel="noopener noreferrer" class="mono adv-id">{f.id}</a>
                            <span class="adv-sev">{SEV_LABEL[f.severity]}</span>
                            <span class="adv-sum">{f.summary}</span>
                          </span>
                        {/each}
                      </details>
                    {/if}
                    {#if g.open.length && g.accepted.length}<span class="accepted-why">{g.accepted.length} more accepted</span>{/if}
                  </td>
                  <td class="mono minor">{g.fixedIn ?? '—'}</td>
                </tr>
              {/each}
            </tbody>
          </table>
        </div>
      {/if}
    </section>

    <section class="nm-sec">
      <div class="nm-sec-hd">
        <span class="sr-label-tight">Sources</span>
        <span class="nm-sec-meta">{run.coverage.filter((c) => c.ok).length} of {run.coverage.length} read</span>
      </div>
      <div class="nm-table-scroll">
        <table class="nm-table fit">
          <tbody>
            {#each run.coverage as c (c.source)}
              <tr>
                <td class="mono">{c.source}</td>
                <td class={c.ok ? 'ok' : 'bad'}>{c.ok ? 'read' : 'failed'}</td>
                <td class="detail">{c.detail}</td>
              </tr>
            {/each}
          </tbody>
        </table>
      </div>
    </section>
  {/if}

  {#if data.history.length}
    <section class="nm-sec">
      <div class="nm-sec-hd">
        <span class="sr-label-tight">Earlier runs</span>
        <span class="nm-sec-meta">open counts at the time</span>
      </div>
      <div class="nm-table-scroll">
        <table class="nm-table fit">
          <thead><tr><th>When</th><th class="num">Critical</th><th class="num">High</th><th class="num minor">Moderate</th><th class="num minor">Low</th><th class="num">New</th><th class="num">Resolved</th></tr></thead>
          <tbody>
            {#each data.history as h (h.id)}
              <tr>
                <td class="when mono">{when(h.startedAt)}{h.trigger === 'manual' ? ' · by hand' : ''}{h.status !== 'ok' ? ` · ${h.status}` : ''}</td>
                <td class="num mono">{h.counts.critical}</td>
                <td class="num mono">{h.counts.high}</td>
                <td class="num mono minor">{h.counts.moderate}</td>
                <td class="num mono minor">{h.counts.low}</td>
                <td class="num mono">{h.newCount}</td>
                <td class="num mono">{h.resolvedCount}</td>
              </tr>
            {/each}
          </tbody>
        </table>
      </div>
    </section>
  {/if}

  <p class="empty-note small">
    npm, Go and PyPI packages are matched by OSV. Node and PostgreSQL by their own security release lists, Umami by its repository's advisories.
    cloudflared and Tailscale publish nothing machine-readable, so for those this only says when a newer release exists. {data.acceptedCount} reviewed
    acceptances live in <span class="mono">src/lib/advisories/accepted.ts</span>; to accept another, add it there with its reason.
  </p>
</PageWrap>

<style>
  .filter-row { display: flex; align-items: center; justify-content: space-between; margin-bottom: 1.2rem; gap: 1rem; flex-wrap: wrap; }
  .host-note { font-family: var(--font-mono); font-size: var(--fs-label-xs); color: var(--text-ghost); }
  .tele-days { display: inline-flex; gap: 0.3rem; flex-wrap: wrap; }
  .day-pill { font-family: var(--font-mono); font-size: var(--fs-label-xs); text-transform: uppercase; letter-spacing: 0.05em; padding: 0.2rem 0.55rem; border: 1px solid var(--card-border); border-radius: var(--radius-pill); color: var(--text-secondary); background: none; cursor: pointer; }
  .day-pill.active { color: var(--bg); background: var(--accent); border-color: var(--accent); }
  .run-btn { font-family: var(--font-mono); font-size: var(--fs-label-xs); text-transform: uppercase; letter-spacing: 0.05em; padding: 0.35rem 0.8rem; border: 1px solid var(--accent-ink); border-radius: 0; color: var(--accent-ink); background: var(--bg); cursor: pointer; }
  .run-btn:disabled { opacity: 0.6; cursor: progress; }

  .stat-grid { display: grid; --layout-tile-min: var(--layout-figure-min); margin-bottom: 1.2rem; }
  .stat-grid.sr-grid { gap: 0.6rem; }
  .stat { display: flex; flex-direction: column; gap: 0.2rem; padding: 0.7rem 0.85rem; border: 1px solid var(--card-border); border-radius: 0; background: var(--bg-section); }
  .stat-v { font-family: var(--font-mono); font-size: 1.2rem; color: var(--text-primary); font-weight: 600; }
  .stat-l { font-family: var(--font-mono); font-size: var(--fs-label-xs); text-transform: uppercase; letter-spacing: 0.06em; color: var(--text-muted); }
  .stat.sev-critical .stat-v, .stat.sev-high .stat-v { color: var(--error); }
  .stat.sev-moderate .stat-v { color: var(--warn); }

  .nm-sec { border: 1px solid var(--card-border); border-radius: 0; padding: 0.9rem 1rem 1rem; margin-bottom: 1.2rem; background: var(--bg); min-width: 0; }
  .warn-sec { border-color: var(--warn); }
  .nm-sec-hd { display: flex; align-items: baseline; justify-content: space-between; margin-bottom: 0.8rem; gap: 0.8rem; flex-wrap: wrap; }
  .nm-sec-meta { font-family: var(--font-mono); font-size: var(--fs-label-xs); color: var(--text-ghost); }
  .cov-list { margin: 0; padding-left: 1.1rem; font-size: var(--fs-label); color: var(--text-secondary); }

  .nm-table .num { text-align: right; white-space: nowrap; }
  .nm-table .when { white-space: nowrap; color: var(--text-ghost); }
  .proc-sm { display: block; color: var(--text-primary); white-space: nowrap; }
  .proc-id { display: block; font-size: var(--fs-label-xs); color: var(--text-ghost); white-space: nowrap; }
  .where { max-width: 260px; overflow: hidden; text-overflow: ellipsis; white-space: nowrap; color: var(--text-secondary); }
  .summary { min-width: 280px; max-width: 560px; }
  .adv { display: block; margin-bottom: 0.45rem; }
  .adv:last-child { margin-bottom: 0; }
  .adv-id { font-size: var(--fs-label-xs); color: var(--accent-ink); }
  .adv-sev { font-family: var(--font-mono); font-size: var(--fs-label-xs); text-transform: uppercase; color: var(--text-ghost); margin-left: 0.4rem; }
  .more summary { cursor: pointer; font-family: var(--font-mono); font-size: var(--fs-label-xs); color: var(--accent-ink); margin-bottom: 0.4rem; }
  .adv-sum { display: block; color: var(--text-primary); }
  .accepted-why { display: block; font-size: var(--fs-label-xs); color: var(--text-muted); margin-top: 0.2rem; }
  .detail { color: var(--text-secondary); }
  tr.accepted td { opacity: 0.7; }

  .sev-cell { white-space: nowrap; }
  .sev { font-family: var(--font-mono); font-size: var(--fs-label-xs); text-transform: uppercase; letter-spacing: 0.05em; padding: 0.1rem 0.45rem; border-radius: var(--radius-pill); border: 1px solid var(--card-border); color: var(--text-secondary); }
  .sev.sev-critical { background: var(--error); border-color: var(--error); color: var(--bg); }
  .sev.sev-high { border-color: var(--error); color: var(--error); }
  .sev.sev-moderate { border-color: var(--warn); color: var(--warn); }
  .new-tag { font-family: var(--font-mono); font-size: var(--fs-label-xs); text-transform: uppercase; color: var(--accent); margin-left: 0.3rem; }

  .ok { color: var(--text-secondary); }
  .bad { color: var(--error); }
  .warn { color: var(--warn); }
  .empty-note { font-size: var(--fs-label); color: var(--text-muted); margin: 0.2rem 0 0.8rem; }
  .empty-note.small { font-size: var(--fs-label-xs); margin: 0.6rem 0 0; }
  .mono { font-family: var(--font-mono); }

  @media (max-width: 640px) {
    .minor { display: none; }
    .where { max-width: 120px; }
    .summary { min-width: 200px; }
    .proc-sm, .proc-id { white-space: normal; overflow-wrap: anywhere; }
  }
</style>
