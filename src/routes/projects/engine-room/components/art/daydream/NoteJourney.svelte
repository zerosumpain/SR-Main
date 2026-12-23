<script lang="ts">
  // NoteJourney — one note, carried along the four stages every note shares. The stations are the feature's own stage list; the note slides to whichever is picked, and each station
  // says whose move it is. "Play" walks it from start to finish once, at the reader's request,
  // never on its own.
  import { onDestroy } from 'svelte';
  import { still } from '../../../lib/motion';

  interface Stage { id: string; label: string; text: string; who: 'me' | 'it'; turn: string }
  let { stages }: { stages: Stage[] } = $props();

  let at = $state(0);
  let timer: ReturnType<typeof setInterval> | null = null;
  let playing = $state(false);
  const cur = $derived(stages[at]);
  const pos = $derived(stages.length > 1 ? at / (stages.length - 1) : 0);

  function play() {
    stop();
    at = 0;
    playing = true;
    timer = setInterval(() => {
      if (at >= stages.length - 1) { stop(); return; }
      at += 1;
    }, still() ? 400 : 1700);
  }
  function stop() { if (timer) clearInterval(timer); timer = null; playing = false; }
  onDestroy(stop);
</script>

<div class="nj">
  <div class="nj-way" style="--p:{pos}; --n:{stages.length}">
    <div class="rail"><span class="fill"></span></div>
    <div class="note" aria-hidden="true">
      <svg viewBox="0 0 90 70"><path d="M0 0H66L90 24V70H0Z" fill="var(--c-paper)" /><path d="M66 0V24H90Z" fill="var(--c-pale)" /><path d="M12 16H46V26H12ZM12 38H76V44H12ZM12 52H60V58H12Z" fill="var(--c-ink)" /></svg>
    </div>
    <ol class="stations">
      {#each stages as s, i (s.id)}
        <li>
          <button class:on={i === at} class:past={i < at} aria-pressed={i === at} onclick={() => { stop(); at = i; }}>
            <span class="dot">{i + 1}</span>
            <b>{s.label}</b>
            <span>{s.who === 'me' ? 'my move' : 'its move'}</span>
          </button>
        </li>
      {/each}
    </ol>
  </div>

  <div class="nj-panel" data-ground="cream" aria-live="polite">
    <div class="p-head">
      <p class="label">Stage {at + 1} of {stages.length}</p>
      <p class="title">{cur.label}</p>
      <p class="sub">{cur.turn}</p>
    </div>
    <div class="p-body">
      <p class="say">{cur.text}</p>
      <button class="er-btn" onclick={play} disabled={playing}>{playing ? 'On its way' : at === stages.length - 1 ? 'Play it again' : 'Play the whole journey'}</button>
    </div>
  </div>
</div>

<style>
  .nj-way { position: relative; padding-top: 96px; }
  .rail { position: absolute; left: calc(50% / var(--n)); right: calc(50% / var(--n)); top: 134px; height: 12px; background: var(--c-deep); }
  .fill { position: absolute; inset: 0 auto 0 0; width: calc(100% * var(--p)); background: var(--p-mark); transition: width 0.9s var(--er-ease); }
  .note { position: absolute; top: 0; left: calc(50% / var(--n) + (100% - 100% / var(--n)) * var(--p)); width: 104px; margin-left: -52px; transition: left 0.9s var(--er-ease); }
  .note svg { display: block; width: 100%; animation: hover 2.4s ease-in-out infinite; }
  @keyframes hover { 50% { transform: translateY(-8px) rotate(-3deg); } }

  .stations { list-style: none; margin: 0; padding: 0; display: grid; grid-template-columns: repeat(var(--n), minmax(0, 1fr)); position: relative; }
  .stations button { width: 100%; display: grid; justify-items: center; gap: 8px; background: none; border: none; cursor: pointer; padding: 8px 4px; color: inherit; font: inherit; font-size: var(--fs-body-sm); }
  .dot { width: 72px; height: 72px; border-radius: 50%; display: grid; place-items: center; background: var(--c-deep); font-family: var(--font-display); font-weight: var(--font-display-weight); font-size: var(--fs-display-sm); letter-spacing: var(--tracking-title); transition: background 0.4s, color 0.4s, transform 0.4s var(--er-ease); }
  .past .dot, .on .dot { background: var(--p-mark); color: var(--c-ink); }
  .on .dot { transform: scale(1.18); }
  .stations button:hover .dot { transform: scale(1.1); }
  .stations b { font-family: var(--font-display); font-weight: var(--font-display-weight); font-size: clamp(1.0625rem, 2.4cqi, 2.25rem); line-height: 1; letter-spacing: -0.035em; text-align: center; }

  .nj-panel { margin-top: 30px; display: flex; flex-wrap: wrap; gap: 18px 40px; align-items: center; padding: clamp(20px, 2.6cqi, 36px); }
  .p-head { flex: 1 1 260px; display: grid; gap: 10px; }
  .p-head .title { --title: clamp(2.25rem, 4.6cqi, 4.5rem); }
  .p-body { flex: 1.7 1 320px; display: grid; gap: 16px; justify-items: start; }
  @container (max-width: 620px) {
    .nj-way { padding-top: 78px; }
    .dot { width: 52px; height: 52px; font-size: var(--fs-display-xs); }
    .rail { top: 106px; }
    .note { width: 76px; margin-left: -38px; }
  }
</style>
