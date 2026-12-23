<svelte:options css="injected" />

<script lang="ts">
  // What daydream noticed, answered where it stands. Two notes at a time; an
  // answer is one press, says what it did, and the next note takes the place.
  // The last answer can be turned round, which is all an undo would be for.
  // A suggested change to the site has its own three answers: Build it queues
  // it for Claude Code, Not now files it, and No asks why, in his words.
  import { tick, untrack } from 'svelte';
  import { postThought, pressSolution } from '$lib/daydream/feed-client';
  import type { DeskNote, DeskOutcome } from '$lib/today/desk';

  let { notes, unanswered, outcomes }: { notes: DeskNote[] | null; unanswered: number; outcomes: DeskOutcome[] } = $props();

  type Verdict = 'useful' | 'not_useful';
  type Said = Verdict | 'build' | 'not_now';
  const SAID: Record<Said, string> = { useful: 'Kept', not_useful: 'Turned down', build: 'Queued', not_now: 'Put aside' };
  const SHOWN = 2;
  // The arrival list: he works down it, and a reload brings a fresh one.
  let queue = $state(untrack(() => [...(notes ?? [])]));
  let answered = $state(0);
  let last = $state<{ note: DeskNote; said: Said } | null>(null);
  let why = $state('');
  let whySaved = $state(false);
  let busy = $state<string | null>(null);
  let failed = $state<string | null>(null);
  let line = $state<HTMLElement>();
  // Not reactive: only stops the second half of a double click landing on the next note.
  let settledAt = 0;

  const shown = $derived(queue.slice(0, SHOWN));
  const left = $derived(Math.max(0, unanswered - answered));

  /** Null when it went through, else what to tell him. */
  async function send(note: DeskNote, said: Said): Promise<string | null> {
    // A note he turned down refuses to be built, so turning that round takes the no back first.
    if (said === 'build' && last?.note.id === note.id && last.said === 'not_useful') {
      const back = await postThought({ action: 'feedback', id: note.id, verdict: 'useful' });
      if (!back.ok) return 'That was not saved. Press it again.';
    }
    if (said === 'build') return pressSolution({ id: note.id, solution: { kind: 'build' } }, 'solve');
    const r = await postThought(said === 'not_now' ? { action: 'reason', thoughtId: note.id, reason: 'not_now' } : { action: 'feedback', id: note.id, verdict: said });
    return r.ok ? null : 'That was not saved. Press it again.';
  }

  async function answer(note: DeskNote, said: Said) {
    if (busy || performance.now() - settledAt < 350) return;
    busy = `${note.id}:${said}`;
    failed = await send(note, said);
    busy = null;
    settledAt = performance.now();
    if (failed) return;
    if (queue.some((n) => n.id === note.id)) {
      queue = queue.filter((n) => n.id !== note.id);
      answered += 1;
    }
    last = { note, said };
    why = '';
    whySaved = false;
    // The button he pressed has gone; keep the keyboard where the news is.
    await tick();
    line?.focus({ preventScroll: true });
  }

  async function sayWhy(e: SubmitEvent, note: DeskNote) {
    e.preventDefault();
    const text = why.trim();
    if (!text || busy) return;
    busy = `${note.id}:why`;
    const r = await postThought({ action: 'feedback', id: note.id, verdict: 'not_useful', note: text });
    busy = null;
    failed = r.ok ? null : 'That was not saved. Press it again.';
    whySaved = r.ok;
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
        <span class="last-t"><strong>{SAID[l.said]}</strong> {l.note.title}</span>
        {#if l.said === 'build'}
          <a class="turn" href="/jkai/daydreams/site">See the queue</a>
        {:else if l.note.idea}
          <button type="button" class="turn" disabled={busy !== null} onclick={() => answer(l.note, 'build')}>Build it after all</button>
        {:else}
          <button type="button" class="turn" disabled={busy !== null} onclick={() => answer(l.note, l.said === 'useful' ? 'not_useful' : 'useful')}>
            {l.said === 'useful' ? 'Not for me after all' : 'Worth knowing after all'}
          </button>
        {/if}
      </p>
      {#if l.note.idea && l.said === 'not_useful'}
        {#if whySaved}
          <p class="quiet" role="status">Thank you. The next review reads that.</p>
        {:else}
          <form class="why" onsubmit={(e) => sayWhy(e, l.note)}>
            <label for="desk-why">No, because</label>
            <input id="desk-why" type="text" maxlength="300" autocomplete="off" bind:value={why} />
            <button type="submit" class="ans" disabled={busy !== null || !why.trim()}>Save</button>
          </form>
        {/if}
      {/if}
    {/if}
    {#each shown as n (n.id)}
      <article class="note">
        <a class="body" href={n.href}>
          <span class="t">{n.title}</span>
          <span class="s" class:idea={n.idea}>{n.line}</span>
        </a>
        <div class="acts" role="group" aria-label="Your answer to: {n.title}">
          {#if n.idea}
            <button type="button" class="ans yes" disabled={busy !== null} onclick={() => answer(n, 'build')}>{busy === `${n.id}:build` ? 'Queuing it…' : 'Build it'}</button>
            <button type="button" class="ans" disabled={busy !== null} onclick={() => answer(n, 'not_now')}>Not now</button>
            <button type="button" class="ans" disabled={busy !== null} onclick={() => answer(n, 'not_useful')}>No</button>
          {:else}
            <button type="button" class="ans yes" disabled={busy !== null} onclick={() => answer(n, 'useful')}>Worth knowing</button>
            <button type="button" class="ans" disabled={busy !== null} onclick={() => answer(n, 'not_useful')}>Not for me</button>
          {/if}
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
        <p class="quiet">Nothing new. It asks its next question within four hours.</p>
      {/if}
    {/each}
    {#if failed}<p class="err" role="alert">{failed}</p>{/if}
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
  .s.idea {
    -webkit-line-clamp: 3;
    line-clamp: 3;
  }
  .why {
    display: flex;
    align-items: center;
    gap: 10px;
    padding: 6px 0 8px;
    border-bottom: 1px solid var(--line-hair);
  }
  .why label {
    flex: none;
    color: var(--text-secondary);
  }
  .why input {
    flex: 1 1 auto;
    min-width: 0;
    min-height: 28px;
    padding: 2px 10px;
    border: 1px solid var(--line-strong);
    border-radius: var(--radius-field);
    background: none;
    color: var(--text-primary);
    font: inherit;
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
  :is(a, button, input):focus-visible {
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
    .last,
    .why {
      flex-wrap: wrap;
    }
    .why input {
      min-height: 44px;
    }
    .why .ans {
      flex: none;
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
