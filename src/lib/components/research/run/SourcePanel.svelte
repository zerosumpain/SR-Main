<script lang="ts">
  // The page behind a citation: who published it, the words taken from it, and
  // (for the owner) the kept copy opened at those words.
  import { onMount, tick } from 'svelte';
  import DrillPanel from '$lib/components/jkai/daydream/hub/DrillPanel.svelte';
  import type { sourceView } from '$lib/research/view.server';
  import { fullDate, markQuotes } from '$lib/research/words/run';
  import { send } from './send';

  type Source = NonNullable<Awaited<ReturnType<typeof sourceView>>>;

  let { runId, sourceId, number, title, owner, onclose }: { runId: string; sourceId: string; number: number; title: string; owner: boolean; onclose: () => void } = $props();

  let source = $state.raw<Source | null>(null);
  let problem = $state('');
  let kept = $state<HTMLElement | null>(null);

  const href = $derived(!source ? null : source.url.startsWith('drive:') ? (owner ? `/drive?file=${encodeURIComponent(source.url.slice(6))}` : null) : /^https?:/i.test(source.url) ? source.url : null);
  const parts = $derived(source?.text ? markQuotes(source.text, source.quotes) : []);

  async function load() {
    problem = '';
    const sent = await send(`/api/research/${runId}/sources/${sourceId}`);
    if (!sent.ok) {
      problem = sent.error;
      return;
    }
    source = sent.data as Source;
    await tick();
    show(0);
  }
  /** Bring a quoted passage into view within the kept text, without moving the panel. */
  function show(i: number) {
    const mark = kept?.querySelectorAll('mark')[i];
    if (mark && kept) kept.scrollTop = mark.offsetTop - kept.offsetTop - 24;
  }
  onMount(() => void load());
</script>

<DrillPanel label={title} kicker="Source {number}" {onclose}>
  <h2>{title}</h2>
  {#if problem}
    <p class="err" role="alert">{problem}</p>
    <button type="button" class="btn" onclick={load}>Try again</button>
  {:else if !source}
    <p role="status">Opening it.</p>
  {:else}
    <p class="meta">
      {#if source.publisher}<span>{source.publisher}</span>{/if}
      {#if source.author}<span>{source.author}</span>{/if}
      {#if source.publishedAt}<span title={fullDate(source.publishedAt)}>Published {new Date(source.publishedAt).toLocaleDateString('en-GB', { day: 'numeric', month: 'long', year: 'numeric' })}</span>{/if}
      {#if source.fetchedAt}<span>Read {fullDate(source.fetchedAt)}</span>{/if}
    </p>
    {#if href}<p><a {href} target="_blank" rel="noopener noreferrer">Open the original</a></p>{/if}

    <h3>What was taken from it</h3>
    {#if source.quotes.length}
      <ul>
        {#each source.quotes as q, i (i)}
          <li>
            <blockquote>{q.quote}</blockquote>
            <p class="for">{q.stance === 'contradicts' ? 'Against' : 'For'}: {q.finding}</p>
          </li>
        {/each}
      </ul>
    {:else}
      <p>No exact words were recorded from this page.</p>
      {#if source.snippet}<blockquote>{source.snippet}</blockquote>{/if}
    {/if}

    {#if source.text}
      <h3>The kept text</h3>
      <!-- svelte-ignore a11y_no_noninteractive_tabindex -->
      <div class="kept" bind:this={kept} tabindex="0" role="region" aria-label="The kept text of the page">{#each parts as p, i (i)}{#if p.mark}<mark>{p.text}</mark>{:else}{p.text}{/if}{/each}</div>
    {:else}
      <p class="for">{owner ? 'No copy of the text was kept.' : 'The kept copy of the text is shown to the owner only.'}</p>
    {/if}
  {/if}
</DrillPanel>

<style>
  h2 { margin: 0 0 8px; font-weight: 700; font-size: var(--fs-body-lg); line-height: 1.3; overflow-wrap: anywhere; }
  h3 { margin: 20px 0 8px; font-weight: 700; font-size: var(--fs-body); }
  p { margin: 0 0 8px; font-size: var(--fs-body-sm); line-height: 1.5; overflow-wrap: anywhere; }
  .meta { display: flex; flex-wrap: wrap; gap: 2px 14px; color: var(--text-secondary); }
  a { display: inline-flex; align-items: center; min-height: 44px; color: var(--text-primary); text-decoration: underline; text-underline-offset: 3px; }
  ul { margin: 0; padding: 0; list-style: none; }
  li { padding: 8px 0; border-top: 1px solid var(--line-hair); }
  blockquote { margin: 0 0 4px; padding-left: 12px; border-left: 3px solid var(--accent); font-size: var(--fs-body-sm); line-height: 1.5; overflow-wrap: anywhere; }
  .for { color: var(--text-secondary); }
  .kept { max-height: 45vh; overflow-y: auto; padding: 12px; border: 1px solid var(--line-strong); white-space: pre-wrap; overflow-wrap: anywhere; font-size: var(--fs-body-sm); line-height: 1.55; }
  mark { background: var(--accent); color: var(--bg); }
  .err { color: var(--error); }
  .btn { min-height: 44px; }
</style>
