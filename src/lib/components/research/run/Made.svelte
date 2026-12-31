<script lang="ts">
  // What has been made from this run, what else can be, and the run written for
  // a reader or kept in Drive. The page puts the whole-run downloads below.
  import { untrack } from 'svelte';
  import MakeForm from '../studio/MakeForm.svelte';
  import ReaderReport from '../studio/ReaderReport.svelte';
  import Shelf from '../studio/Shelf.svelte';
  import type { Thing } from '$lib/research/words/studio';
  import { send } from './send';
  import type { ViewProps } from './view';

  let { run, owner, page, refresh }: ViewProps = $props();

  let things = $state.raw<Thing[] | null>(null);
  let problem = $state('');

  async function load() {
    const sent = await send(`/api/research/${run.id}/artefacts`);
    if (sent.ok) {
      things = sent.data.artefacts;
      problem = '';
    } else problem = sent.error;
  }
  // The run's own view says when one appears or changes, without their previews.
  const mark = $derived(run.artefacts.map((a) => `${a.id}:${a.status}:${a.stale ?? ''}`).join());
  $effect(() => {
    void mark;
    untrack(() => void load());
  });

  const found = $derived(!!run.report?.summary || run.findings.some((f) => !f.dismissed));
  let keeping = $state(false);
  let kept = $state('');
  let keepFailed = $state('');
  async function keep() {
    keeping = true;
    kept = keepFailed = '';
    const sent = await send(`/api/research/${run.id}/to-drive`, 'POST', {});
    if (!sent.ok) keepFailed = sent.error;
    else {
      const d = sent.data;
      kept = d.failed ? `${d.saved} saved, ${d.failed} could not be saved.` : d.saved ? `Saved to Drive in ${d.folder}.` : 'Already in Drive.';
      await refresh();
    }
    keeping = false;
  }
</script>

<h2 tabindex="-1">Things made</h2>

{#if problem}
  <p class="err" role="alert">{problem}</p>
  <button type="button" class="btn" onclick={load}>Try again</button>
{:else if !things}
  <p role="status">Reading what has been made.</p>
{:else if things.length}
  <Shelf {things} {owner} reload={load} />
{:else}
  <div class="empty">
    <p>Reports, a page to share, drawings and things to listen to appear here once they are made.{owner && found ? ' Choose one below.' : ''}</p>
  </div>
{/if}

{#if owner && page?.canWrite}
  <section aria-labelledby="make-h">
    <h3 id="make-h">Make something</h3>
    {#if found}
      <MakeForm runId={run.id} onmade={async () => { await load(); await refresh(); }} />
    {:else}
      <p>There is nothing found yet to make anything from. This opens when the first findings arrive.</p>
    {/if}
  </section>
{/if}

{#if found}
  <section aria-label="For a reader">
    <ReaderReport runId={run.id} topic={run.topic} />
  </section>
{/if}

{#if owner && page?.ownRun && run.sources.length}
  <section aria-labelledby="keep-h">
    <h3 id="keep-h">Its pages in Drive</h3>
    <button type="button" class="btn" disabled={keeping} onclick={keep}>{keeping ? 'Saving' : 'Keep the pages it used in Drive'}</button>
    <p role="status">{kept}</p>
    {#if keepFailed}<p class="err" role="alert">{keepFailed}</p>{/if}
  </section>
{/if}

<style>
  h2 { margin: 0 0 16px; font-family: var(--font-display); font-weight: var(--font-display-weight); font-size: var(--fs-title-section); letter-spacing: var(--tracking-heading); line-height: var(--lh-title); }
  h2:focus { outline: none; }
  h3 { margin: 0 0 12px; font-family: var(--font-display); font-weight: var(--font-display-weight); font-size: var(--fs-num-md); letter-spacing: -0.04em; }
  section { margin-top: 36px; padding-top: 20px; border-top: 1px solid var(--line-strong); }
  p { margin: 0 0 8px; font-size: var(--fs-body-sm); line-height: 1.5; }
  p:empty { display: none; }
  .empty { padding: 20px; border: 1px dashed var(--line-strong); border-radius: var(--radius-card); }
  .empty p { margin: 0; }
  .btn { min-height: 44px; }
  .err { color: var(--error); }
</style>
