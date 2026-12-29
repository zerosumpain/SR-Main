<script lang="ts">
  // The reader's own say in what the desk shows: topics followed, topics left
  // out, and the stories they marked ($lib/news/taste has what each one does).
  import { invalidateAll } from '$app/navigation';
  import type { TopicList } from '$lib/news/taste.server';
  import { plural } from '$lib/now/maths';
  import { post } from './topics';

  let { topics }: { topics: TopicList } = $props();
  let word = $state('');
  let busy = $state(false);
  let wrong = $state('');

  async function change(body: Record<string, string>) {
    busy = true;
    wrong = '';
    try {
      await post('/api/news/actions', { action: 'topics', ...body });
      await invalidateAll();
      if (body.word === word) word = '';
    } catch (err) {
      wrong = err instanceof Error ? err.message : 'That did not save.';
    } finally {
      busy = false;
    }
  }
</script>

{#snippet list(name: string, items: TopicList['follow'], none: string)}
  <div>
    <h3>{name}</h3>
    {#if items.length}
      <ul>
        {#each items as t (t.word)}
          <li><span>{t.word}</span><small>{t.stories} {plural(t.stories, 'story', 'stories')} now</small><button type="button" disabled={busy} onclick={() => change({ op: 'remove', word: t.word })} aria-label="Remove {t.word}">×</button></li>
        {/each}
      </ul>
    {:else}<p class="sub">{none}</p>{/if}
  </div>
{/snippet}

<section class="topics" id="topics" aria-labelledby="topics-title">
  <h2 id="topics-title">Your topics</h2>
  <form onsubmit={(e) => { e.preventDefault(); void change({ op: 'follow', word }); }}>
    <input type="text" bind:value={word} maxlength="60" placeholder="A word or a name" aria-label="A topic" autocomplete="off" />
    <button type="submit" disabled={busy || !word.trim()}>Follow</button>
    <button type="button" disabled={busy || !word.trim()} onclick={() => change({ op: 'mute', word })}>Leave out</button>
  </form>
  {#if wrong}<p class="sub" role="alert">{wrong}</p>{/if}
  <div class="lists">
    {@render list('Following', topics.follow, 'Nothing yet. A story about one of these goes near the top.')}
    {@render list('Leaving out', topics.mute, 'Nothing yet. A story with one of these in its headline is hidden.')}
  </div>
  {#if topics.suggestions.length}
    <p class="tries">From stories you wanted more of:
      {#each topics.suggestions as s (s)}<button type="button" disabled={busy} onclick={() => change({ op: 'follow', word: s })}>Follow {s}</button>{/each}
    </p>
  {/if}
  {#if topics.marks.length}
    <details>
      <summary>{topics.marks.length} {plural(topics.marks.length, 'story', 'stories')} you marked</summary>
      <ul class="marked">
        {#each topics.marks as m (m.key)}
          <li><small>{m.way === 1 ? 'More' : 'Less'}</small><span>{m.title}</span><button type="button" disabled={busy} onclick={() => change({ op: 'unmark', key: m.key })} aria-label="Take the mark off: {m.title}">×</button></li>
        {/each}
      </ul>
    </details>
  {/if}
</section>

<style>
  .topics { display: grid; gap: 14px; margin-top: clamp(26px, 3vw, 46px); padding-top: 18px; border-top: 3px solid var(--p-text); scroll-margin-top: calc(var(--site-nav-height) + 12px); }
  h2 { margin: 0; font-family: var(--font-display); font-weight: var(--font-display-weight); font-size: var(--fs-display-xs); line-height: 1.1; }
  h3 { margin: 0 0 8px; font-family: var(--font-body); font-size: var(--fs-body); font-weight: 700; line-height: 1.3; letter-spacing: 0; text-transform: none; }
  form { display: flex; flex-wrap: wrap; gap: 8px; }
  input { flex: 1 1 220px; min-width: 0; min-height: 44px; padding: 0 12px; border: 2px solid var(--p-text); border-radius: 0; background: transparent; color: var(--p-text); font-family: var(--font-body); font-size: var(--fs-body); }
  input::placeholder { color: var(--p-soft); opacity: 1; }
  button { min-height: 44px; padding: 0 16px; border: 2px solid var(--p-text); border-radius: 0; background: transparent; color: var(--p-text); font-family: var(--font-body); font-size: var(--fs-body-sm); font-weight: 600; cursor: pointer; }
  form button[type='submit'] { background: var(--p-text); color: var(--p-ground); }
  button:disabled { opacity: 0.5; cursor: default; }
  .lists { display: grid; grid-template-columns: repeat(auto-fit, minmax(min(100%, 320px), 1fr)); gap: 18px 40px; }
  ul { display: flex; flex-wrap: wrap; gap: 8px; margin: 0; padding: 0; list-style: none; }
  li { display: flex; align-items: center; gap: 10px; min-width: 0; padding-inline-start: 12px; border: 1px solid var(--p-line); font-size: var(--fs-body); line-height: 1.3; }
  li span { min-width: 0; font-weight: 600; overflow-wrap: anywhere; }
  small { flex: none; font-size: var(--fs-body-sm); color: var(--p-soft); }
  li button { flex: none; min-width: 40px; min-height: 40px; padding: 0; border: 0; font-size: var(--fs-body-lg); }
  li button:hover { background: var(--p-text); color: var(--p-ground); }
  .tries { display: flex; flex-wrap: wrap; align-items: center; gap: 8px 10px; margin: 0; font-size: var(--fs-body); }
  summary { min-height: 40px; align-content: center; cursor: pointer; font-size: var(--fs-body); }
  .marked { display: grid; }
  .marked span { flex: 1; font-weight: 400; }
</style>
