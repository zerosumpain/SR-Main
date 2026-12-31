<script lang="ts">
  // The watches that are not shopping: he names one thing, a small scheduled
  // workflow looks for it, and only something new interrupts him. Each row
  // answers "has it found anything?" first and "is it still looking?" second.
  // The code and the API call these monitors; the page never does. New ones are
  // added from the box at the top of the page (`watches/AddBox.svelte`).
  import { invalidateAll } from '$app/navigation';
  import { ago, stamp, when } from '$lib/daydream/format';
  import { howOften } from '$lib/daydream/watches';
  import type { MonitorStatus } from '$lib/monitors/monitors.server';

  let { watches }: { watches: MonitorStatus[] } = $props();

  let failed = $state<string | null>(null);
  let busy = $state<string | null>(null);
  /** The watch he has pressed Delete on once. */
  let sure = $state<string | null>(null);

  async function call(method: string, body: unknown, query = ''): Promise<boolean> {
    try {
      const res = await fetch(`/api/jkai/monitors${query}`, {
        method,
        ...(body ? { headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(body) } : {}),
      });
      return res.ok;
    } catch {
      return false;
    }
  }

  async function change(m: MonitorStatus, method: 'PATCH' | 'DELETE', body: Record<string, unknown> | null) {
    busy = m.workflowId;
    failed = null;
    const ok = await call(method, body && { workflowId: m.workflowId, ...body }, method === 'DELETE' ? `?workflowId=${encodeURIComponent(m.workflowId)}` : '');
    if (ok) await invalidateAll();
    else failed = `“${m.description}” was not changed. Try again.`;
    sure = null;
    busy = null;
  }

  const snoozed = (m: MonitorStatus) => !!m.snoozeUntil && Date.parse(m.snoozeUntil) > Date.now();
  const latest = (m: MonitorStatus) => [...m.hits].sort((a, b) => b.at.localeCompare(a.at));

  function status(m: MonitorStatus): string {
    if (snoozed(m)) return `Quiet until ${stamp(m.snoozeUntil)}`;
    if (m.building) return 'Being set up and tried out';
    if (!m.enabled) return m.problem ? 'Not switched on' : 'Turned off';
    if (m.lastStatus === 'failed') return m.lastRunAt ? `Could not look ${ago(m.lastRunAt)}` : 'Could not look last time';
    return m.lastRunAt ? `Looked ${ago(m.lastRunAt)}` : 'Has not looked yet';
  }
</script>

{#if failed}<p class="err" role="alert">{failed}</p>{/if}

{#if watches.length}
  <ul class="list">
    {#each watches as m (m.workflowId)}
      {@const hits = latest(m)}
      <li id={m.workflowId} class:off={!m.enabled}>
        <h3>{m.description.charAt(0).toUpperCase()}{m.description.slice(1)}</h3>
        {#if hits.length}
          <p class="found"><strong>Found {hits[0].newCount} new {ago(hits[0].at)}.</strong> {hits[0].preview}</p>
        {:else}
          <p class="dim">Nothing found yet.</p>
        {/if}
        {#if hits.length > 1}
          <details>
            <summary>Earlier finds</summary>
            <ul>
              {#each hits.slice(1) as h, i (i)}<li><span class="dim">{stamp(h.at)}</span> {h.newCount} new. {h.preview}</li>{/each}
            </ul>
          </details>
        {/if}
        {#if m.problem && !m.enabled}<p class="dim bad">{m.problem}</p>{/if}
        <div class="row">
          <p class="dim" class:bad={m.enabled && m.lastStatus === 'failed'}>
            {status(m)}.{#if m.cron} {howOften(m.cron)}{/if}{#if m.enabled && !snoozed(m) && m.nextRunAt}, next {when(m.nextRunAt)}{/if}.
          </p>
          <span class="acts">
            {#if snoozed(m)}
              <button type="button" class="link" disabled={busy === m.workflowId} onclick={() => change(m, 'PATCH', { snoozeHours: 0 })}>Start again now</button>
            {:else}
              {#if m.enabled}<button type="button" class="link" disabled={busy === m.workflowId} onclick={() => change(m, 'PATCH', { snoozeHours: 24 })}>Quiet for a day</button>{/if}
              <button type="button" class="link" disabled={busy === m.workflowId} onclick={() => change(m, 'PATCH', { enabled: !m.enabled })}>{m.enabled ? 'Turn off' : 'Turn on'}</button>
            {/if}
            <a class="link" href="/jkai/canvas/{encodeURIComponent(m.slug)}" data-sveltekit-reload>Open its workflow</a>
            {#if sure === m.workflowId}
              <button type="button" class="link bad" disabled={busy === m.workflowId} onclick={() => change(m, 'DELETE', null)}>Yes, delete it</button>
              <button type="button" class="link" onclick={() => (sure = null)}>Keep it</button>
            {:else}
              <button type="button" class="link" onclick={() => (sure = m.workflowId)}>Delete</button>
            {/if}
          </span>
        </div>
      </li>
    {/each}
  </ul>
{:else}
  <p class="none">Nothing else is being watched yet. A watch suits something that changes rarely and matters when it does: a listing, a page being updated, a reply you are waiting for.</p>
{/if}

<style>
  .row {
    display: flex;
    flex-wrap: wrap;
    align-items: center;
    gap: 8px 14px;
  }
  p {
    margin: 0;
    line-height: 1.55;
    overflow-wrap: anywhere;
  }
  .dim {
    font-size: var(--fs-body-sm);
    color: var(--text-secondary);
  }
  .err,
  .bad {
    color: var(--error);
  }
  .none {
    color: var(--text-secondary);
  }
  ul {
    list-style: none;
    margin: 0;
    padding: 0;
  }
  .list > li {
    scroll-margin-top: 72px;
  }
  .list > li {
    padding: 16px 0;
    border-bottom: 1px solid var(--line);
  }
  .off h3,
  .off .found {
    color: var(--text-secondary);
  }
  h3 {
    margin: 0 0 4px;
    font-family: inherit;
    font-size: var(--fs-body-lg);
    font-weight: 600;
    line-height: 1.35;
    letter-spacing: 0;
    text-transform: none;
    overflow-wrap: anywhere;
  }
  .found strong {
    color: var(--accent-text);
  }
  details {
    margin-top: 6px;
    font-size: var(--fs-body-sm);
  }
  details li {
    padding: 4px 0;
    line-height: 1.5;
    overflow-wrap: anywhere;
  }
  summary {
    color: var(--text-secondary);
    cursor: pointer;
  }
  .list .row {
    justify-content: space-between;
    margin-top: 8px;
  }
  .acts {
    display: flex;
    flex-wrap: wrap;
    gap: 6px 18px;
  }
  .link {
    padding: 0;
    border: 0;
    background: none;
    font: inherit;
    font-size: var(--fs-body-sm);
    color: var(--text-secondary);
    text-decoration: underline;
    text-decoration-color: var(--line-strong);
    text-underline-offset: 4px;
    cursor: pointer;
  }
  .link.bad {
    color: var(--error);
  }
  .link:hover:not(:disabled),
  summary:hover {
    color: var(--accent-text);
  }
  :is(.link, summary):focus-visible {
    outline: 2px solid var(--accent);
    outline-offset: 2px;
  }
  @media (max-width: 760px) {
    .link {
      display: inline-flex;
      align-items: center;
      min-height: 44px;
    }
    summary {
      padding: 12px 0;
    }
  }
</style>
