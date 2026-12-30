<script lang="ts">
  // The run down the left: how it stands in a sentence, the controls while it is
  // going, its views and one box to take it further.
  import { goto } from '$app/navigation';
  import { readInput } from '$lib/research/words/run';
  import { lookInto, send } from './send';
  import { RUN_VIEWS, type RunViewId, type ViewProps } from './view';

  let { run, owner, go, refresh, page, view }: ViewProps & { view: RunViewId } = $props();

  const counts = $derived<Record<RunViewId, string | null>>({
    answer: null,
    new: run.counts.updates ? `${run.counts.updates} new` : null,
    sources: run.counts.sources ? `${run.counts.sources}${run.counts.newSources ? `, ${run.counts.newSources} new` : ''}` : null,
    connections: run.connections.length ? String(run.connections.length) : null,
    studio: null,
    made: run.artefacts.length ? String(run.artefacts.length) : null,
    ran: null,
  });

  function open(e: MouseEvent, v: RunViewId) {
    if (e.metaKey || e.ctrlKey || e.shiftKey || e.button !== 0) return;
    e.preventDefault();
    go(v);
  }

  const quick = $derived(run.engine === 'classic');
  const stopping = $derived(run.now === 'Stopping');
  /** What a control or the box answered holds only while the run stays as it was then. */
  const standsAt = $derived(`${run.status} ${stopping}`);
  let told = $state.raw<{ by: 'ask' | 'control'; text: string; at: string } | null>(null);
  const note = $derived(told?.at === standsAt ? told : null);

  let typed = $state('');
  let busy = $state('');
  let problem = $state('');
  let box = $state<HTMLTextAreaElement | null>(null);
  // Pages can only be added by the owner; a member's follow-up is a short run of their own.
  const mayAsk = $derived(!!page?.canWrite && (owner || (page.ownRun && quick && !run.live)));
  const asking = $derived(owner ? readInput(typed) : { urls: [], driveFileIds: [], question: typed.trim() });
  const isLink = $derived(asking.urls.length + asking.driveFileIds.length > 0);

  async function submit(e: SubmitEvent) {
    e.preventDefault();
    if (!typed.trim() || busy) return;
    busy = 'ask';
    told = null;
    problem = refusal = '';
    let said = '';
    if (isLink) {
      const sent = await send(`/api/research/${run.id}/links`, 'POST', { urls: asking.urls, driveFileIds: asking.driveFileIds });
      if (sent.ok) {
        const { added = 0, already = 0, started } = sent.data;
        said = `${added} added to read${already ? `, ${already} already here` : ''}${started ? '. It has started another round' : ''}.`;
        typed = '';
        await refresh();
      } else problem = sent.error;
    } else {
      const sent = await lookInto(run, asking.question);
      if (!sent.ok) problem = sent.error;
      else if (sent.href) await goto(sent.href);
      else {
        said = sent.said ?? '';
        typed = '';
        await refresh();
      }
    }
    if (said) told = { by: 'ask', text: said, at: standsAt };
    busy = '';
  }

  let refusal = $state('');
  let confirming = $state(false);
  const canPause = $derived(!quick && !stopping && (run.status === 'working' || run.status === 'resting' || run.status === 'draft'));
  const canResume = $derived(run.status === 'paused' || (quick && (run.status === 'failed' || run.status === 'cancelled')));
  const canStop = $derived(run.live && !stopping);

  async function control(action: 'pause' | 'resume' | 'stop') {
    if (busy) return;
    busy = action;
    confirming = false;
    told = null;
    problem = refusal = '';
    const sent = await send(`/api/research/${run.id}/control`, 'POST', { action });
    await refresh();
    if (sent.ok) told = { by: 'control', text: String(sent.data.note ?? ''), at: standsAt };
    else refusal = sent.error;
    busy = '';
  }

  /** On a phone the box comes after the answer. */
  function jump(e: MouseEvent) {
    e.preventDefault();
    box?.scrollIntoView({ block: 'center' });
    box?.focus({ preventScroll: true });
  }
</script>

<div class="rail-top">
  <p class="say">{run.sentence}</p>
  <p class="now" aria-live="polite">{run.now ?? ''}</p>
  {#if page?.canWrite && (canPause || canResume || canStop)}
    <div class="ctl">
      {#if canPause}<button type="button" class="btn" disabled={!!busy} onclick={() => control('pause')}>{busy === 'pause' ? 'Pausing' : 'Pause'}</button>{/if}
      {#if canResume}<button type="button" class="btn" disabled={!!busy} onclick={() => control('resume')}>{busy === 'resume' ? 'Resuming' : 'Resume'}</button>{/if}
      {#if canStop && !confirming}<button type="button" class="btn" disabled={!!busy} onclick={() => (confirming = true)}>{busy === 'stop' ? 'Stopping' : 'Stop'}</button>{/if}
    </div>
    {#if canStop && confirming}
      <div class="ctl">
        <p>Stop it for good? {quick ? 'It keeps what it has.' : 'It writes one last answer from what it has found.'}</p>
        <button type="button" class="btn" onclick={() => control('stop')}>Stop it</button>
        <button type="button" class="btn" onclick={() => (confirming = false)}>Keep going</button>
      </div>
    {/if}
  {/if}
  <p class="said" aria-live="polite">{note?.by === 'control' ? note.text : ''}</p>
  {#if refusal}<p class="err" role="alert">{refusal}</p>{/if}
  {#if mayAsk}<a class="to-box" href="#ask-box" onclick={jump}>Ask a follow-up</a>{/if}
  <nav aria-label="Views of this research">
    <ul>
      {#each RUN_VIEWS as v (v.id)}
        <li>
          <a href="?view={v.id}" aria-current={view === v.id ? 'page' : undefined} onclick={(e) => open(e, v.id)}>
            <span>{v.label}</span>
            {#if counts[v.id]}<span class="n">{counts[v.id]}</span>{/if}
          </a>
        </li>
      {/each}
    </ul>
  </nav>
</div>

{#if mayAsk}
  <div class="rail-foot">
    <form onsubmit={submit}>
      <label for="ask-box">Ask a follow-up{owner ? ', or paste a link' : ''}</label>
      <textarea id="ask-box" rows="2" bind:this={box} bind:value={typed} onkeydown={(e) => e.key === 'Enter' && !e.shiftKey && (e.preventDefault(), e.currentTarget.form?.requestSubmit())}></textarea>
      <button type="submit" class={view === 'studio' || view === 'made' ? 'btn' : 'cta'} disabled={!typed.trim() || !!busy}>
        {busy === 'ask' ? 'Sending' : isLink ? 'Add to read' : run.engine === 'steps' ? 'Ask' : 'Start a follow-up'}
      </button>
    </form>
    <p class="said" aria-live="polite">{note?.by === 'ask' ? note.text : ''}</p>
    {#if problem}<p class="err" role="alert">{problem}</p>{/if}
  </div>
{/if}

<style>
  .say { margin: 0 0 6px; font-family: var(--font-display); font-weight: var(--font-display-weight); font-size: var(--fs-display-xs); line-height: 1.2; letter-spacing: var(--tracking-display); }
  .now { margin: 0; font-size: var(--fs-body-sm); color: var(--text-secondary); }
  .now:not(:empty) { margin-bottom: 6px; }
  nav ul { margin: 12px 0 0; padding: 0; list-style: none; }
  nav a { display: flex; align-items: center; justify-content: space-between; gap: 10px; min-height: 44px; padding: 4px 12px; border-radius: var(--radius-control); color: var(--text-primary); text-decoration: none; font-weight: 600; font-size: var(--fs-body-sm); }
  nav a:hover span:first-child { text-decoration: underline; text-underline-offset: 3px; }
  a:focus-visible { outline: 2px solid var(--accent); outline-offset: -2px; }
  a[aria-current] { background: var(--text-primary); color: var(--bg); }
  .n { font-family: var(--font-mono); font-weight: 400; font-size: var(--fs-label-xs); }
  form { display: grid; gap: 8px; margin-top: 18px; padding: 14px; border: 1px solid var(--line-strong); border-radius: var(--radius-card); }
  label { font-weight: 600; font-size: var(--fs-body-sm); }
  textarea { box-sizing: border-box; width: 100%; min-width: 0; resize: vertical; padding: 8px 10px; border: 1px solid var(--line-strong); border-radius: var(--radius-field); background: var(--bg); color: var(--text-primary); font: inherit; font-size: max(16px, var(--fs-body-sm)); }
  form button { min-height: 44px; justify-self: start; }
  .ctl { display: flex; flex-wrap: wrap; align-items: center; gap: 8px; margin-top: 12px; }
  .ctl p { flex: 1 1 100%; margin: 0; font-size: var(--fs-body-sm); }
  .ctl button { min-height: 44px; }
  .said, .err { margin: 0; font-size: var(--fs-body-sm); }
  .said:not(:empty), .err { margin-top: 8px; }
  .err { color: var(--error); }

  .to-box { display: none; align-items: center; min-height: 44px; margin-top: 4px; width: fit-content; color: var(--text-primary); font-size: var(--fs-body-sm); text-decoration: underline; text-underline-offset: 3px; }

  @media (max-width: 980px) {
    .to-box { display: inline-flex; }
    nav ul { display: flex; flex-wrap: wrap; gap: 6px; }
    nav a { border: 1px solid var(--line-strong); }
    .rail-top { order: -1; }
    .rail-foot { order: 1; }
    .say { font-size: var(--fs-body-lg); }
  }
</style>
