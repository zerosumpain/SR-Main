<script lang="ts">
  import { onMount } from 'svelte';
  import type {
    DependencyCard,
    DependencyOverview,
    DependencyState,
  } from '$lib/dependencies/catalog';

  let overview = $state<DependencyOverview | null>(null);
  let failed = $state(false);
  let refreshing = $state(false);
  let timer: ReturnType<typeof setInterval> | null = null;

  /** What a state is called on the page: the colour is a second signal, never the only one. */
  const WORDS: Record<DependencyState, string> = { green: 'Working', amber: 'Trouble', red: 'Down', unknown: 'Not known' };
  const WORST: DependencyState[] = ['red', 'amber', 'unknown', 'green'];
  /** Anything wrong comes first; otherwise the order of the catalogue. */
  const cards = $derived([...(overview?.dependencies ?? [])].sort((x, y) => WORST.indexOf(x.state) - WORST.indexOf(y.state)));

  function percent(value: number | null): string {
    if (value == null) return '—';
    if (value === 100 || value === 0) return `${value}%`;
    return `${value.toFixed(value >= 99 ? 2 : 1)}%`;
  }

  function stamp(value: string | null): string {
    if (!value) return 'not yet';
    return new Date(value).toLocaleString('en-GB', {
      day: 'numeric',
      month: 'short',
      hour: '2-digit',
      minute: '2-digit',
    });
  }

  function lastEvent(card: DependencyCard): string {
    if (!card.knownChecks) return 'No checks have come back yet.';
    if (!card.lastDegradedAt) return 'No trouble seen in 30 days.';
    return `Last trouble ${stamp(card.lastDegradedAt)}.`;
  }

  async function load(force = false) {
    if (refreshing) return;
    refreshing = true;
    try {
      const response = await fetch('/api/admin/dependencies', { method: force ? 'POST' : 'GET' });
      if (!response.ok) throw new Error(String(response.status));
      overview = await response.json();
      failed = false;
    } catch {
      failed = true;
    } finally {
      refreshing = false;
    }
  }

  onMount(() => {
    void load();
    // The server samples every five minutes. A cheap history read each minute
    // lets an open console notice the completed sample without duplicating it.
    timer = setInterval(() => void load(), 60_000);
    return () => {
      if (timer) clearInterval(timer);
      timer = null;
    };
  });
</script>

<section class="ds-panel" aria-labelledby="ds-h">
  <div class="ds-head">
    <h3 id="ds-h">Services the site depends on</h3>
    <button class="btn sm" onclick={() => load(true)} disabled={refreshing}>{refreshing ? 'Checking…' : 'Check now'}</button>
  </div>

  <p class="ds-now">
    {#if overview}
      <strong>{overview.userImpact.summary}.</strong>
      Checked every five minutes, last {stamp(overview.checkedAt)}.
      {#if failed}The newest reading could not be fetched, so this is the one before.{/if}
    {:else if failed}
      <strong>The history could not be read.</strong> Try “Check now”.
    {:else}
      Reading the last 30 days…
    {/if}
  </p>

  {#if overview}
    <ul>
      {#each cards as d (d.id)}
        <li>
          <details>
            <summary>
              <span class="name">{d.label}<span class="for">{d.affects}</span></span>
              <span class="state" data-state={d.state}><i aria-hidden="true"></i>{WORDS[d.state]}</span>
              <span class="tape" role="img" aria-label="{d.label}, each of the last 30 days">
                {#each d.days as day (day.date)}<i data-state={day.state} title="{day.date}: {WORDS[day.state].toLowerCase()}"></i>{/each}
              </span>
              <span class="up">{percent(d.availablePct)}<span class="for">up, 30 days</span></span>
            </summary>
            <div class="rest">
              <p>{d.summary}. {lastEvent(d)}</p>
              <p>
                {d.detail}. Fully well in {percent(d.healthyPct)} of checks, with {d.degradedChecks} showing trouble and {d.downChecks} down.
                {percent(d.coveragePct)} of the expected checks ran.
              </p>
              <a href={d.statusUrl} target="_blank" rel="noreferrer">Its own status page</a>
            </div>
          </details>
        </li>
      {/each}
    </ul>
    <p class="key">
      <span><i data-state="green"></i>Working</span><span><i data-state="amber"></i>Trouble, still up</span><span><i data-state="red"></i>Down</span><span><i data-state="unknown"></i>Not checked</span>
    </p>
  {/if}
</section>

<style>
  .ds-panel {
    margin-top: 28px;
  }
  .ds-head {
    display: flex;
    align-items: center;
    justify-content: space-between;
    gap: 16px;
  }
  h3 {
    margin: 0;
    font-size: var(--fs-body);
    font-weight: 600;
    color: var(--text-primary);
  }
  .ds-now {
    margin: 6px 0 12px;
    font-size: var(--fs-body-sm);
    line-height: 1.5;
    color: var(--text-secondary);
  }
  .ds-now strong {
    color: var(--text-primary);
  }
  ul {
    margin: 0;
    padding: 0;
    list-style: none;
    border-top: 1px solid var(--line-strong);
  }
  li {
    border-bottom: 1px solid var(--line-hair);
  }
  summary {
    display: flex;
    align-items: center;
    gap: 6px 24px;
    padding: 9px 12px;
    cursor: pointer;
    list-style: none;
  }
  summary::-webkit-details-marker {
    display: none;
  }
  summary:hover {
    background: var(--accent-tint-08);
  }
  summary:focus-visible,
  .rest a:focus-visible {
    outline: 2px solid var(--accent);
    outline-offset: -2px;
  }
  .name,
  .up {
    display: flex;
    flex-wrap: wrap;
    align-items: baseline;
    gap: 0 12px;
    font-weight: 600;
    color: var(--text-primary);
  }
  .up {
    justify-content: flex-end;
    gap: 0 8px;
    font-variant-numeric: tabular-nums;
  }
  .for {
    font-size: var(--fs-label);
    font-weight: 400;
    color: var(--text-secondary);
  }
  i {
    background: var(--line-strong);
  }
  i[data-state='green'],
  [data-state='green'] > i {
    background: var(--success);
  }
  i[data-state='amber'],
  [data-state='amber'] > i {
    background: var(--warn);
  }
  i[data-state='red'],
  [data-state='red'] > i {
    background: var(--error);
  }
  .state,
  .key span {
    display: inline-flex;
    align-items: center;
    gap: 8px;
    font-size: var(--fs-label);
    color: var(--text-primary);
  }
  .name,
  .tape {
    flex: 1 1 0;
    min-width: 0;
  }
  .state {
    flex: 0 0 110px;
  }
  .up {
    flex: 0 0 160px;
  }
  .state i,
  .key i {
    flex: none;
    width: 10px;
    height: 10px;
  }
  .tape {
    display: grid;
    grid-template-columns: repeat(30, minmax(2px, 1fr));
    gap: 2px;
    height: 12px;
  }
  .rest {
    padding: 2px 12px 14px;
    font-size: var(--fs-body-sm);
    line-height: 1.5;
    color: var(--text-secondary);
  }
  .rest p {
    margin: 0 0 6px;
  }
  .rest a {
    color: var(--accent-text);
    text-decoration: underline;
    text-underline-offset: 3px;
  }
  .key {
    display: flex;
    flex-wrap: wrap;
    gap: 4px 20px;
    margin: 12px 0 0;
  }
  .key span {
    color: var(--text-secondary);
  }

  @media (max-width: 800px) {
    summary {
      flex-wrap: wrap;
    }
    .up {
      order: 3;
      flex: 1 1 100%;
      justify-content: flex-start;
    }
    .tape {
      order: 4;
      flex: 1 1 100%;
    }
  }
</style>
