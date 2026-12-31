<script lang="ts">
  // Findings on the left, ticked into a tray that keeps its order; what to
  // write from them on the right; the draft below. Only the owner writes, so
  // anyone else has the findings and their filters.
  import { onDestroy, onMount, untrack } from 'svelte';
  import { replaceState } from '$app/navigation';
  import { SvelteSet } from 'svelte/reactivity';
  import { recipeFor } from '$lib/research/kinds';
  import { RESEARCH_KINDS } from '$lib/research/types';
  import { STANDINGS, standingLabel, ago, fullDate } from '$lib/research/words/run';
  import { send } from '../run/send';
  import DraftView from './DraftView.svelte';
  import { DRAFT_FORMS, LENGTHS, analyse, move, stateWords, type Found, type Thing } from '$lib/research/words/studio';

  let {
    owner,
    runId,
    runs = [],
    picked: startRuns = [],
    drafts,
    onchange,
  }: {
    owner: boolean;
    /** Set on one run's own page, where only its findings are shown. */
    runId?: string;
    runs?: Array<{ id: string; topic: string; findings: number }>;
    picked?: string[];
    drafts: Thing[];
    onchange: () => void | Promise<void>;
  } = $props();

  const chosenRuns = new SvelteSet<string>(untrack(() => startRuns));
  let kind = $state('');
  let standing = $state('');
  let words = $state('');
  let found = $state.raw<Found[] | null>(null);
  let findFailed = $state('');
  let listed = $state(30);
  let tray = $state.raw<Found[]>([]);
  const ticked = $derived(new Set(tray.map((f) => f.id)));
  const facts = $derived(analyse(tray));

  let asked = 0;
  let timer: ReturnType<typeof setTimeout> | undefined;
  onDestroy(() => clearTimeout(timer));
  async function find() {
    const mine = ++asked;
    const q = new URLSearchParams({ limit: '300' });
    for (const id of runId ? [runId] : chosenRuns) q.append('run', id);
    if (kind) q.set('kind', kind);
    if (standing) q.set('standing', standing);
    if (words.trim()) q.set('q', words.trim());
    const sent = await send(`/api/research/studio/findings?${q}`);
    if (mine !== asked) return;
    if (sent.ok) {
      found = sent.data.findings;
      findFailed = '';
      listed = 30;
    } else findFailed = sent.error;
  }
  $effect(() => {
    void [runId, kind, standing, chosenRuns.size];
    untrack(() => void find());
  });
  const typed = () => {
    clearTimeout(timer);
    timer = setTimeout(() => void find(), 300);
  };

  const tick = (f: Found) => (tray = ticked.has(f.id) ? tray.filter((x) => x.id !== f.id) : [...tray, f]);

  let form = $state<string>('briefing');
  let need = $state('');
  let audience = $state('');
  let length = $state<number>(500);
  let voice = $state(false);
  let busy = $state(false);
  let refused = $state('');
  let draftId = $state<string | null>(null);
  // The open draft is named in the address, so a reload opens it again.
  onMount(() => (draftId = new URLSearchParams(location.search).get('draft')));
  function openIt(id: string) {
    draftId = id;
    const here = new URL(location.href);
    here.searchParams.set('draft', id);
    replaceState(here, {});
  }

  /** With nothing ticked, whole pieces of research are used. */
  const wholeRuns = $derived(tray.length ? [] : runId ? [runId] : [...chosenRuns]);
  const source = $derived(
    tray.length ? `${tray.length} ticked ${tray.length === 1 ? 'finding' : 'findings'}`
    : wholeRuns.length ? (runId ? 'all of this research' : `all of the ${wholeRuns.length} chosen`)
    : '',
  );

  async function write(e: SubmitEvent) {
    e.preventDefault();
    if (busy || !source) return;
    busy = true;
    refused = '';
    const sent = await send('/api/research/studio/drafts', 'POST', {
      form, need, audience: audience || undefined, words: length, voice,
      factIds: tray.map((f) => f.id), sessionIds: wholeRuns,
      title: need.trim() ? `${DRAFT_FORMS.find((f) => f.id === form)!.label}: ${need.trim()}`.slice(0, 160) : undefined,
    });
    if (sent.ok) {
      openIt(sent.data.artefact.id);
      await onchange();
    } else refused = sent.error;
    busy = false;
  }
</script>

{#snippet finding(f: Found)}
  <span>
    {f.content}
    <span class="about">
      <span class:warn={f.standing === 'disputed' || f.standing === 'contradicted'}>{standingLabel(f.standing) ?? 'One source'}</span>
      <span>{f.source.title}</span>
      {#if !runId}<span>{f.topic}</span>{/if}
    </span>
  </span>
{/snippet}

<div class={owner ? 'bench sr-grid' : ''} data-kind={owner ? 'split' : undefined} data-ratio={owner ? 'even' : undefined}>
  <section aria-labelledby="found-h" class="col">
    <h3 id="found-h">Findings</h3>
    <div class="filters">
      <label class="wide">
        <span>Words in the finding</span>
        <input type="search" class="text-input" bind:value={words} oninput={typed} />
      </label>
      <label>
        <span>How sure</span>
        <select class="text-input" bind:value={standing}>
          <option value="">Any</option>
          {#each STANDINGS as s (s.id)}<option value={s.id}>{s.label}</option>{/each}
        </select>
      </label>
      {#if !runId}
        <label>
          <span>Type of research</span>
          <select class="text-input" bind:value={kind}>
            <option value="">Any</option>
            {#each RESEARCH_KINDS as k (k)}<option value={k}>{recipeFor(k).label}</option>{/each}
          </select>
        </label>
      {/if}
    </div>
    {#if !runId && runs.length}
      <details>
        <summary>From {chosenRuns.size ? `${chosenRuns.size} chosen` : 'all your research'}</summary>
        <div class="runs">
          {#each runs as r (r.id)}
            <label class="pick">
              <input type="checkbox" checked={chosenRuns.has(r.id)} onchange={(e) => (e.currentTarget.checked ? chosenRuns.add(r.id) : chosenRuns.delete(r.id))} />
              <span>{r.topic} <span class="quiet">({r.findings})</span></span>
            </label>
          {/each}
        </div>
      </details>
    {/if}

    {#if findFailed}
      <p class="err" role="alert">{findFailed}</p>
      <button type="button" class="btn" onclick={find}>Try again</button>
    {:else if !found}
      <p role="status">Gathering findings.</p>
    {:else if !found.length}
      <p class="empty">
        {#if words.trim() || standing || kind}No finding matches. Loosen a filter.
        {:else if runId}Findings appear here once this research has them. A quick answer may have none{owner ? '; you can still write from the whole of it' : ''}.
        {:else}Findings from your research appear here. <a href="/research">Ask a question</a>{/if}
      </p>
    {:else}
      <p class="quiet" role="status">{found.length} {found.length === 1 ? 'finding' : 'findings'}{found.length === 300 ? ', the newest 300' : ''}</p>
      <ul class="found">
        {#each found.slice(0, listed) as f (f.id)}
          <li>
            {#if owner}
              <label class="pick"><input type="checkbox" checked={ticked.has(f.id)} onchange={() => tick(f)} />{@render finding(f)}</label>
            {:else}
              <p class="pick plain">{@render finding(f)}</p>
            {/if}
          </li>
        {/each}
      </ul>
      {#if found.length > listed}<button type="button" class="btn" onclick={() => (listed += 50)}>Show {Math.min(50, found.length - listed)} more</button>{/if}
    {/if}
    {#if runId}<p><a href="/research/studio?run={runId}" data-sveltekit-reload>{owner ? 'Add findings from other research' : 'See findings from all your research'}</a></p>{/if}
  </section>

  {#if owner}
    <div class="col">
      <section aria-labelledby="tray-h">
        <h3 id="tray-h">Ticked <span class="quiet" aria-live="polite">{tray.length || ''}</span></h3>
        {#if tray.length}
          <div class="strip" data-ground="pale">
            {#if !runId}
              <div>
                <h4>By research</h4>
                <ul>{#each facts.byRun as r (r.label)}<li><span>{r.label}</span><strong>{r.n}</strong></li>{/each}</ul>
              </div>
            {/if}
            <div>
              <h4>How sure</h4>
              <ul>{#each facts.byStanding as s (s.label)}<li><span>{standingLabel(s.label) ?? s.label}</span><strong>{s.n}</strong></li>{/each}</ul>
            </div>
            <div>
              <h4>By year</h4>
              <ul>
                {#each facts.byYear as y (y.label)}<li><span>{y.label}</span><strong>{y.n}</strong></li>{/each}
                {#if facts.undated}<li><span>No date</span><strong>{facts.undated}</strong></li>{/if}
              </ul>
            </div>
            <div class="against">
              <h4>Where they disagree</h4>
              {#if facts.disagree.length}
                <ul>{#each facts.disagree as f (f.id)}<li><span>{f.content} ({standingLabel(f.standing)?.toLowerCase()})</span></li>{/each}</ul>
              {:else}
                <p>Nothing ticked is disputed.</p>
              {/if}
            </div>
          </div>
          <ol class="tray">
            {#each tray as f, i (f.id)}
              <li>
                <span class="what">{f.content}</span>
                <span class="row">
                  <button type="button" class="link" disabled={i === 0} onclick={() => (tray = move(tray, i, -1))}>Up<span class="sr-only">: {f.content}</span></button>
                  <button type="button" class="link" disabled={i === tray.length - 1} onclick={() => (tray = move(tray, i, 1))}>Down<span class="sr-only">: {f.content}</span></button>
                  <button type="button" class="link" onclick={() => tick(f)}>Take out<span class="sr-only">: {f.content}</span></button>
                </span>
              </li>
            {/each}
          </ol>
        {:else}
          <p class="empty">Tick findings and they gather here, in the order you want them used.{runId ? ' With none ticked, all of this research is used.' : ''}</p>
        {/if}
      </section>

      <section aria-labelledby="need-h">
        <h3 id="need-h">What you need</h3>
        <form onsubmit={write}>
          <label><span>Kind of writing</span>
            <select class="text-input" bind:value={form}>{#each DRAFT_FORMS as f (f.id)}<option value={f.id}>{f.label}</option>{/each}</select>
          </label>
          <label><span>What is it for?</span>
            <textarea class="text-input" rows="2" maxlength="1000" bind:value={need}></textarea>
          </label>
          <label><span>For whom{form === 'summary' ? '' : ' (if it matters)'}</span>
            <input class="text-input" maxlength="300" bind:value={audience} />
          </label>
          <label><span>How long</span>
            <select class="text-input" bind:value={length}>{#each LENGTHS as l (l.words)}<option value={l.words}>{l.label}</option>{/each}</select>
          </label>
          <label class="pick"><input type="checkbox" bind:checked={voice} /><span>In my voice</span></label>
          <button type="submit" class="cta" disabled={busy || !source}>{busy ? 'Asking' : 'Write it'}</button>
          <p class="quiet">{source ? `It will be written from ${source}.` : 'Tick some findings, or choose whole pieces of research, first.'}</p>
          {#if refused}<p class="err" role="alert">{refused}</p>{/if}
        </form>
      </section>
    </div>
  {/if}
</div>

{#if draftId}
  {#key draftId}
    <DraftView id={draftId} {owner} onrevised={async (id) => { openIt(id); await onchange(); }} onchange={() => void onchange()} />
  {/key}
{/if}

{#if drafts.length}
  <section aria-labelledby="drafts-h" class="earlier">
    <h3 id="drafts-h">Drafts so far</h3>
    <ul>
      {#each drafts as d (d.id)}
        <li>
          <button type="button" class="link name" aria-current={d.id === draftId ? 'true' : undefined} onclick={() => openIt(d.id)}>{d.title}</button>
          <span class="quiet">{stateWords(d)} · <span title={fullDate(d.createdAt)}>{ago(d.createdAt)}</span></span>
          {#if d.status === 'failed' && d.error}<span class="err">{d.error}</span>{/if}
        </li>
      {/each}
    </ul>
  </section>
{/if}

<style>
  .bench { gap: 32px; align-items: start; }
  .col { min-width: 0; }
  section + section { margin-top: 28px; }
  h3 { margin: 0 0 12px; font-family: var(--font-display); font-weight: var(--font-display-weight); font-size: var(--fs-num-md); letter-spacing: -0.04em; }
  h4 { margin: 0 0 4px; font-size: var(--fs-body-sm); font-weight: 700; }
  p { margin: 0 0 8px; font-size: var(--fs-body-sm); line-height: 1.5; }
  ul, ol { margin: 0; padding: 0; list-style: none; }
  .filters { display: flex; flex-wrap: wrap; gap: 8px; margin-bottom: 8px; }
  .filters label { flex: 1 1 140px; min-width: 0; }
  .filters .wide { flex-basis: 100%; }
  label > span:first-child { display: block; margin-bottom: 4px; font-size: var(--fs-label); font-weight: 700; }
  input.text-input, select, textarea { box-sizing: border-box; width: 100%; min-height: 44px; font-size: max(16px, var(--fs-body-sm)); }
  .pick { display: flex; gap: 10px; align-items: flex-start; min-height: 44px; padding: 10px 0; font-size: var(--fs-body-sm); line-height: 1.5; cursor: pointer; overflow-wrap: anywhere; }
  .pick input { flex: none; width: 20px; height: 20px; margin: 1px 0 0; accent-color: var(--accent); }
  .plain { cursor: auto; margin: 0; }
  .pick > span { min-width: 0; margin: 0; font-size: inherit; font-weight: 400; }
  .about { display: flex; flex-wrap: wrap; gap: 0 14px; font-size: var(--fs-label); color: var(--text-secondary); }
  .found > li { border-top: 1px solid var(--line-strong); }
  .found { margin-bottom: 10px; }
  .runs { max-height: 300px; overflow-y: auto; border: 1px solid var(--line-strong); padding: 0 10px; margin-bottom: 8px; }
  summary { display: flex; align-items: center; min-height: 44px; cursor: pointer; font-size: var(--fs-body-sm); text-decoration: underline; text-underline-offset: 3px; }
  .strip { display: grid; gap: 14px 20px; grid-template-columns: repeat(auto-fit, minmax(min(100%, 150px), 1fr)); margin-bottom: 10px; padding: 14px 16px; border-radius: var(--radius-card); font-size: var(--fs-label); line-height: 1.45; overflow-wrap: anywhere; }
  .strip li { display: flex; justify-content: space-between; gap: 8px; }
  .strip p { font-size: var(--fs-label); margin: 0; }
  .against { grid-column: 1 / -1; }
  .tray li { padding: 8px 0 0; border-top: 1px solid var(--line-strong); font-size: var(--fs-body-sm); line-height: 1.5; overflow-wrap: anywhere; }
  .row { display: flex; flex-wrap: wrap; gap: 0 18px; }
  .link { min-height: 44px; min-width: 44px; padding: 0; border: 0; background: none; color: var(--text-primary); font: inherit; font-size: var(--fs-body-sm); text-decoration: underline; text-underline-offset: 3px; cursor: pointer; }
  .link:disabled { opacity: 0.45; cursor: default; }
  .link:focus-visible, summary:focus-visible, a:focus-visible { outline: 2px solid var(--accent); outline-offset: 2px; }
  form { display: grid; gap: 10px; justify-items: stretch; }
  form .pick { padding: 4px 0; align-items: center; }
  .cta, .btn { min-height: 44px; justify-self: start; }
  a { display: inline-flex; align-items: center; min-height: 44px; color: var(--text-primary); text-decoration: underline; text-underline-offset: 3px; }
  .earlier { margin-top: 32px; padding-top: 20px; border-top: 1px solid var(--line-strong); }
  .earlier li { display: flex; flex-wrap: wrap; align-items: center; gap: 0 16px; border-top: 1px solid var(--line-hair); font-size: var(--fs-body-sm); overflow-wrap: anywhere; }
  .name { text-align: left; }
  .name[aria-current] { font-weight: 700; }
  .empty { padding: 16px; border: 1px dashed var(--line-strong); border-radius: var(--radius-card); }
  .quiet { color: var(--text-secondary); }
  .warn { color: var(--accent-text); font-weight: 700; }
  .err { color: var(--error); }
  .sr-only { position: absolute; width: 1px; height: 1px; overflow: hidden; clip-path: inset(50%); white-space: nowrap; }
  @media (max-width: 1100px) {
    .bench { grid-template-columns: minmax(0, 1fr); }
  }
</style>
