<svelte:options css="injected" />

<script lang="ts">
  // What daydream noticed, answered where it stands. Two notes at a time; an
  // answer is one press, says what it did, and the next note takes the place.
  // The last answer can be turned round, which is all an undo would be for.
  import { tick, untrack } from 'svelte';
  import { postThought } from '$lib/daydream/feed-client';
  import type { DeskNote, DeskOutcome } from '$lib/today/desk';

  let { notes, unanswered, outcomes }: { notes: DeskNote[] | null; unanswered: number; outcomes: DeskOutcome[] } = $props();

  type Verdict = 'useful' | 'not_useful';
  const SHOWN = 2;
  // The arrival list: he works down it, and a reload brings a fresh one.
  let queue = $state(untrack(() => [...(notes ?? [])]));
  let answered = $state(0);
  let last = $state<{ note: DeskNote; verdict: Verdict } | null>(null);
  let busy = $state<string | null>(null);
  let failed = $state(false);
  let line = $state<HTMLElement>();
  // Not reactive: only stops the second half of a double click landing on the next note.
  let settledAt = 0;

  const shown = $derived(queue.slice(0, SHOWN));
  const left = $derived(Math.max(0, unanswered - answered));

  async function answer(note: DeskNote, verdict: Verdict) {
    if (busy || performance.now() - settledAt < 350) return;
    busy = note.id;
    failed = false;
    const r = await postThought({ action: 'feedback', id: note.id, verdict });
    busy = null;
    settledAt = performance.now();
    if (!r.ok) {
      failed = true;
      return;
    }
    if (queue.some((n) => n.id === note.id)) {
      queue = queue.filter((n) => n.id !== note.id);
      answered += 1;
    }
    last = { note, verdict };
    // The button he pressed has gone; keep the keyboard where the news is.
    await tick();
    line?.focus({ preventScroll: true });
  }
</script>

<section aria-labelledby="desk-noticed">
  <h3 id="desk-noticed">Noticed</h3>
  {#if notes === null}
    <p class="quiet">The notes could not be read just now.</p>
  {:else}
    {#if last}
      {@const l = last}
      <p class="last" bind:this={line} tabindex="-1" role="status">
        <span class="last-t"><strong>{l.verdict === 'useful' ? 'Kept' : 'Turned down'}</strong> {l.note.title}</span>
        <button type="button" class="turn" disabled={busy !== null} onclick={() => answer(l.note, l.verdict === 'useful' ? 'not_useful' : 'useful')}>
          {l.verdict === 'useful' ? 'Not for me after all' : 'Worth knowing after all'}
        </button>
      </p>
    {/if}
    {#each shown as n (n.id)}
      <article class="note">
        <a class="body" href={n.href}>
          <span class="t">{n.title}</span>
          <span class="s">{n.line}</span>
        </a>
        <div class="acts" role="group" aria-label="Your answer to: {n.title}">
          <button type="button" class="ans yes" disabled={busy !== null} onclick={() => answer(n, 'useful')}>Worth knowing</button>
          <button type="button" class="ans" disabled={busy !== null} onclick={() => answer(n, 'not_useful')}>Not for me</button>
        </div>
      </article>
    {:else}
      {#if last}
        <p class="quiet">That was the last one.</p>
      {:else if outcomes.length}
        <p class="quiet">Nothing new to answer. Lately it led to:</p>
        <ul>
          {#each outcomes as o (o.key)}
            <li><a href={o.href}>{o.what}</a> <span>{o.kind}</span></li>
          {/each}
        </ul>
      {:else}
        <p class="quiet">Nothing new. It looks again every 45 minutes in waking hours.</p>
      {/if}
    {/each}
    {#if failed}<p class="err" role="alert">That was not saved. Press it again.</p>{/if}
    <a class="foot" href="/jkai/daydreams">{left > shown.length ? `All ${left} in Daydreams` : 'Open Daydreams'}</a>
  {/if}
</section>

<style>
  a {
    color: inherit;
    text-decoration: none;
  }
  .note {
    display: grid;
    grid-template-columns: minmax(0, 1fr) auto;
    align-items: center;
    gap: 4px 18px;
    padding: 5px 0 6px;
  }
  .note + .note {
    border-top: 1px solid var(--line-hair);
  }
  .t {
    display: block;
    font-size: var(--fs-body-sm);
    font-weight: 600;
    line-height: 1.3;
  }
  .s {
    display: -webkit-box;
    -webkit-line-clamp: 1;
    line-clamp: 1;
    -webkit-box-orient: vertical;
    overflow: hidden;
    margin-top: 2px;
    color: var(--text-secondary);
    overflow-wrap: anywhere;
  }
  .body:hover .t,
  li a:hover,
  .foot:hover,
  .turn:hover:not(:disabled) {
    color: var(--accent-text);
  }
  .acts {
    display: flex;
    flex-direction: column;
    gap: 4px;
  }
  button {
    margin: 0;
    font: inherit;
    cursor: pointer;
  }
  button:disabled {
    cursor: default;
    opacity: 0.55;
  }
  .ans {
    min-height: 28px;
    padding: 2px 14px;
    border: 1px solid var(--line-strong);
    border-radius: 0;
    background: none;
    color: var(--text-primary);
    transition: border-color var(--t-border) var(--ease-out);
  }
  .ans:hover:not(:disabled) {
    border-color: var(--text-primary);
  }
  .ans.yes {
    border-color: var(--good-line);
  }
  .ans.yes:hover:not(:disabled) {
    border-color: var(--good);
  }
  .last {
    display: flex;
    align-items: baseline;
    gap: 14px;
    margin: 0;
    padding: 2px 0 6px;
    color: var(--text-secondary);
    border-bottom: 1px solid var(--line-hair);
  }
  .last:focus {
    outline: none;
  }
  .last-t {
    flex: 1 1 auto;
    min-width: 0;
    overflow: hidden;
    text-overflow: ellipsis;
    white-space: nowrap;
  }
  .last strong {
    margin-right: 6px;
    color: var(--good);
  }
  .turn {
    flex: none;
    padding: 0;
    border: 0;
    background: none;
    color: var(--text-secondary);
    text-decoration: underline;
    text-decoration-color: var(--line-strong);
    text-underline-offset: 4px;
  }
  .err {
    margin: 4px 0 0;
    color: var(--error);
  }
  .foot {
    display: inline-flex;
    align-items: center;
    min-height: 28px;
    color: var(--text-secondary);
    text-decoration: underline;
    text-decoration-color: var(--line-strong);
    text-underline-offset: 4px;
  }
  ul {
    list-style: none;
    margin: 4px 0 0;
    padding: 0;
  }
  li {
    display: flex;
    justify-content: space-between;
    gap: 12px;
    padding: 3px 0;
  }
  li a {
    min-width: 0;
    overflow-wrap: anywhere;
    font-weight: 600;
  }
  li span {
    flex: none;
    color: var(--text-secondary);
  }
  :is(a, button):focus-visible {
    outline: 2px solid var(--accent);
    outline-offset: 2px;
  }
  @media (max-width: 960px) {
    .note {
      grid-template-columns: minmax(0, 1fr);
      gap: 10px;
      padding: 10px 0 12px;
    }
    .s {
      -webkit-line-clamp: 2;
      line-clamp: 2;
    }
    .acts {
      flex-direction: row;
    }
    .ans {
      flex: 1 1 0;
      min-height: 44px;
    }
    .last {
      flex-wrap: wrap;
    }
    .last-t {
      white-space: normal;
    }
    .turn,
    .foot {
      min-height: 44px;
    }
  }
</style>
