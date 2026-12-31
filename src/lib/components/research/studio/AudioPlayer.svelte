<script lang="ts">
  // Chapters read by the browser's own voice. Pause stops the voice and keeps
  // the place, because pausing it in place is unreliable on phones.
  import { onDestroy, onMount } from 'svelte';
  import { speechPieces } from '$lib/research/words/studio';

  let { chapters }: { chapters: Array<{ title: string; text: string }> } = $props();

  let can = $state(true);
  let at = $state(0);
  let playing = $state(false);
  let problem = $state('');
  let piece = 0;
  // Each start has its own number, so a cancelled voice cannot move the place on.
  let turn = 0;

  onMount(() => (can = 'speechSynthesis' in window));
  onDestroy(() => stop());

  function stop() {
    turn++;
    playing = false;
    if (typeof window !== 'undefined') window.speechSynthesis?.cancel();
  }

  function say(mine: number) {
    const pieces = speechPieces(`${chapters[at].title}.\n${chapters[at].text}`);
    if (piece >= pieces.length) {
      if (at + 1 >= chapters.length) {
        playing = false;
        at = 0;
        piece = 0;
        return;
      }
      at++;
      piece = 0;
      return say(mine);
    }
    const u = new SpeechSynthesisUtterance(pieces[piece]);
    u.lang = 'en-GB';
    u.onend = () => {
      if (mine !== turn) return;
      piece++;
      say(mine);
    };
    u.onerror = (e) => {
      if (mine !== turn) return;
      playing = false;
      problem = `This browser could not read it aloud (${e.error}). The text is below.`;
    };
    window.speechSynthesis.speak(u);
  }

  function play(from?: number) {
    stop();
    problem = '';
    if (from !== undefined) {
      at = from;
      piece = 0;
    }
    playing = true;
    say(turn);
  }
</script>

{#if can}
  <div class="row">
    <button type="button" class="btn" onclick={() => (playing ? stop() : play())}>{playing ? 'Pause' : 'Play'}</button>
    <p aria-live="polite">{playing ? 'Reading' : 'Ready at'} chapter {at + 1} of {chapters.length}</p>
  </div>
  <ul>
    {#each chapters as c, i (i)}
      <li><button type="button" class="chapter" aria-current={i === at ? 'true' : undefined} onclick={() => play(i)}>{c.title}</button></li>
    {/each}
  </ul>
{:else}
  <p>This browser cannot read aloud. The text is below.</p>
{/if}
{#if problem}<p class="err" role="alert">{problem}</p>{/if}

<details open={!can}>
  <summary>Read the text</summary>
  {#each chapters as c, i (i)}
    <h3>{c.title}</h3>
    <p class="text">{c.text}</p>
  {/each}
</details>

<style>
  .row { display: flex; flex-wrap: wrap; align-items: center; gap: 12px; margin-bottom: 8px; }
  p { margin: 0 0 8px; font-size: var(--fs-body-sm); line-height: 1.55; }
  .row p { margin: 0; }
  ul { margin: 0 0 12px; padding: 0; list-style: none; }
  .chapter { width: 100%; min-height: 44px; padding: 6px 10px; border: 0; border-top: 1px solid var(--line-strong); background: none; color: var(--text-primary); font: inherit; font-size: var(--fs-body-sm); text-align: left; cursor: pointer; }
  .chapter[aria-current] { font-weight: 700; box-shadow: inset 4px 0 0 var(--accent); }
  .chapter:focus-visible, summary:focus-visible { outline: 2px solid var(--accent); outline-offset: 2px; }
  summary { display: flex; align-items: center; min-height: 44px; cursor: pointer; font-size: var(--fs-body-sm); }
  h3 { margin: 16px 0 6px; font-size: var(--fs-body); font-weight: 700; }
  .text { white-space: pre-wrap; }
  .btn { min-height: 44px; }
  .err { color: var(--error); }
</style>
