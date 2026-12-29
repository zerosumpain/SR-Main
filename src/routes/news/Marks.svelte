<script lang="ts">
  // "More like this" and "Less like this" on a story, and then the topics in it
  // that could be followed, or left out, for good.
  import { invalidateAll } from '$app/navigation';
  import type { NewsStory } from '$lib/news/types';
  import { post } from './topics';

  let { story, vote }: { story: NewsStory; vote: 1 | -1 | 0 } = $props();

  // What the server last said about this one, until the page is loaded again.
  let said = $state<{ vote: 1 | -1 | 0; topics: string[] } | null>(null);
  let busy = $state(false);
  let wrong = $state('');
  const now = $derived(said?.vote ?? vote);

  async function press(run: () => Promise<void>) {
    busy = true;
    wrong = '';
    try { await run(); } catch (err) { wrong = err instanceof Error ? err.message : 'That did not save.'; } finally { busy = false; }
  }
  const mark = (way: 'more' | 'less') => press(async () => { said = await post('/api/news/actions', { action: way, source: story.source, id: story.id }); });
  // The lists move stories, so the desk is asked for again. A mark alone does not: the row would leave from under the pointer.
  const topic = (word: string) => press(async () => {
    await post('/api/news/actions', { action: 'topics', op: now === 1 ? 'follow' : 'mute', word });
    said = said && { ...said, topics: said.topics.filter((t) => t !== word) };
    await invalidateAll();
  });
</script>

<span class="marks">
  <button type="button" aria-pressed={now === 1} disabled={busy} onclick={() => mark('more')} aria-label="More like this: {story.title}">More</button>
  <button type="button" aria-pressed={now === -1} disabled={busy} onclick={() => mark('less')} aria-label="Less like this: {story.title}">Less</button>
</span>
{#if wrong || (now && said?.topics.length)}
  <span class="ask" role="status">
    {#if wrong}{wrong}{:else}{now === 1 ? 'Follow' : 'Leave out'}
      {#each said?.topics ?? [] as word (word)}<button type="button" disabled={busy} onclick={() => topic(word)}>{word}</button>{/each}{/if}
  </span>
{/if}

<style>
  .marks, .ask { display: inline-flex; flex-wrap: wrap; gap: 4px 6px; align-items: baseline; }
  button { padding: 1px 8px; border: 1px solid var(--p-line); border-radius: 0; background: transparent; color: var(--p-text); font-family: var(--font-body); font-size: var(--fs-body-sm); line-height: 1.4; cursor: pointer; }
  button:hover { border-color: var(--p-text); }
  button[aria-pressed='true'] { background: var(--p-text); border-color: var(--p-text); color: var(--p-ground); }
  button:focus-visible { outline: 3px solid var(--p-text); outline-offset: 2px; }
  @media (max-width: 820px) { button { padding: 8px 12px; } }
</style>
