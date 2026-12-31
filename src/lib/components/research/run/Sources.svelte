<script lang="ts">
  import { SvelteSet } from 'svelte/reactivity';
  import { SOURCE_FILTERS, ago, fullDate, pickSources, readInput, unreadable, type SourceFilter } from '$lib/research/words/run';
  import { send } from './send';
  import type { ViewProps } from './view';

  let { run, owner, refresh, openSource, page }: ViewProps = $props();

  let text = $state('');
  let filter = $state<SourceFilter>('all');
  let listed = $state(20);
  const picked = $derived(pickSources(run.sources, run.findings, filter, text));
  const rows = $derived(picked.slice(0, listed));
  const taken = $derived.by(() => {
    const out = new Map<string, string>();
    for (const f of run.findings) {
      if (f.dismissed) continue;
      for (const e of f.evidence) if (!out.has(e.sourceId)) out.set(e.sourceId, `“${e.quote}”`);
      if (!out.has(f.sourceId)) out.set(f.sourceId, f.content);
    }
    return out;
  });
  const watches = $derived(run.watches.filter((w) => w.status !== 'ended'));
  const bySource = $derived(new Map(run.sources.map((s) => [s.url, s])));

  const driveOk = $derived(owner && !!page?.ownRun);
  const keptNow = new SvelteSet<string>();
  const inDrive = (id: string, file: string | null) => !!file || keptNow.has(id) || !!page?.savedSourceIds.includes(id);

  let busy = $state('');
  let failed = $state<{ key: string; text: string } | null>(null);
  let done = $state<{ key: string; text: string } | null>(null);
  const tellNow = new SvelteSet<string>();

  async function act(key: string, url: string, body: unknown, said: (data: Record<string, any>) => string) {
    busy = key;
    failed = done = null;
    const sent = await send(url, 'POST', body);
    if (sent.ok) {
      done = { key, text: said(sent.data) };
      await refresh();
    } else failed = { key, text: sent.error };
    busy = '';
    return sent;
  }

  async function keep(key: string, ids?: string[]) {
    const sent = await act(key, `/api/research/${run.id}/to-drive`, { sourceIds: ids }, (d) =>
      d.failed ? `${d.saved} saved, ${d.failed} could not be saved.` : d.saved ? `Saved to Drive in ${d.folder}.` : 'Already in Drive.',
    );
    if (sent.ok) for (const r of ids ?? []) if (!sent.data.failed) keptNow.add(r);
  }

  const source = (id: string) => `/api/research/${run.id}/sources/${id}`;
  const watch = (id: string) => act(id, source(id), { action: 'watch', important: tellNow.has(id) }, () => (tellNow.has(id) ? 'Watching. You will be told at once if it changes.' : 'Watching it for changes.'));
  const unwatch = (key: string, id: string) => act(key, source(id), { action: 'unwatch' }, () => 'No longer watched.');

  let adding = $state('');
  async function add(e: SubmitEvent) {
    e.preventDefault();
    const read = readInput(adding);
    if (read.question || !(read.urls.length + read.driveFileIds.length)) {
      failed = { key: 'add', text: 'Paste web addresses starting http, or the address of a file in Drive.' };
      done = null;
      return;
    }
    const sent = await act('add', `/api/research/${run.id}/links`, { urls: read.urls, driveFileIds: read.driveFileIds }, (d) => `${d.added} added to read${d.already ? `, ${d.already} already here` : ''}.`);
    if (sent.ok) adding = '';
  }

  const original = (url: string) => (url.startsWith('drive:') ? (owner ? `/drive?file=${encodeURIComponent(url.slice(6))}` : null) : /^https?:/i.test(url) ? url : null);
  const stateOf = (s: (typeof run.sources)[number]) => (unreadable(s) ? 'Could not be read' : s.readState === 'found' && run.engine === 'steps' ? 'Not read yet' : s.findings ? `${s.findings} ${s.findings === 1 ? 'finding' : 'findings'}` : 'Nothing taken from it');
</script>

{#snippet answer(key: string)}
  {#if done?.key === key}<span class="quiet" role="status">{done.text}</span>{/if}
  {#if failed?.key === key}<span class="err" role="alert">{failed.text}</span>{/if}
{/snippet}

<h2 tabindex="-1">Sources</h2>

{#if run.driveFolder}
  <p class="quiet">Kept in Drive, in <a class="folder" href="/drive?path={encodeURIComponent(run.driveFolder)}" data-sveltekit-reload>{run.driveFolder}</a></p>
{:else if run.driveFolderGone}
  <p class="quiet">The folder its pages were kept in is no longer in Drive.</p>
{/if}

{#if watches.length}
  <section aria-labelledby="watched-h">
    <h3 id="watched-h">Watched pages</h3>
    <ul class="watched">
      {#each watches as w (w.id)}
        {@const s = bySource.get(w.url)}
        <li>
          <strong>{w.title}</strong>
          <span class="quiet">
            {#if w.lastCheckedAt}<span title={fullDate(w.lastCheckedAt)}>Looked {ago(w.lastCheckedAt)}.</span>{:else}Not looked at yet.{/if}
            {#if w.lastChangedAt}<span title={fullDate(w.lastChangedAt)}> Changed {ago(w.lastChangedAt)}.</span>{:else} No change seen.{/if}
            {#if w.important} You are told at once.{/if}
          </span>
          {#if w.error}<span class="err">{w.error}</span>{/if}
          {#if owner && s && page?.canWrite}
            <button type="button" class="link" disabled={!!busy} onclick={() => unwatch(w.id, s.id)}>Stop watching<span class="sr-only">: {w.title}</span></button>
          {/if}
          {@render answer(w.id)}
        </li>
      {/each}
    </ul>
  </section>
{/if}

{#if run.sources.length}
  <div class="bar">
    <label>
      <span class="sr-only">Filter by text</span>
      <input type="search" bind:value={text} placeholder="Filter by title or publisher" />
    </label>
    <div class="chips" role="group" aria-label="Show">
      {#each SOURCE_FILTERS as f (f.id)}
        <button type="button" class="chip" aria-pressed={filter === f.id} onclick={() => ((filter = f.id), (listed = 20))}>{f.label}</button>
      {/each}
    </div>
  </div>
  <p class="quiet" role="status">{picked.length} of {run.sources.length} {run.sources.length === 1 ? 'page' : 'pages'}</p>
  <ul class="list">
    {#each rows as s (s.id)}
      {@const file = s.url.startsWith('drive:')}
      {@const href = file && s.driveGone ? null : original(s.url)}
      <li id="s-{s.number}">
        <span class="no">{s.number}</span>
        <div class="what">
          <p class="title">
            {#if s.isNew}<strong class="flag">New</strong>{/if}
            <button type="button" class="link name" onclick={() => openSource(s.number)}>{s.title}</button>
          </p>
          <p class="meta">
            <span>{s.url.startsWith('drive:') ? 'Your file' : (s.publisher ?? 'Unknown publisher')}</span>
            {#if s.publishedAt}<span title={fullDate(s.publishedAt)}>Published {new Date(s.publishedAt).toLocaleDateString('en-GB', { day: 'numeric', month: 'short', year: 'numeric' })}</span>
            {:else if s.fetchedAt}<span title={fullDate(s.fetchedAt)}>Found {ago(s.fetchedAt)}</span>{/if}
            <span>{stateOf(s)}</span>
          </p>
          {#if taken.get(s.id)}<p class="taken">{taken.get(s.id)}</p>{/if}
          {#if s.driveGone}<p class="gone">{file ? 'This file is no longer in Drive.' : 'Its copy in Drive has been deleted.'}</p>{/if}
          <p class="acts">
            {#if href}<a {href} target="_blank" rel="noopener noreferrer">{file ? 'Open the file in Drive' : 'Open the original'}<span class="sr-only">: {s.title}</span></a>{/if}
            <button type="button" class="link" onclick={() => openSource(s.number)}>{s.hasText && owner ? 'Read the kept text' : 'What was taken'}<span class="sr-only">: {s.title}</span></button>
            {#if owner && !file && s.driveFileId}
              <a href="/drive?file={encodeURIComponent(s.driveFileId)}" data-sveltekit-reload>Open the copy in Drive<span class="sr-only">: {s.title}</span></a>
            {:else if driveOk && !file}
              {#if !s.driveGone && inDrive(s.id, s.driveFileId)}<span class="quiet">In Drive</span>
              {:else}<button type="button" class="link" disabled={!!busy} onclick={() => keep(s.id, [s.id])}>{busy === s.id ? 'Saving' : 'Keep in Drive'}<span class="sr-only">: {s.title}</span></button>{/if}
            {/if}
            {#if owner && page?.canWrite && !s.url.startsWith('drive:')}
              {#if s.watched}
                <button type="button" class="link" disabled={!!busy} onclick={() => unwatch(s.id, s.id)}>Stop watching<span class="sr-only">: {s.title}</span></button>
              {:else}
                <button type="button" class="link" disabled={!!busy} onclick={() => watch(s.id)}>Watch for changes<span class="sr-only">: {s.title}</span></button>
                <label class="tell"><input type="checkbox" checked={tellNow.has(s.id)} onchange={(e) => (e.currentTarget.checked ? tellNow.add(s.id) : tellNow.delete(s.id))} /> Tell me at once<span class="sr-only">: {s.title}</span></label>
              {/if}
            {/if}
          </p>
          {@render answer(s.id)}
        </div>
      </li>
    {/each}
  </ul>
  {#if picked.length > listed}<button type="button" class="btn" onclick={() => (listed += 40)}>Show {Math.min(40, picked.length - listed)} more</button>{/if}
  {#if driveOk}
    <p class="all">
      <button type="button" class="btn" disabled={!!busy} onclick={() => keep('all')}>{busy === 'all' ? 'Saving' : 'Keep the pages it used in Drive'}</button>
      {@render answer('all')}
    </p>
  {/if}
{:else}
  <div class="empty"><p>{run.live ? 'No pages yet. They are listed here as they are found.' : 'This run read no pages.'}</p></div>
{/if}

{#if owner && page?.canWrite}
  <form onsubmit={add}>
    <label for="add-pages">Add pages or Drive files to read</label>
    <p class="quiet">{run.engine === 'steps' ? 'One or more web addresses, or a file’s address from Drive.' : 'A quick run cannot be added to. Ask a follow-up to start a new one.'}</p>
    <textarea id="add-pages" rows="2" bind:value={adding}></textarea>
    <button type="submit" class="btn" disabled={!adding.trim() || !!busy}>{busy === 'add' ? 'Adding' : 'Add'}</button>
    {@render answer('add')}
  </form>
{/if}

<style>
  h2 { margin: 0 0 16px; font-family: var(--font-display); font-weight: var(--font-display-weight); font-size: var(--fs-title-section); letter-spacing: var(--tracking-heading); line-height: var(--lh-title); }
  h2:focus { outline: none; }
  h3 { margin: 0 0 10px; font-family: var(--font-display); font-weight: var(--font-display-weight); font-size: var(--fs-num-md); letter-spacing: -0.04em; }
  ul { margin: 0; padding: 0; list-style: none; }
  p { margin: 0 0 6px; font-size: var(--fs-body-sm); line-height: 1.5; }
  section { margin-bottom: 28px; }
  .watched { display: grid; gap: var(--tile-gap); grid-template-columns: repeat(auto-fill, minmax(min(100%, 280px), 1fr)); }
  .watched li { display: flex; flex-direction: column; align-items: flex-start; gap: 4px; min-width: 0; padding: 14px 16px; border: 1px solid var(--line-strong); border-radius: var(--radius-card); font-size: var(--fs-body-sm); overflow-wrap: anywhere; }
  .bar { display: flex; flex-wrap: wrap; gap: 8px 12px; margin-bottom: 10px; }
  .bar > label { flex: 1 1 220px; }
  input[type='search'], textarea { box-sizing: border-box; width: 100%; min-height: 44px; padding: 8px 10px; border: 1px solid var(--line-strong); border-radius: var(--radius-field); background: var(--bg); color: var(--text-primary); font: inherit; font-size: max(16px, var(--fs-body-sm)); }
  .chips { display: flex; flex-wrap: wrap; gap: 6px; }
  .chip { min-height: 44px; padding: 0 14px; border: 1px solid var(--line-strong); border-radius: var(--radius-control); background: none; color: var(--text-primary); font: inherit; font-size: var(--fs-body-sm); cursor: pointer; }
  .chip[aria-pressed='true'] { background: var(--text-primary); color: var(--bg); }
  .list > li { display: grid; grid-template-columns: 34px minmax(0, 1fr); gap: 0 10px; padding: 14px 0; border-top: 1px solid var(--line-strong); overflow-wrap: anywhere; }
  .no { font-family: var(--font-mono); font-size: var(--fs-label); line-height: 2; color: var(--text-secondary); }
  .title { display: flex; flex-wrap: wrap; align-items: baseline; gap: 0 8px; margin: 0; }
  .flag { font-family: var(--font-mono); font-size: var(--fs-label-xs); color: var(--accent-text); }
  .name { font-weight: 700; text-align: left; }
  .meta { display: flex; flex-wrap: wrap; gap: 2px 14px; color: var(--text-secondary); font-size: var(--fs-label); }
  .taken { color: var(--text-primary); }
  .gone { font-weight: 600; }
  .folder { display: inline-flex; align-items: center; min-height: 44px; overflow-wrap: anywhere; }
  .acts { display: flex; flex-wrap: wrap; align-items: center; gap: 0 18px; margin: 0; }
  .acts a, .tell { display: inline-flex; align-items: center; gap: 6px; min-height: 44px; }
  a { color: var(--text-primary); text-decoration: underline; text-underline-offset: 3px; }
  .link { min-height: 44px; min-width: 44px; padding: 0; border: 0; background: none; color: var(--text-primary); font: inherit; font-size: var(--fs-body-sm); text-decoration: underline; text-underline-offset: 3px; cursor: pointer; }
  .link:disabled { opacity: 0.6; cursor: default; }
  .link:focus-visible, a:focus-visible, .chip:focus-visible { outline: 2px solid var(--accent); outline-offset: 2px; }
  .btn { min-height: 44px; }
  .all { margin-top: 14px; }
  .empty { padding: 20px; border: 1px dashed var(--line-strong); border-radius: var(--radius-card); }
  form { display: grid; justify-items: start; gap: 6px; margin-top: 28px; padding: 16px; border: 1px solid var(--line-strong); border-radius: var(--radius-card); }
  form label { font-weight: 600; font-size: var(--fs-body-sm); }
  .quiet { color: var(--text-secondary); }
  .err { color: var(--error); font-size: var(--fs-body-sm); }
  .sr-only { position: absolute; width: 1px; height: 1px; overflow: hidden; clip-path: inset(50%); white-space: nowrap; }
</style>
