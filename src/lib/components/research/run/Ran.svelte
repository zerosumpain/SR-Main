<script lang="ts">
  // What it did, what it spent against what it may, its settings and delete.
  // The answer is on the first view; all the machinery is here, last.
  import { untrack } from 'svelte';
  import { goto } from '$app/navigation';
  import { ago, duration, fullDate } from '$lib/research/words/run';
  import { send } from './send';
  import type { ViewProps } from './view';

  let { run, owner, refresh, page, live }: ViewProps = $props();

  const steps = $derived([...run.steps].reverse());
  const searches = $derived(live?.leads.length ? live.leads : run.leads);
  const SEARCH: Record<string, string> = { queued: 'Waiting', running: 'Searching now', done: 'Searched', complete: 'Searched', rejected: 'Put aside', pruned: 'Put aside', skipped: 'Not done', failed: 'Did not work' };
  const elapsed = $derived(run.elapsedMs);
  const stopping = $derived(run.now === 'Stopping');

  // ——— money ———
  interface Spend {
    llm: { calls: number; pricedCalls: number; tokensInput: number; tokensOutput: number; costUsd: number; byModel: Array<{ model: string | null; calls: number; costUsd: number }> };
    tavily: { searches: number; extracts: number; credits: number };
    account: { plan: string | null; used: number; limit: number | null } | null;
  }
  let spend = $state.raw<Spend | null>(null);
  let spendError = $state('');
  async function readSpend() {
    const sent = await send(`/api/research/${run.id}/spend?account=1`);
    if (sent.ok) spend = sent.data as Spend;
    spendError = sent.ok ? '' : sent.error;
  }
  // Read again whenever the run has been.
  $effect(() => {
    void run;
    untrack(() => void readSpend());
  });
  $effect(() => {
    if (!(run.engine === 'classic' && run.live)) return;
    const t = setInterval(readSpend, 6_000);
    return () => clearInterval(t);
  });
  const money = (usd: number) => (usd === 0 ? '$0.00' : `$${usd.toFixed(usd < 1 ? 4 : 2)}`);
  const number = (n: number) => n.toLocaleString('en-GB');

  const meters = $derived.by(() => {
    const l = run.limits;
    if (!l) return [];
    return [
      { label: 'Paid searches', used: run.used.paidSearches ?? 0, of: l.paidPerRun },
      { label: 'Paid searches today', used: run.used.paidToday ?? 0, of: l.paidPerDay },
      { label: 'Model calls', used: run.used.modelCalls ?? 0, of: l.modelCallsPerRun },
      { label: 'Model calls today', used: run.used.modelToday ?? 0, of: l.modelCallsPerDay },
      { label: 'Pages', used: run.used.documents, of: l.maxDocuments },
      { label: 'Rounds', used: run.used.rounds, of: l.maxRounds },
    ];
  });

  // ——— settings ———
  const LIMITS = [
    ['paidPerRun', 'Paid searches in all'],
    ['paidPerDay', 'Paid searches a day'],
    ['modelCallsPerRun', 'Model calls in all'],
    ['modelCallsPerDay', 'Model calls a day'],
    ['maxDocuments', 'Pages at most'],
    ['maxRounds', 'Rounds at most'],
  ] as const;
  const EVERY = [1, 6, 12, 24, 48, 168, 336];
  const everyWords = (h: number) => (h === 1 ? 'Every hour' : h === 24 ? 'Once a day' : h === 168 ? 'Once a week' : h % 24 === 0 ? `Every ${h / 24} days` : `Every ${h} hours`);
  const standing = $derived(run.mode === 'standing');
  const every = $derived(run.cadenceHours && !EVERY.includes(run.cadenceHours) ? [...EVERY, run.cadenceHours].sort((a, b) => a - b) : EVERY);

  let busy = $state('');
  let saved = $state('');
  let failed = $state<{ key: string; text: string } | null>(null);

  type Settings = Record<'topic' | 'cadenceHours' | 'endsAt' | (typeof LIMITS)[number][0], string>;
  const stored = $derived<Settings>({
    topic: run.topic,
    cadenceHours: String(run.cadenceHours ?? 24),
    endsAt: run.endsAt?.slice(0, 10) ?? '',
    ...(Object.fromEntries(LIMITS.map(([k]) => [k, String(run.limits?.[k] ?? '')])) as Record<(typeof LIMITS)[number][0], string>),
  });
  // A live run is read again every few seconds: once typed in, the form keeps its own copy until it is saved.
  let edited = $state.raw<Settings | null>(null);
  const shown = $derived(edited ?? stored);
  const edit = (key: keyof Settings) => (e: { currentTarget: HTMLInputElement | HTMLSelectElement }) => {
    edited = { ...shown, [key]: e.currentTarget.value };
    saved = '';
  };

  async function save(e: SubmitEvent) {
    e.preventDefault();
    const mine = edited;
    const asked = shown;
    const body: Record<string, unknown> = { topic: asked.topic };
    saved = '';
    failed = null;
    if (run.engine === 'steps' && owner) {
      const blank = LIMITS.find(([k]) => !asked[k].trim());
      if (blank) return void (failed = { key: 'save', text: `Give a number for “${blank[1]}”.` });
      if (standing && stored.endsAt && !asked.endsAt) return void (failed = { key: 'save', text: 'Give a date for “Keeps looking until”.' });
      body.limits = Object.fromEntries(LIMITS.map(([k]) => [k, Number(asked[k])]));
      if (standing) {
        body.cadenceHours = Number(asked.cadenceHours);
        if (asked.endsAt !== stored.endsAt) body.endsAt = asked.endsAt;
      }
    }
    busy = 'save';
    const sent = await send(`/api/research/${run.id}`, 'PATCH', body);
    if (sent.ok) {
      const kept = sent.data as { limits?: Record<string, number>; endsAt?: string | null };
      const moved = body.limits ? LIMITS.filter(([k]) => kept.limits?.[k] !== Number(asked[k])).map(([k, label]) => `${label} is ${number(kept.limits?.[k] ?? 0)}`) : [];
      if (body.endsAt && kept.endsAt?.slice(0, 10) !== body.endsAt) moved.push(`Keeps looking until ${dayWords(kept.endsAt)}`);
      await refresh();
      // Anything typed while it was being saved stays.
      if (edited === mine) edited = null;
      saved = moved.length ? `Saved, with what you asked for moved to the nearest allowed. ${moved.join('. ')}.` : 'Saved.';
    } else failed = { key: 'save', text: sent.error };
    busy = '';
  }
  const dayWords = (iso?: string | null) => (iso ? new Date(iso).toLocaleDateString('en-GB', { day: 'numeric', month: 'long', year: 'numeric' }) : 'no set date');

  let sure = $state(false);
  async function remove() {
    busy = 'delete';
    failed = null;
    const sent = await send(`/api/research/${run.id}`, 'DELETE');
    if (sent.ok) await goto('/research');
    else failed = { key: 'delete', text: sent.error };
    busy = '';
  }
</script>

<h2 tabindex="-1">How it ran</h2>
<p>
  Started <span title={fullDate(run.createdAt)}>{ago(run.createdAt)}</span>{#if run.completedAt}, finished <span title={fullDate(run.completedAt)}>{ago(run.completedAt)}</span>{/if}.
  {#if elapsed}{run.live ? 'So far' : 'It took'} {duration(elapsed)}.{/if}
  {#if page?.scopeLabel}{page.scopeLabel}.{/if}
  {#if run.nextRoundAt && run.status === 'resting'}<span title={fullDate(run.nextRoundAt)}>Next look {new Date(run.nextRoundAt).toLocaleDateString('en-GB', { weekday: 'long', day: 'numeric', month: 'long' })}.</span>{/if}
</p>
{#if stopping}<p class="box" role="status">Stopping. It is still finishing what it was doing, then writes one last answer.</p>{/if}
{#if run.error}<p class="box">{run.error}</p>{/if}
{#if run.driveFolder}
  <p>Its material is kept in Drive, in <a href="/drive?path={encodeURIComponent(run.driveFolder)}" data-sveltekit-reload>{run.driveFolder}</a></p>
{:else if run.driveFolderGone}
  <p>The folder its material was kept in is no longer in Drive.</p>
{/if}

<div class="pair">
  <section aria-labelledby="did-h">
    <h3 id="did-h">What it did</h3>
    {#if steps.length}
      <ul class="rows" aria-live="polite">
        {#each steps as s, i (i)}
          <li>
            <span>{s.note}{s.status === 'failed' ? ' (did not work)' : s.status === 'running' ? ' (happening now)' : ''}</span>
            {#if s.at}<time class="when" datetime={s.at} title={fullDate(s.at)}>{ago(s.at)}</time>{/if}
          </li>
        {/each}
      </ul>
    {:else if live?.log.length}
      <ul class="rows" aria-live="polite">{#each live.log as line, i (i)}<li><span>{line}</span></li>{/each}</ul>
    {:else if !searches.length}
      <p class="quiet">{run.live ? 'Each thing it does is noted here.' : 'No notes were kept for this run.'}</p>
    {/if}
    {#if searches.length}
      <details open={!steps.length}>
        <summary>Searches ({searches.length})</summary>
        <ul class="rows">
          {#each searches as l (l.id)}
            <li><span>{l.query}</span><span class="when">{SEARCH[l.status] ?? l.status}{l.reason ? `. ${l.reason}` : ''}</span></li>
          {/each}
        </ul>
      </details>
    {/if}
    {#if live?.reasoning}
      <details>
        <summary>The model’s own working</summary>
        <pre>{live.reasoning}</pre>
      </details>
    {/if}
  </section>

  <section aria-labelledby="spent-h">
    <h3 id="spent-h">What it has used</h3>
    {#if meters.length}
      <ul class="meters">
        {#each meters as m (m.label)}
          <li>
            <span>{m.label}</span><span class="when">{number(m.used)} of {number(m.of)}</span>
            <span class="track" aria-hidden="true"><i style:width="{m.of ? Math.min(100, (m.used / m.of) * 100) : 0}%"></i></span>
          </li>
        {/each}
      </ul>
    {/if}
    {#if spend}
      <p>
        {money(spend.llm.costUsd)} spent on models over {number(spend.llm.calls)} calls{#if spend.llm.calls > spend.llm.pricedCalls}, {number(spend.llm.calls - spend.llm.pricedCalls)} of them on a subscription with no price{/if}.
        {number(spend.llm.tokensInput)} tokens in and {number(spend.llm.tokensOutput)} out.
      </p>
      <p>{number(spend.tavily.searches)} paid searches and {number(spend.tavily.extracts)} paid page reads, {number(spend.tavily.credits)} search credits.</p>
      {#if spend.account}
        <p>
          The search account has used {number(spend.account.used)}{spend.account.limit ? ` of ${number(spend.account.limit)}` : ''} credits this month.
          {#if spend.account.limit && spend.account.used / spend.account.limit >= 0.8}There may not be room for another long run.{/if}
          <a href="/admin/ops/tavily">See what is using it</a>
        </p>
      {/if}
      {#if spend.llm.byModel.length}
        <ul class="rows">
          {#each spend.llm.byModel as m (m.model)}<li><span>{m.model}</span><span class="when">{money(m.costUsd)}, {number(m.calls)} calls</span></li>{/each}
        </ul>
      {/if}
    {:else if spendError}
      <p class="err" role="alert">{spendError}</p>
    {:else}
      <p class="quiet">Reading what it has cost.</p>
    {/if}
  </section>
</div>

{#if page?.canWrite}
  <section aria-labelledby="set-h">
    <h3 id="set-h">Settings</h3>
    <form onsubmit={save}>
      <label class="wide">The question<input name="topic" value={shown.topic} oninput={edit('topic')} required maxlength="600" /></label>
      {#if run.engine === 'steps' && owner}
        {#if standing}
          <label>How often it looks
            <select name="cadenceHours" value={shown.cadenceHours} onchange={edit('cadenceHours')}>{#each every as h (h)}<option value={String(h)}>{everyWords(h)}</option>{/each}</select>
          </label>
          <label>Keeps looking until<input type="date" name="endsAt" value={shown.endsAt} oninput={edit('endsAt')} /></label>
        {/if}
        {#each LIMITS as [key, label] (key)}
          <label>{label}<input type="number" name={key} min="0" value={shown[key]} oninput={edit(key)} /></label>
        {/each}
      {/if}
      <p class="wide">
        <button type="submit" class="btn" disabled={!!busy}>{busy === 'save' ? 'Saving' : 'Save settings'}</button>
        <span role="status">{saved}</span>
        {#if failed?.key === 'save'}<span class="err" role="alert">{failed.text}</span>{/if}
      </p>
    </form>
    <div class="gone">
      {#if sure}
        <p>Delete this research, its answer and its findings? This cannot be undone.</p>
        <button type="button" class="btn" disabled={!!busy} onclick={remove}>{busy === 'delete' ? 'Deleting' : 'Delete it'}</button>
        <button type="button" class="btn" onclick={() => (sure = false)}>Keep it</button>
      {:else}
        <button type="button" class="btn" onclick={() => (sure = true)}>Delete this research</button>
      {/if}
      {#if failed?.key === 'delete'}<p class="err" role="alert">{failed.text}</p>{/if}
    </div>
  </section>
{/if}

<style>
  h2 { margin: 0 0 16px; font-family: var(--font-display); font-weight: var(--font-display-weight); font-size: var(--fs-title-section); letter-spacing: var(--tracking-heading); line-height: var(--lh-title); }
  h2:focus { outline: none; }
  h3 { margin: 0 0 10px; font-family: var(--font-display); font-weight: var(--font-display-weight); font-size: var(--fs-num-md); letter-spacing: -0.04em; }
  p { margin: 0 0 10px; font-size: var(--fs-body-sm); line-height: 1.5; }
  ul { margin: 0; padding: 0; list-style: none; }
  .box { padding: 12px 16px; border: 1px solid var(--line-strong); border-radius: var(--radius-card); }
  section { min-width: 0; margin-top: 28px; }
  .pair { display: grid; grid-template-columns: repeat(auto-fit, minmax(min(100%, 340px), 1fr)); gap: 0 32px; align-items: start; }
  .rows li { display: flex; flex-wrap: wrap; justify-content: space-between; gap: 2px 14px; padding: 8px 0; border-top: 1px solid var(--line-hair); font-size: var(--fs-body-sm); line-height: 1.45; overflow-wrap: anywhere; }
  .rows li > span:first-child { flex: 1 1 220px; min-width: 0; }
  .when { font-family: var(--font-mono); font-size: var(--fs-label-xs); color: var(--text-secondary); }
  .meters { margin-bottom: 14px; }
  .meters li { display: grid; grid-template-columns: minmax(0, 1fr) auto; gap: 4px 10px; padding: 6px 0; font-size: var(--fs-body-sm); }
  .track { grid-column: 1 / -1; height: 8px; border: 1px solid var(--line-strong); }
  .track i { display: block; height: 100%; background: var(--text-primary); }
  summary { min-height: 44px; display: flex; align-items: center; cursor: pointer; font-size: var(--fs-body-sm); }
  summary:focus-visible, a:focus-visible { outline: 2px solid var(--accent); outline-offset: 2px; }
  pre { max-height: 300px; overflow: auto; white-space: pre-wrap; overflow-wrap: anywhere; font-family: var(--font-mono); font-size: var(--fs-label); }
  a { display: inline-flex; align-items: center; min-height: 44px; color: var(--text-primary); text-decoration: underline; overflow-wrap: anywhere; }
  .quiet { color: var(--text-secondary); }
  .err { color: var(--error); }
  form { display: grid; grid-template-columns: repeat(auto-fill, minmax(min(100%, 200px), 1fr)); gap: 12px; }
  label { display: grid; gap: 4px; align-content: end; font-size: var(--fs-body-sm); font-weight: 600; }
  .wide { grid-column: 1 / -1; }
  input, select { box-sizing: border-box; width: 100%; min-width: 0; min-height: 44px; padding: 6px 10px; border: 1px solid var(--line-strong); border-radius: var(--radius-field); background: var(--bg); color: var(--text-primary); font: inherit; font-weight: 400; font-size: max(16px, var(--fs-body-sm)); }
  .btn { min-height: 44px; }
  .gone { display: flex; flex-wrap: wrap; align-items: center; gap: 8px; margin-top: 20px; padding-top: 16px; border-top: 1px solid var(--line-strong); }
  .gone p { flex: 1 1 100%; }
</style>
