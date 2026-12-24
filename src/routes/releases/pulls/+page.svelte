<script lang="ts">
  // /releases/pulls — the pull-request desk. Two bands:
  //   A  Waiting      every open PR across the owner's repositories, with merge
  //                   and close, and why merge is not offered when it is not
  //   B  Merged       the last merges, each with a Revert (the rollback)
  //
  // The page only offers; the server decides. Every button posts what the page
  // saw (the head sha) and /api/pull-requests re-reads GitHub before acting.
  import { invalidateAll } from '$app/navigation';
  import PageFrame from '$lib/components/sr/PageFrame.svelte';
  import TitleBand from '$lib/components/sr/TitleBand.svelte';
  import SectionHead from '$lib/components/sr/SectionHead.svelte';
  import Rooms from '$lib/components/releases/hub/Rooms.svelte';

  let { data } = $props();

  let busy = $state<string | null>(null);
  let outcome = $state<{ ok: boolean; text: string; url?: string } | null>(null);
  let repoFilter = $state('all');

  const open = $derived(data.ok ? data.open : []);
  const merged = $derived(data.ok ? data.merged : []);
  const repos = $derived([...new Set(open.map((p) => p.repo))].sort());
  const shown = $derived(repoFilter === 'all' ? open : open.filter((p) => p.repo === repoFilter));
  const readyCount = $derived(open.filter((p) => p.verdict.ready).length);

  const summary = $derived(
    data.ok
      ? [
          { label: 'Open', value: String(open.length), sub: `${repos.length} ${repos.length === 1 ? 'repository' : 'repositories'}` },
          { label: 'Ready', value: String(readyCount), sub: 'green and mergeable', tone: readyCount ? ('lit' as const) : null },
          { label: 'Merged', value: String(merged.length), sub: 'recent, revertable' },
        ]
      : [],
  );

  const short = (repo: string) => repo.split('/')[1] ?? repo;

  function ago(iso: string | null): string {
    if (!iso) return '';
    const mins = Math.round((Date.now() - Date.parse(iso)) / 60000);
    if (mins < 60) return `${Math.max(mins, 1)}m ago`;
    const hours = Math.round(mins / 60);
    if (hours < 48) return `${hours}h ago`;
    return `${Math.round(hours / 24)}d ago`;
  }

  function checkTone(state: string): 'ok' | 'bad' | 'wait' | 'skip' {
    if (state === 'success') return 'ok';
    if (state === 'skipped' || state === 'neutral') return 'skip';
    if (['failure', 'error', 'cancelled', 'timed_out', 'action_required', 'startup_failure'].includes(state)) return 'bad';
    return 'wait';
  }

  async function act(action: 'merge' | 'close' | 'revert', pull: { repo: string; number: number; headSha?: string; title: string; consequence?: string; touchesSchema?: boolean }) {
    const label = `${short(pull.repo)} #${pull.number}`;
    const ask =
      action === 'merge'
        ? `Merge ${label}?\n\n${pull.title}\n\n${pull.consequence}`
        : action === 'close'
          ? `Close ${label} without merging?\n\n${pull.title}`
          : `Roll back ${label}?\n\n${pull.title}\n\nThis opens a pull request that undoes it. Nothing changes until you merge that one.` +
            (pull.touchesSchema ? '\n\nIt touched the database schema: reverting the code does not undo a schema change.' : '');
    if (!confirm(ask)) return;
    busy = `${pull.repo}#${pull.number}`;
    outcome = null;
    try {
      const res = await fetch('/api/pull-requests', {
        method: 'POST',
        headers: { 'content-type': 'application/json' },
        body: JSON.stringify({ action, repo: pull.repo, number: pull.number, sha: pull.headSha }),
      });
      const result = await res.json().catch(() => ({}));
      if (!res.ok || !result.ok) throw new Error(result?.error || result?.message || `HTTP ${res.status}`);
      outcome = { ok: true, text: result.message, url: result.url };
      await invalidateAll();
    } catch (err) {
      outcome = { ok: false, text: err instanceof Error ? err.message : 'failed' };
    } finally {
      busy = null;
    }
  }
</script>

<svelte:head>
  <title>Pull requests · Shipped</title>
  <meta name="robots" content="noindex" />
</svelte:head>

<!-- A WORKBENCH (decision 1): a desk where you merge, close and revert, so
     it opens under the slim title band, with plain kickers and one card per
     pull request. -->
<PageFrame
  type="workbench"
  path="/releases/pulls"
  footer={[
    'strangeramblings.com/releases/pulls · owner only',
    data.ok ? `${open.length} open · ${readyCount} ready · read ${ago(data.fetchedAt)}` : 'GitHub unavailable',
    'Merges squash; reverts open a pull request',
  ]}
>
  {#snippet head()}
    <TitleBand
      kicker="Releases · pull requests"
      title={['Open pull requests,', 'and what merging does']}
      strap="Every open pull request across your repositories. Merge is offered only when checks are green, nothing conflicts and no release is already queued. The server checks all of that again when you press it."
      {summary}
    />
  {/snippet}
  {#snippet nav()}<Rooms here="pulls" />{/snippet}

  <section class="band">
    <div class="inner">
    <SectionHead kicker={`Waiting · ${open.length} open`} title={['On the', 'queue']} />

    {#if outcome}
      <p class="outcome" class:bad={!outcome.ok} role="status">
        {outcome.text}
        {#if outcome.url}<a href={outcome.url} target="_blank" rel="noopener">Open on GitHub ↗</a>{/if}
      </p>
    {/if}

    {#if !data.ok}
      <div class="empty"><p class="kicker">GitHub unavailable</p><p>Could not read GitHub: {data.error}</p></div>
    {:else}
      {#if repos.length > 1}
        <div class="filters" role="group" aria-label="Filter by repository">
          <button type="button" class="chip" aria-pressed={repoFilter === 'all'} onclick={() => (repoFilter = 'all')}>All · {open.length}</button>
          {#each repos as repo (repo)}
            <button type="button" class="chip" aria-pressed={repoFilter === repo} onclick={() => (repoFilter = repo)}>
              {short(repo)} · {open.filter((p) => p.repo === repo).length}
            </button>
          {/each}
        </div>
      {/if}

      {#if shown.length === 0}
        <div class="empty"><p class="kicker">Nothing open</p><p>Everything has either shipped or been closed.</p></div>
      {/if}

      <ul class="pulls">
        {#each shown as pull (pull.repo + pull.number)}
          {@const failing = pull.checks.filter((c) => checkTone(c.state) === 'bad')}
          {@const waiting = pull.checks.filter((c) => checkTone(c.state) === 'wait')}
          <li class="card pull {pull.verdict.ready ? 't-good' : 'plain'}">
            <div class="pull-hd">
              <p class="meta">
                <span class="repo">{short(pull.repo)}</span>
                <a href={pull.url} target="_blank" rel="noopener">#{pull.number}</a>
                · {ago(pull.createdAt)}
                {#if pull.author}· {pull.author}{/if}
                {#if pull.isDraft}<span class="tag">draft</span>{/if}
                {#if pull.supersededBy}<span class="tag">superseded by #{pull.supersededBy}</span>{/if}
                {#if pull.touchesSchema}<span class="tag t-watch">schema</span>{/if}
              </p>
              <h3>{pull.title}</h3>
              <p class="facts">
                <code>{pull.branch}</code> → <code>{pull.base}</code>
                · <span class="add">+{pull.additions}</span> <span class="del">−{pull.deletions}</span> in {pull.changedFiles}
                {pull.changedFiles === 1 ? 'file' : 'files'}
              </p>
            </div>

            <div class="status">
              <p class="checks">
                {#if pull.checks.length === 0}
                  <span class="dot wait"></span> no checks reported
                {:else if failing.length}
                  <span class="dot bad"></span> failing:
                  {#each failing as c, i (c.name + i)}{#if i > 0}, {/if}{#if c.url}<a href={c.url} target="_blank" rel="noopener">{c.name}</a>{:else}{c.name}{/if}{/each}
                {:else if waiting.length}
                  <span class="dot wait"></span> running: {waiting.map((c) => c.name).join(', ')}
                {:else}
                  {@const passed = pull.checks.filter((c) => checkTone(c.state) === 'ok').length}
                  <span class="dot ok"></span> {passed} {passed === 1 ? 'check' : 'checks'} passed
                {/if}
                {#if pull.mergeable === 'CONFLICTING'}<span class="tag t-urgent">conflicts</span>{/if}
              </p>
              <p class="consequence">{pull.consequence}</p>
            </div>

            <div class="actions pull-actions">
              <button
                type="button"
                class="btn"
                disabled={!!busy || !pull.verdict.ready}
                title={pull.verdict.reason || 'Squash-merge'}
                onclick={() => act('merge', pull)}>{busy === `${pull.repo}#${pull.number}` ? 'Working…' : 'Merge'}</button
              >
              <button type="button" class="btn" disabled={!!busy} onclick={() => act('close', pull)}>Close</button>
              {#if !pull.verdict.ready}<span class="why">{pull.verdict.reason}</span>{/if}
            </div>

            <details>
              <summary>Description and files</summary>
              <div class="pull-detail sr-grid" data-kind="cols">
                {#if pull.body.trim()}
                  <pre class="body">{pull.body}</pre>
                {:else}
                  <p class="note">No description.</p>
                {/if}
                {#if pull.files.length}
                  <table class="files">
                    <tbody>
                      {#each pull.files as f (f.path)}
                        <tr>
                          <th scope="row">{f.path}</th>
                          <td class="add">+{f.additions}</td>
                          <td class="del">−{f.deletions}</td>
                        </tr>
                      {/each}
                    </tbody>
                  </table>
                  {#if pull.files.length < pull.changedFiles}
                    <p class="note">First {pull.files.length} of {pull.changedFiles} files — the rest are on GitHub.</p>
                  {/if}
                {/if}
              </div>
            </details>
          </li>
        {/each}
      </ul>
    {/if}
    </div>
  </section>

  {#if data.ok}
    <section class="band tint">
      <div class="inner">
      <SectionHead
        kicker={`Merged · last ${merged.length}`}
        title={['Recently merged,', 'and the way back']}
        strap="Revert opens a pull request that undoes a merge. It runs the same checks, and merging it here ships the previous behaviour through the normal release path. It reverts code, not a schema change that already reached production."
      />
      <ul class="merged">
        {#each merged as pull (pull.repo + pull.number)}
          <li>
            <div>
              <p class="meta">
                <span class="repo">{short(pull.repo)}</span>
                <a href={pull.url} target="_blank" rel="noopener">#{pull.number}</a>
                · merged {ago(pull.mergedAt)}
                {#if pull.mergeCommit}· <code>{pull.mergeCommit.slice(0, 8)}</code>{/if}
                {#if pull.touchesSchema}<span class="tag t-watch">schema</span>{/if}
              </p>
              <p class="title">{pull.title}</p>
            </div>
            <div class="actions">
              {#if pull.revertedBy}
                <a class="rev" href={pull.revertedBy.url} target="_blank" rel="noopener"
                  >{pull.revertedBy.merged ? 'Rolled back' : 'Rollback open'} · #{pull.revertedBy.number} ↗</a
                >
              {:else}
                <button type="button" class="btn" disabled={!!busy} onclick={() => act('revert', pull)}>
                  {busy === `${pull.repo}#${pull.number}` ? 'Working…' : 'Revert'}
                </button>
              {/if}
            </div>
          </li>
        {/each}
      </ul>
      </div>
    </section>
  {/if}
</PageFrame>

<style>
  /* Controls (`.chip`, `.btn`), tags, cards and the empty state are the
     design-system vocabulary under PageFrame's `.sr-page`; what is left here
     is the pull request's own layout. */
  .outcome {
    margin: 0 0 18px;
    padding: 12px 16px;
    border-left: 3px solid var(--success);
    background: var(--surface-sunken);
    font-size: var(--fs-label);
    font-family: var(--font-body);
  }
  .outcome.bad { border-left-color: var(--error); }
  .outcome a { margin-left: 8px; color: var(--accent-ink); }

  .filters { display: flex; flex-wrap: wrap; gap: 6px; margin: 0 0 16px; }

  .pulls, .merged { list-style: none; margin: 0; padding: 0; }
  .pulls { display: flex; flex-direction: column; gap: var(--tile-gap); }
  .pull {
    display: grid;
    grid-template-columns: minmax(0, 1.4fr) minmax(0, 1fr) auto;
    gap: 10px 24px;
  }
  .pull h3 { margin: 4px 0 6px; font-family: var(--font-display); font-weight: var(--font-display-weight); font-size: var(--fs-body-lg); line-height: 1.25; }
  .meta, .facts, .checks, .consequence, .why {
    margin: 0;
    font-family: var(--font-mono);
    font-size: var(--fs-label-xs);
    color: var(--text-secondary);
    overflow-wrap: anywhere;
  }
  .meta a, .checks a { color: var(--accent-ink); }
  .meta .tag { margin-left: 6px; }
  .repo { font-weight: 700; color: var(--text-primary); text-transform: uppercase; letter-spacing: 0.08em; }
  .add { color: var(--success); }
  .del { color: var(--error); }
  .checks { color: var(--text-primary); }
  .checks .tag { margin-left: 6px; }
  .consequence { margin-top: 6px; }
  .dot { display: inline-block; width: 8px; height: 8px; border-radius: 50%; margin-right: 4px; vertical-align: 1px; }
  .dot.ok { background: var(--success); }
  .dot.bad { background: var(--error); }
  .dot.wait { background: var(--warn); }

  .pull-actions { flex-direction: column; align-items: stretch; min-width: 130px; }
  .pull-actions .btn { justify-content: center; }
  .why { max-width: 180px; }

  details { grid-column: 1 / -1; }
  summary { cursor: pointer; font-family: var(--font-mono); font-size: var(--fs-label-xs); font-weight: 600; letter-spacing: 0.08em; text-transform: uppercase; color: var(--text-secondary); }
  .pull-detail { display: grid; --cols: 2; gap: 20px; margin-top: 12px; }
  .body {
    margin: 0;
    max-height: 420px;
    overflow: auto;
    white-space: pre-wrap;
    overflow-wrap: anywhere;
    font-family: var(--font-body);
    font-size: var(--fs-label);
    padding: 12px 14px;
    background: var(--surface-sunken);
  }
  .files { width: 100%; border-collapse: collapse; font-family: var(--font-mono); font-size: var(--fs-label-xs); }
  .files th { text-align: left; font-weight: 400; overflow-wrap: anywhere; padding: 4px 8px 4px 0; border-bottom: 1px solid var(--line-hair); }
  .files td { text-align: right; padding: 4px 0 4px 8px; white-space: nowrap; border-bottom: 1px solid var(--line-hair); }

  .merged li {
    display: flex;
    justify-content: space-between;
    align-items: center;
    gap: 16px;
    padding: 12px 0;
    border-top: 1px solid var(--line-strong);
  }
  .merged .title { margin: 3px 0 0; font-family: var(--font-body); font-size: var(--fs-body); font-weight: 600; line-height: 1.3; }
  .rev { font-family: var(--font-mono); font-size: var(--fs-label-xs); font-weight: 600; color: var(--accent-ink); text-transform: uppercase; letter-spacing: 0.08em; }

  @media (max-width: 760px) {
    .pull { grid-template-columns: minmax(0, 1fr); }
    .pull-actions { flex-direction: row; align-items: center; }
    .why { max-width: none; }
    .pull-detail { grid-template-columns: minmax(0, 1fr); --cols: 1; }
    .merged li { flex-direction: column; align-items: flex-start; }
  }
</style>
