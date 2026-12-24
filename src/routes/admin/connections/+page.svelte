<svelte:head><title>Status — Admin</title></svelte:head>
<script lang="ts">
  import { untrack } from 'svelte';
  import { enhance } from '$app/forms';
  import { invalidateAll } from '$app/navigation';
  import PageWrap from '$lib/components/admin/PageWrap.svelte';
  import PageHeader from '$lib/components/admin/PageHeader.svelte';
  import { isRunning } from '$lib/components/admin/connections/backfill';
  import GmailDetail from '$lib/components/admin/connections/GmailDetail.svelte';
  import WhoopDetail from '$lib/components/admin/connections/WhoopDetail.svelte';
  import type { SubmitFunction } from '@sveltejs/kit';
  import type { PageData } from './$types';
  import type { ConnectorAction, ConnectorReport } from '$lib/connectors/types';

  let { data }: { data: PageData } = $props();

  // His to open and shut. Bound to a value of its own, because `open={…data…}` is
  // set again by every reload, which shut the panel as a backfill's result arrived.
  let whoopOpen = $state(untrack(() => isRunning(data.backfill)));

  let rechecking = $state(false);
  // Which row has an action in flight, and the last thing each row told us.
  let busyKey = $state<string | null>(null);
  let results = $state<Record<string, { ok: boolean; text: string }>>({});

  async function recheck() {
    if (rechecking) return;
    rechecking = true;
    try {
      await invalidateAll();
    } finally {
      rechecking = false;
    }
  }

  /**
   * One submit handler for every action button. Re-probing after a successful
   * fix is the whole point — a "Resync now" that leaves the row saying "broken"
   * teaches you to distrust the page.
   */
  function runAction(key: string): SubmitFunction {
    return () => {
      busyKey = key;
      return async ({ result, update }) => {
        busyKey = null;
        const payload = (result.type === 'success' || result.type === 'failure'
          ? (result.data ?? {})
          : {}) as { message?: string; error?: string };
        if (result.type === 'success') {
          results[key] = { ok: true, text: payload.message ?? 'done' };
          await update({ reset: false });
        } else if (result.type === 'failure') {
          results[key] = { ok: false, text: payload.error ?? 'failed' };
        } else {
          results[key] = { ok: false, text: 'the action did not complete' };
        }
      };
    };
  }

  const STATUS_TEXT: Record<ConnectorReport['status'], string> = {
    ok: 'working',
    degraded: 'needs a look',
    broken: 'down',
    unconfigured: 'not set up',
    dormant: 'not in use',
  };

  const headline = $derived(
    data.attention > 0
      ? `${data.attention} account${data.attention === 1 ? '' : 's'} need${data.attention === 1 ? 's' : ''} signing in again`
      : data.counts.broken > 0
        ? `${data.counts.broken} service${data.counts.broken === 1 ? '' : 's'} down`
        : 'Everything reporting',
  );

  const headlineTone = $derived(
    data.attention > 0 || data.counts.broken > 0 ? 'bad' : data.counts.degraded > 0 ? 'warn' : 'good',
  );

  function when(iso: string): string {
    try {
      return new Date(iso).toLocaleTimeString('en-GB', { hour: '2-digit', minute: '2-digit' });
    } catch {
      return '';
    }
  }

  /** Hidden fields an action needs to know which account it is acting on. */
  function actionFields(r: ConnectorReport, a: ConnectorAction): Record<string, string> {
    const parts = r.key.split(':');
    // Whoop uses the bare service name as its connector key.
    if (a.target === 'resync') return { service: parts[0] };
    if (a.target === 'testOauthSecret') return { provider: parts[1] ?? '' };
    if (a.target === 'testIntegration') {
      return { integrationType: parts[1] ?? '', credentialId: parts[2] ?? '' };
    }
    return {};
  }
</script>

{#snippet row(r: ConnectorReport)}
  {@const mailbox = data.gmail.find((a) => r.key === `gmail:${a.id}`)}
  <li class="cn-row cn-st-{r.status}" id={r.key.replace(':', '-')}>
    <span class="cn-dot" aria-hidden="true"></span>
    <div class="cn-main">
      <div class="cn-top">
        <span class="cn-label">{r.label}</span>
        <span class="cn-status">{STATUS_TEXT[r.status]}</span>
        <span class="cn-group">{r.group}{#if !r.live}, read from stored data{/if}</span>
      </div>
      <p class="cn-detail">{r.detail}</p>
      {#if r.impact && r.status !== 'ok'}<p class="cn-impact">{r.impact}</p>{/if}
      {#if r.fixHint}<p class="cn-hint">→ {r.fixHint}</p>{/if}
      {#if results[r.key]}
        <p class="cn-result" class:cn-result-bad={!results[r.key].ok}>
          {results[r.key].ok ? '✓' : '✗'} {results[r.key].text}
        </p>
      {/if}
      {#if mailbox}
        <details class="cn-more"><summary>What it reads, and disconnecting</summary><GmailDetail account={mailbox} /></details>
      {:else if r.key === 'whoop' && r.status !== 'unconfigured'}
        <details class="cn-more" bind:open={whoopOpen}>
          <summary>Fetch older days</summary><WhoopDetail job={data.backfill} />
        </details>
      {/if}
    </div>
    <div class="cn-act">
      <div class="cn-btns">
        {#each r.actions ?? [] as a (a.target + a.label)}
          {#if a.kind === 'link'}
            <a
              class="cn-fix"
              class:cn-primary={a.primary}
              href={a.target}
              data-sveltekit-reload={a.target.startsWith('/api/') ? '' : undefined}
            >
              {a.label}
            </a>
          {:else}
            <form method="POST" action="?/{a.target}" use:enhance={runAction(r.key)}>
              <input type="hidden" name="key" value={r.key} />
              {#each Object.entries(actionFields(r, a)) as [name, value] (name)}
                <input type="hidden" {name} {value} />
              {/each}
              <button class="cn-fix" class:cn-primary={a.primary} disabled={busyKey === r.key}>
                {busyKey === r.key ? (a.busyLabel ?? 'Working…') : a.label}
              </button>
            </form>
          {/if}
        {/each}
        {#if !r.actions?.length && r.fixUrl}
          <a class="cn-fix" href={r.fixUrl}>{r.status === 'broken' ? 'Fix' : 'Open'}</a>
        {/if}
      </div>
      <span class="cn-ms">{when(r.checkedAt)} · {r.ms}ms</span>
    </div>
  </li>
{/snippet}

<PageWrap>
  {#snippet head()}
    <PageHeader
      title="Status"
      sub="Every account and service, asked just now whether it works."
    />
  {/snippet}

  {#if data.connected}<div class="banner banner-success">Connected {data.connected}.</div>{/if}
  {#if data.refused}<div class="banner banner-error">It was not connected: {data.refused}</div>{/if}

  <div class="cn-bar">
    <p class="cn-headline" class:cn-bad={headlineTone === 'bad'} class:cn-warn={headlineTone === 'warn'}>
      {headline}
    </p>
    <button class="nm-save-btn" onclick={recheck} disabled={rechecking}>
      {rechecking ? 'Checking…' : 'Check again'}
    </button>
  </div>

  <p class="cn-note">
    Checked when the page opened. The site also checks every 30 minutes. If anything is
    <strong>down</strong> or needs signing in again it tells you on your phone and WhatsApp, then again every
    12 hours until it is fixed. Things that only need a look show here and send nothing.
  </p>

  <section class="nm-sec">
    <div class="nm-sec-hd">
      <span class="sr-label-tight">Accounts</span>
      <span class="cn-sec-note">Things you signed into. These lapse and need reconnecting.</span>
      <a class="cn-add" href="/api/gmail/connect" data-sveltekit-reload>Add a Gmail account</a>
    </div>
    <ul class="cn-list">
      {#each data.accounts as r (r.key)}{@render row(r)}{/each}
    </ul>
  </section>

  <section class="nm-sec">
    <div class="nm-sec-hd">
      <span class="sr-label-tight">Services &amp; keys</span>
      <span class="cn-sec-note">Fixed by changing a setting or a key, not by signing in again.</span>
    </div>
    <ul class="cn-list">
      {#each data.services as r (r.key)}{@render row(r)}{/each}
    </ul>
  </section>
</PageWrap>

<style>
  .cn-bar { display: flex; align-items: baseline; justify-content: space-between; gap: 12px; flex-wrap: wrap; margin-bottom: 8px; }
  .cn-headline { margin: 0; font-family: var(--font-display); font-weight: var(--font-display-weight); letter-spacing: var(--tracking-display); font-size: var(--fs-display-xs); color: var(--success); }
  .cn-headline.cn-warn { color: var(--warn); }
  .cn-headline.cn-bad { color: var(--error); }
  .cn-note { margin: 0 0 20px; font-size: var(--fs-body-sm); color: var(--text-muted); }
  .cn-sec-note { font-size: var(--fs-label); color: var(--text-muted); margin-left: 10px; }

  .cn-list { list-style: none; margin: 0; padding: 0; display: flex; flex-direction: column; }
  .cn-row {
    display: grid; grid-template-columns: 10px 1fr auto; gap: 10px; align-items: start;
    padding: 10px 0; border-bottom: 1px solid var(--divider, var(--card-border));
  }
  .cn-dot { width: 7px; height: 7px; border-radius: 100px; background: currentColor; margin-top: 6px; }
  .cn-main { min-width: 0; }
  .cn-top { display: flex; align-items: baseline; gap: 8px; flex-wrap: wrap; }
  .cn-label { font-size: var(--fs-body-sm); font-weight: 600; color: var(--text-primary); }
  /* The state is the one pill on the row; the kind of thing it is stays quiet words beside it. */
  .cn-status { font-family: var(--font-mono); font-size: var(--fs-label-xs); text-transform: var(--case-label); letter-spacing: var(--tracking-chip); padding: 1px 8px; border: 1px solid currentColor; border-radius: var(--radius-pill); }
  .cn-group { font-size: var(--fs-label); color: var(--text-muted); }
  .cn-detail { margin: 4px 0 0; font-size: var(--fs-label); color: var(--text-muted); overflow-wrap: anywhere; }
  .cn-impact { margin: 3px 0 0; font-size: var(--fs-label); color: var(--text-muted); }
  .cn-hint { margin: 3px 0 0; font-size: var(--fs-label); color: var(--accent-text); overflow-wrap: anywhere; }
  .cn-result { margin: 6px 0 0; font-family: var(--font-mono); font-size: var(--fs-label-xs); color: var(--success); overflow-wrap: anywhere; }
  .cn-result-bad { color: var(--error); }

  .cn-add { margin-left: auto; font-size: var(--fs-label); color: var(--accent-text); }
  .cn-more { margin-top: 6px; color: var(--text-secondary); }
  .cn-more summary { width: fit-content; font-size: var(--fs-label); color: var(--accent-text); cursor: pointer; }

  .cn-act { display: flex; flex-direction: column; align-items: flex-end; gap: 4px; flex-shrink: 0; }
  .cn-btns { display: flex; align-items: center; gap: 6px; flex-wrap: wrap; justify-content: flex-end; }
  .cn-fix {
    font-family: var(--font-mono); font-size: var(--fs-label-xs); text-transform: uppercase; letter-spacing: 0.08em;
    padding: 4px 10px; border: 1px solid currentColor; text-decoration: none;
    background: transparent; color: inherit; cursor: pointer; white-space: nowrap;
  }
  .cn-fix:hover:not(:disabled) { background: var(--surface-overlay); }
  .cn-fix:disabled { opacity: 0.5; cursor: default; }
  .cn-primary { font-weight: 600; }
  .cn-ms { font-family: var(--font-mono); font-size: var(--fs-label-xs); color: var(--text-ghost); }

  .cn-st-ok { color: var(--success); }
  .cn-st-degraded { color: var(--warn); }
  .cn-st-broken { color: var(--error); }
  .cn-st-unconfigured { color: var(--text-ghost); }
  .cn-st-dormant { color: var(--text-ghost); }

  @media (max-width: 620px) {
    .cn-row { grid-template-columns: 10px 1fr; }
    .cn-act { grid-column: 2; align-items: flex-start; flex-direction: row; gap: 10px; }
  }
</style>
