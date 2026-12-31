<script lang="ts">
  // Every run, searchable, newest first.
  import { onDestroy, tick } from 'svelte';
  import { SvelteSet } from 'svelte/reactivity';
  import { invalidateAll } from '$app/navigation';
  import { RESEARCH_KINDS } from '$lib/research/types';
  import { recipeFor } from '$lib/research/kinds';
  import type { RunCard } from '$lib/research/view.server';
  import { fullDate, refusal, wayWords, whenWords } from '$lib/research/words/board';

  type Page = { runs: RunCard[]; nextCursor: string | null };
  let { first, total }: { first: Page; total: number } = $props();

  let q = $state('');
  let kind = $state('');
  let status = $state('');
  /** Set once he searches, filters or asks for more; until then the server's first page is shown. */
  let fetched = $state.raw<Page | null>(null);
  let loading = $state(false);
  let error = $state<string | null>(null);
  const gone = new SvelteSet<string>();

  const page = $derived(fetched ?? first);
  const runs = $derived(page.runs.filter((r) => !gone.has(r.id)));
  const filtered = $derived(!!(q.trim() || kind || status));

  let timer: ReturnType<typeof setTimeout> | undefined;
  let asked = 0;
  onDestroy(() => clearTimeout(timer));

  async function get(cursor: string | null): Promise<Page | null> {
    const mine = ++asked;
    loading = true;
    error = null;
    const params = new URLSearchParams({ limit: '20' });
    if (q.trim()) params.set('q', q.trim());
    if (kind) params.set('kind', kind);
    if (status) params.set('status', status);
    if (cursor) params.set('cursor', cursor);
    const res = await fetch(`/api/research?${params}`).catch(() => null);
    if (mine !== asked) return null;
    loading = false;
    if (!res?.ok) {
      error = res ? await refusal(res) : 'The server could not be reached. Try again.';
      return null;
    }
    return (await res.json()) as Page;
  }

  async function search() {
    clearTimeout(timer);
    if (!filtered) {
      asked++;
      loading = false;
      fetched = null;
      return;
    }
    const out = await get(null);
    if (out) fetched = out;
  }
  function typed() {
    clearTimeout(timer);
    timer = setTimeout(() => void search(), 300);
  }
  async function more() {
    const out = await get(page.nextCursor);
    if (out) fetched = { runs: [...page.runs, ...out.runs], nextCursor: out.nextCursor };
  }

  let confirming = $state<string | null>(null);
  let removing = $state<string | null>(null);
  let refused = $state<{ id: string; words: string } | null>(null);
  let said = $state('');
  let heading = $state<HTMLElement | null>(null);

  async function ask(id: string) {
    confirming = id;
    refused = null;
    await tick();
    document.getElementById(`keep-${id}`)?.focus();
  }
  async function keep(id: string) {
    confirming = null;
    await tick();
    document.getElementById(`remove-${id}`)?.focus();
  }
  async function remove(run: RunCard) {
    removing = run.id;
    const res = await fetch(`/api/research/${run.id}`, { method: 'DELETE' }).catch(() => null);
    removing = null;
    confirming = null;
    if (!res?.ok) {
      refused = { id: run.id, words: res ? await refusal(res) : 'The server could not be reached. Try again.' };
      return;
    }
    gone.add(run.id);
    said = `Removed: ${run.topic}`;
    heading?.focus();
    await invalidateAll();
  }
</script>

<h2 id="library" tabindex="-1" bind:this={heading}>Everything researched <span>{Math.max(0, total)}</span></h2>
<p class="vh" aria-live="polite">{said}</p>

<div class="filters" role="search">
  <label class="find">
    <span>Search</span>
    <input class="text-input" type="search" bind:value={q} oninput={typed} />
  </label>
  <label>
    <span>Type</span>
    <select class="text-input" bind:value={kind} onchange={search}>
      <option value="">Any type</option>
      {#each RESEARCH_KINDS as k (k)}<option value={k}>{recipeFor(k).label}</option>{/each}
    </select>
  </label>
  <label>
    <span>State</span>
    <select class="text-input" bind:value={status} onchange={search}>
      <option value="">Any state</option>
      <option value="live">Running, resting or paused</option>
      <option value="done">Finished</option>
      <option value="stopped">Stopped or failed</option>
    </select>
  </label>
</div>

{#if error}<p class="err" role="alert">{error}</p>{/if}

{#if !runs.length && !loading && !error}
  <p class="empty">
    {#if filtered}
      Nothing matches.
      <button type="button" class="btn" onclick={() => ((q = ''), (kind = ''), (status = ''), search())}>Show everything</button>
    {:else}
      Your research will be listed here once you have asked something.
      <button type="button" class="btn" onclick={() => document.getElementById('question')?.focus()}>Ask a question</button>
    {/if}
  </p>
{:else}
  <ul aria-busy={loading}>
    {#each runs as r (r.id)}
      <li>
        <div class="row">
          <a href={r.href}>
            <strong>{r.topic}</strong>
            <span>
              {wayWords(r)}. {r.sentence}
              {#if r.newCount}<b>{r.newCount} new</b>{/if}
            </span>
          </a>
          <span class="when" title={fullDate(r.createdAt)}>{whenWords(r.createdAt)}</span>
          <div class="acts">
            {#if confirming === r.id}
              <button type="button" class="btn danger" disabled={removing === r.id} onclick={() => remove(r)}>
                {removing === r.id ? 'Removing…' : 'Remove for good'}
              </button>
              <button type="button" class="btn" id="keep-{r.id}" disabled={removing === r.id} onclick={() => keep(r.id)}>Keep</button>
            {:else}
              <button type="button" class="quiet" id="remove-{r.id}" aria-label="Remove: {r.topic}" onclick={() => ask(r.id)}>Remove</button>
            {/if}
          </div>
        </div>
        {#if refused?.id === r.id}<p class="err" role="alert">{refused.words}</p>{/if}
      </li>
    {/each}
  </ul>
{/if}

{#if page.nextCursor}
  <p class="more"><button type="button" class="btn" disabled={loading} onclick={more}>{loading ? 'Loading…' : 'Show more'}</button></p>
{/if}

<style>
  h2 {
    margin: 0 0 16px;
    font-family: var(--font-display);
    font-weight: var(--font-display-weight);
    font-size: var(--fs-title-section);
    line-height: var(--lh-title);
    letter-spacing: var(--tracking-heading);
  }
  h2 span {
    color: var(--text-secondary);
    font-size: var(--fs-display-xs);
  }
  .vh {
    position: absolute;
    width: 1px;
    height: 1px;
    overflow: hidden;
    clip-path: inset(50%);
    white-space: nowrap;
  }
  .filters {
    display: grid;
    grid-template-columns: minmax(0, 2fr) minmax(0, 1fr) minmax(0, 1fr);
    gap: 12px;
    margin-bottom: 14px;
  }
  .filters label {
    display: flex;
    flex-direction: column;
    gap: 6px;
    min-width: 0;
    font-size: var(--fs-body-sm);
  }
  .filters :global(.text-input) {
    box-sizing: border-box;
    flex: none;
    width: 100%;
    min-height: 44px;
    text-transform: none;
  }
  ul {
    margin: 0;
    padding: 0;
    list-style: none;
    border-bottom: 1px solid var(--line-strong);
  }
  li {
    border-top: 1px solid var(--line-hair);
  }
  .row {
    display: grid;
    grid-template-columns: minmax(0, 1fr) auto auto;
    align-items: center;
    gap: 8px 20px;
    padding: 6px 0;
  }
  a {
    display: grid;
    gap: 2px;
    min-width: 0;
    min-height: 44px;
    align-content: center;
    color: var(--text-primary);
    text-decoration: none;
    overflow-wrap: anywhere;
  }
  a:hover strong {
    text-decoration: underline;
    text-underline-offset: 3px;
  }
  a span,
  .when {
    font-size: var(--fs-label);
    color: var(--text-secondary);
  }
  a b {
    margin-left: 8px;
    color: var(--accent-text);
  }
  .acts {
    display: flex;
    justify-content: flex-end;
    gap: 8px;
    min-width: 72px;
  }
  .acts button {
    min-height: 44px;
  }
  .quiet {
    padding: 0 4px;
    border: 0;
    background: none;
    color: var(--text-secondary);
    font: inherit;
    font-size: var(--fs-label);
    text-decoration: underline;
    text-underline-offset: 3px;
    cursor: pointer;
  }
  .quiet:hover {
    color: var(--error);
  }
  .empty {
    display: flex;
    flex-wrap: wrap;
    align-items: center;
    gap: 14px;
    margin: 0;
    color: var(--text-secondary);
  }
  .empty button {
    min-height: 44px;
  }
  .more {
    margin: 16px 0 0;
  }
  .more button {
    min-height: 44px;
  }
  @media (max-width: 720px) {
    .filters {
      grid-template-columns: minmax(0, 1fr) minmax(0, 1fr);
    }
    .find {
      grid-column: 1 / -1;
    }
    .row {
      grid-template-columns: minmax(0, 1fr) auto;
    }
    .row a {
      grid-column: 1 / -1;
    }
    .acts {
      flex-wrap: wrap;
    }
  }
</style>
