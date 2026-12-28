<script lang="ts">
  // Draw & Guess on the TV: a sheet of paper the height of the screen, the
  // drawing arriving on it as it is made, the word above it as blanks. Down
  // the left, who is drawing, the clock and the scores; down the right, the
  // guesses as they land. Drawn from the room's `toScreen` wire alone, which
  // never carries the word before the reveal.
  //
  // The drawing comes as changes (`fold`) and is painted straight on a canvas
  // (`InkPainter`); nothing here runs per frame, for a TV's slow web view.
  import { onMount, untrack } from 'svelte';
  import { flip } from 'svelte/animate';
  import { fade, fly, scale } from 'svelte/transition';
  import { backOut, cubicOut } from 'svelte/easing';
  import { STING, hostLine } from '$lib/games/kelly';
  import type { ScreenRoom } from '$lib/games/draw-guess';
  import { InkPainter, fold, hintWords, type Held } from './ink';

  let { room, skewMs = 0 }: { room: ScreenRoom; skewMs?: number } = $props();

  let now = $state(Date.now());
  let canvas = $state<HTMLCanvasElement | null>(null);

  // Plain handles, never reactive (svelte5-pitfalls §1).
  let held: Held | null = null;
  let heldRoom = '';
  let painter: InkPainter | null = null;

  onMount(() => {
    const ticker = setInterval(() => (now = Date.now()), 250);
    return () => clearInterval(ticker);
  });

  // Every frame's changes go into the held drawing, whether or not the paper is up.
  $effect(() => {
    const id = room.id;
    const wire = room.drawing;
    untrack(() => {
      if (heldRoom !== id) {
        heldRoom = id;
        held = null;
      }
      if (!wire || (held && wire.revision === held.revision)) return;
      held = fold(held, $state.snapshot(wire) as Parameters<typeof fold>[1]);
      painter?.paint(held.strokes);
    });
  });

  $effect(() => {
    const el = canvas;
    if (!el) return;
    painter = new InkPainter(el);
    painter.paint(held?.strokes ?? []);
    const watch = new ResizeObserver(() => {
      if (painter?.fit()) painter.paint(held?.strokes ?? []);
    });
    watch.observe(el);
    return () => {
      watch.disconnect();
      painter = null;
    };
  });

  const turn = $derived(room.turn);
  const secondsLeft = $derived(room.phaseEndsAt === null ? null : Math.max(0, Math.ceil((room.phaseEndsAt - now - skewMs) / 1000)));
  const urgent = $derived(room.phase === 'drawing' && secondsLeft !== null && secondsLeft <= 10);
  const playing = $derived(room.players.filter((p) => p.status === 'joined'));
  const board = $derived([...playing].sort((a, b) => b.score - a.score || a.name.localeCompare(b.name)));
  const guessers = $derived(playing.filter((p) => !p.isDrawing).length);
  const nameOf = (id: string | null | undefined) =>
    room.players.find((p) => p.id === id)?.name ?? room.standings?.find((s) => s.id === id)?.name ?? 'Somebody';
  const drawer = $derived(turn ? nameOf(turn.drawerId) : '');
  const paperUp = $derived(room.phase === 'picking' || room.phase === 'drawing' || room.phase === 'reveal');

  /** The strip over the paper: the blanks while it is drawn, the word at the end. */
  const cells = $derived(turn?.hint ? hintWords(turn.hint) : turn?.word ? hintWords(turn.word) : []);
  const cellCount = $derived(cells.reduce((n, w) => n + w.length + 1, -1));
  const cellSize = $derived(Math.min(4, 46 / Math.max(1, cellCount)));

  /** Newest guess first; the screen holds as many as fit. */
  const feed = $derived(turn ? [...turn.feed].reverse().slice(0, 8) : []);
  const gained = $derived.by(() => {
    const out = new Map<string, number>();
    if (!turn || room.phase === 'picking' || room.phase === 'finished') return out;
    for (const s of turn.solvers) out.set(s.id, s.points);
    if (turn.drawerPoints) out.set(turn.drawerId, turn.drawerPoints);
    return out;
  });
  const verdict = $derived.by(() => {
    if (!turn) return '';
    if (turn.ended === 'left') return `${drawer} left`;
    if (turn.ended === 'solved') return guessers === 1 ? 'Got it!' : 'Everybody got it!';
    if (!turn.solvers.length) return 'Nobody got it!';
    return 'Time’s up!';
  });

  const seed = $derived([...room.id].reduce((n, c) => n + c.charCodeAt(0), 0));
  const winnerLine = $derived.by(() => {
    const top = room.standings?.[0]?.score ?? 0;
    const names = room.winnerIds.map(nameOf);
    if (names.length > 1) return `${names.join(' and ')} draw on ${top}`;
    if (names.length === 1) return `${names[0]} wins with ${top}`;
    return 'Nobody scored';
  });
  const finishLine = $derived.by(() => {
    const names = room.winnerIds.map(nameOf);
    if (names.length > 1) return hostLine('draw', seed);
    if (names.length === 1) return hostLine('winner', seed, names[0]);
    return hostLine('nobody', seed);
  });
  const podium = $derived(room.standings?.slice(0, 3) ?? []);
</script>

<!-- `sr-dark`: the TV is always night, and so is /games/draw-guess on any screen. -->
<div class="dgt sr-dark">
  {#if room.phase === 'finished'}
    <div class="dgt-finish" in:fade={{ duration: 300 }}>
      <p class="dgt-kicker"><span class="dgt-mark">sr.</span> Draw &amp; Guess</p>
      <h1 class="dgt-winner">{winnerLine}</h1>
      <p class="dgt-note">{finishLine}</p>
      <div class="dgt-final">
        <ol class="dgt-podium">
          {#each podium as s, i (s.id)}
            <li class="dgt-step dgt-step-{i + 1}" class:dgt-step-win={room.winnerIds.includes(s.id)} in:fly={{ y: 40, duration: 500, delay: 150 + (2 - i) * 200, easing: cubicOut }}>
              <span class="dgt-step-name">{s.name}</span>
              <span class="dgt-step-block">{s.score}</span>
            </li>
          {/each}
        </ol>
        {#if (room.standings?.length ?? 0) > 3}
          <ol class="dgt-rest" start="4">
            {#each room.standings?.slice(3) ?? [] as s, i (s.id)}
              <li class="dgt-row">
                <span class="dgt-row-place">{i + 4}</span>
                <span class="dgt-row-name">{s.name}</span>
                <span class="dgt-row-score">{s.score}</span>
              </li>
            {/each}
          </ol>
        {/if}
      </div>
    </div>
  {:else if paperUp && turn}
    <aside class="dgt-left">
      <p class="dgt-kicker"><span class="dgt-mark">sr.</span> Drawing {turn.index + 1} of {turn.of}</p>
      {#key turn.index}
        <div class="dgt-who" in:fly={{ x: -30, duration: 350, easing: cubicOut }}>
          <span class="dgt-who-name">{drawer}</span>
          <span class="dgt-who-does">{room.phase === 'picking' ? 'is picking a word' : room.phase === 'drawing' ? 'is drawing' : 'drew it'}</span>
        </div>
      {/key}
      {#if room.phase !== 'reveal'}
        <p class="dgt-clock" class:dgt-clock-urgent={urgent} aria-label="{secondsLeft} seconds left">{secondsLeft ?? ''}</p>
      {/if}
      <div class="dgt-scores">
        {#each board as p (p.id)}
          <div class="dgt-row" class:dgt-row-solved={p.solved} class:dgt-row-drawing={p.isDrawing} animate:flip={{ duration: 500, easing: cubicOut }}>
            <span class="dgt-row-name">{p.name}</span>
            <span class="dgt-row-gain">
              {#if gained.has(p.id)}+{gained.get(p.id)}{:else if p.isDrawing && room.phase !== 'reveal'}<svg viewBox="0 0 24 24" aria-label="drawing"><path d="M3 21l1.2-5L16.5 3.7a1.8 1.8 0 0 1 2.5 0l1.3 1.3a1.8 1.8 0 0 1 0 2.5L8 19.8z" /></svg>{/if}
            </span>
            <span class="dgt-row-score">{p.score}</span>
          </div>
        {/each}
      </div>
    </aside>

    <main class="dgt-centre">
      <div class="dgt-strip" class:dgt-strip-word={room.phase === 'reveal'}>
        {#if room.phase === 'picking'}
          <p class="dgt-strip-text">Get ready to guess</p>
        {:else}
          {#key room.phase}
            <div class="dgt-cells" style:font-size="{cellSize}cqw" in:scale={{ start: 0.8, duration: 350, easing: backOut }} aria-label={turn.word ?? 'The word, in blanks'}>
              {#each cells as word, w (w)}
                <span class="dgt-cell-word">
                  {#each word as ch, i (i)}<span class="dgt-cell" class:dgt-cell-blank={ch === null}>{ch ?? ''}</span>{/each}
                </span>
              {/each}
            </div>
          {/key}
        {/if}
      </div>
      <div class="dgt-paper">
        <canvas bind:this={canvas} class="dgt-canvas" aria-label="The drawing"></canvas>
        {#if room.phase === 'picking'}
          <div class="dgt-pick" in:fade={{ duration: 250 }}>
            <svg viewBox="0 0 120 120" aria-hidden="true">
              <path class="dgt-squiggle" d="M14 96c14-22 22-22 26-8s12 12 20-4 16-14 20 0 12 10 26-6" />
              <path class="dgt-pencil" d="M52 70l5-20L88 19a7 7 0 0 1 10 0l5 5a7 7 0 0 1 0 10L72 65z" />
            </svg>
            <p>{drawer} has three words to choose from</p>
          </div>
        {/if}
      </div>
    </main>

    <aside class="dgt-right">
      {#if room.phase === 'reveal'}
        <div class="dgt-verdict" in:fly={{ y: 30, duration: 400, easing: backOut }}>
          <p class="dgt-verdict-head">{verdict}</p>
          <p class="dgt-note">It was <strong>{turn.word}</strong></p>
          {#each turn.solvers as s, i (s.id)}
            <p class="dgt-bubble dgt-bubble-solved" in:fly={{ x: 30, duration: 300, delay: 150 + i * 90 }}><span class="dgt-bubble-name">{nameOf(s.id)}</span><span>+{s.points}</span></p>
          {/each}
          {#if turn.drawerPoints}
            <p class="dgt-bubble dgt-bubble-close"><span class="dgt-bubble-name">{drawer} drew it</span><span>+{turn.drawerPoints}</span></p>
          {/if}
        </div>
        <p class="dgt-next">
          {#if room.nextDrawerId}Next to draw<strong>{nameOf(room.nextDrawerId)}</strong>{:else}Now for<strong>The scores</strong>{/if}
        </p>
      {:else}
        <p class="dgt-kicker">{room.phase === 'drawing' ? `Guesses · ${turn.solvers.length} of ${guessers} got it` : 'Guesses'}</p>
        {#if !feed.length}
          <p class="dgt-note dgt-waiting">{room.phase === 'drawing' ? 'Type it on your phone. Anything goes.' : 'Phones at the ready.'}</p>
        {/if}
        <div class="dgt-feed" aria-live="polite">
          {#each feed as f (f.n)}
            <p class="dgt-bubble dgt-bubble-{f.kind}" animate:flip={{ duration: 220 }} in:scale={{ start: 0.7, duration: 260, easing: backOut }}>
              {#if f.kind === 'solved'}
                <span class="dgt-bubble-name">{f.name} got it!</span>
              {:else if f.kind === 'close'}
                <span class="dgt-bubble-name">{f.name} is SO close</span>
              {:else}
                <span class="dgt-bubble-by">{f.name}</span><span class="dgt-bubble-text">{f.text}</span>
              {/if}
            </p>
          {/each}
        </div>
      {/if}
    </aside>
  {:else}
    <div class="dgt-ready" in:fade={{ duration: 250 }}>
      <p class="dgt-kicker"><span class="dgt-mark">sr.</span> Draw &amp; Guess</p>
      {#if room.phase === 'countdown'}
        {#if room.nextDrawerId}<h1 class="dgt-winner">{nameOf(room.nextDrawerId)} draws first</h1>{/if}
        {#key secondsLeft}
          <span class="dgt-count" in:scale={{ start: 1.5, duration: 450, easing: cubicOut }}>{secondsLeft || ''}</span>
        {/key}
        <p class="dgt-note">Quickest right guess scores most. The better you draw, the more you score too.</p>
      {:else if room.phase === 'lobby'}
        <h1 class="dgt-winner">One draws, everybody shouts</h1>
        <p class="dgt-note">{playing.map((p) => p.name).join(', ')}</p>
        <p class="dgt-note">Waiting for the host to start.</p>
      {:else}
        <h1 class="dgt-winner">This game has ended</h1>
      {/if}
      <p class="dgt-foot">{STING}</p>
    </div>
  {/if}
</div>

<style>
  .dgt {
    position: absolute;
    inset: 0;
    display: grid;
    grid-template-columns: minmax(0, 1fr) 46.4cqw minmax(0, 1fr);
    gap: 1.8cqw;
    padding: 1.3cqw 1.8cqw;
    font-family: var(--font-body);
    color: var(--chrome-ink);
  }
  .dgt p,
  .dgt h1 {
    margin: 0;
  }
  .dgt-kicker {
    font-family: var(--font-mono);
    font-size: 1.15cqw;
    letter-spacing: 0.12em;
    text-transform: uppercase;
    color: var(--on-ink-70);
    white-space: nowrap;
  }
  .dgt-mark {
    font-family: var(--font-brand);
    text-transform: none;
    letter-spacing: 0;
    color: var(--accent-on-dark);
  }
  .dgt-note {
    font-size: 1.7cqw;
    line-height: 1.3;
    color: var(--on-ink-80);
  }
  .dgt-note strong {
    color: var(--accent-on-dark);
  }

  /* Left: who, the clock, the scores. */
  .dgt-left,
  .dgt-right {
    display: flex;
    flex-direction: column;
    gap: 1cqw;
    min-width: 0;
    min-height: 0;
  }
  .dgt-who {
    display: flex;
    flex-direction: column;
  }
  .dgt-who-name {
    font-family: var(--font-display);
    font-weight: var(--font-display-weight);
    font-size: 3.2cqw;
    line-height: 1.1;
    letter-spacing: -0.02em;
    white-space: nowrap;
    overflow: hidden;
    text-overflow: ellipsis;
  }
  .dgt-who-does {
    font-size: 1.7cqw;
    color: var(--on-ink-80);
  }
  .dgt p.dgt-clock {
    font-family: var(--font-display);
    font-weight: var(--font-display-weight);
    font-size: 9cqw;
    line-height: 0.95;
    letter-spacing: -0.04em;
    font-variant-numeric: tabular-nums;
  }
  .dgt p.dgt-clock-urgent {
    color: var(--accent-on-dark);
  }
  .dgt-scores {
    margin-top: auto;
    display: grid;
    gap: 0.4cqw;
  }
  .dgt-row {
    display: grid;
    grid-template-columns: minmax(0, 1fr) auto 3.2cqw;
    align-items: center;
    gap: 0.8cqw;
    height: 3.3cqw;
    padding: 0 1cqw;
    border-radius: 2px;
    background: var(--on-ink-05);
  }
  .dgt-row-drawing {
    background: var(--on-ink-14);
  }
  .dgt-row-solved {
    background: var(--success);
    color: var(--chrome-bg);
  }
  .dgt-row-name {
    font-family: var(--font-display);
    font-weight: var(--font-display-weight);
    font-size: 1.75cqw;
    line-height: 1.2;
    white-space: nowrap;
    overflow: hidden;
    text-overflow: ellipsis;
  }
  .dgt-row-gain {
    font-family: var(--font-mono);
    font-size: 1.4cqw;
    font-weight: 700;
  }
  .dgt-row-gain svg {
    display: block;
    width: 1.6cqw;
    fill: var(--accent-on-dark);
  }
  .dgt-row-score,
  .dgt-row-place {
    font-family: var(--font-display);
    font-weight: var(--font-display-weight);
    font-size: 1.9cqw;
    text-align: right;
    font-variant-numeric: tabular-nums;
  }

  /* Centre: the word and the paper. */
  .dgt-centre {
    display: grid;
    grid-template-rows: 6cqw 46.4cqw;
    gap: 1.2cqw;
    min-width: 0;
  }
  .dgt-strip {
    display: grid;
    place-items: center;
    border-radius: 2px;
    background: var(--on-ink-08);
    overflow: hidden;
  }
  .dgt-strip-word {
    background: var(--accent);
    color: var(--chrome-bg);
  }
  .dgt-strip-text {
    font-family: var(--font-display);
    font-weight: var(--font-display-weight);
    font-size: 2.4cqw;
  }
  .dgt-cells {
    display: flex;
    gap: 0.9em;
  }
  .dgt-cell-word {
    display: flex;
    gap: 0.16em;
  }
  .dgt-cell {
    width: 0.74em;
    height: 1em;
    font-family: var(--font-display);
    font-weight: var(--font-display-weight);
    line-height: 0.96;
    text-align: center;
    text-transform: uppercase;
    border-bottom: 0.09em solid transparent;
  }
  .dgt-strip:not(.dgt-strip-word) .dgt-cell {
    color: var(--accent-on-dark);
  }
  .dgt-cell-blank {
    border-bottom-color: var(--chrome-ink);
  }
  .dgt-paper {
    position: relative;
    border-radius: 2px;
    overflow: hidden;
    background: #fbf7ef;
  }
  .dgt-canvas {
    display: block;
    width: 100%;
    height: 100%;
  }
  .dgt-pick {
    position: absolute;
    inset: 0;
    display: flex;
    flex-direction: column;
    align-items: center;
    justify-content: center;
    gap: 1.6cqw;
    color: #1f1b16;
    font-family: var(--font-display);
    font-weight: var(--font-display-weight);
    font-size: 2cqw;
  }
  .dgt-pick svg {
    width: 20cqw;
  }
  .dgt-squiggle {
    fill: none;
    stroke: #c8372d;
    stroke-width: 5;
    stroke-linecap: round;
  }
  .dgt-pencil {
    fill: #e3b22b;
    stroke: #1f1b16;
    stroke-width: 3;
    stroke-linejoin: round;
  }

  /* Right: the guesses, or what the drawing was worth. */
  .dgt-waiting {
    padding-top: 0.6cqw;
  }
  .dgt-feed,
  .dgt-verdict {
    display: flex;
    flex-direction: column;
    gap: 0.7cqw;
    min-height: 0;
  }
  .dgt-feed {
    flex: 1;
    overflow: hidden;
  }
  .dgt .dgt-bubble {
    flex: none;
    padding: 0.7cqw 1.1cqw;
    border-radius: 2px;
    background: var(--on-ink-08);
    font-size: 2cqw;
    line-height: 1.15;
    overflow: hidden;
  }
  .dgt-bubble-by {
    display: block;
    font-size: 1.25cqw;
    color: var(--on-ink-70);
  }
  .dgt-bubble-text {
    display: block;
    font-family: var(--font-display);
    font-weight: var(--font-display-weight);
    white-space: nowrap;
    overflow: hidden;
    text-overflow: ellipsis;
  }
  .dgt-bubble-name {
    font-family: var(--font-display);
    font-weight: var(--font-display-weight);
    overflow: hidden;
    text-overflow: ellipsis;
  }
  .dgt .dgt-bubble-solved {
    background: var(--success);
    color: var(--chrome-bg);
  }
  .dgt .dgt-bubble-close {
    background: var(--accent);
    color: var(--chrome-bg);
  }
  .dgt-verdict .dgt-bubble {
    display: flex;
    justify-content: space-between;
    gap: 1cqw;
    font-size: 1.8cqw;
    white-space: nowrap;
  }
  .dgt .dgt-verdict-head {
    font-family: var(--font-display);
    font-weight: var(--font-display-weight);
    font-size: 3.2cqw;
    line-height: 1.05;
    letter-spacing: -0.02em;
  }
  .dgt .dgt-next {
    margin-top: auto;
    font-size: 1.7cqw;
    color: var(--on-ink-80);
  }
  .dgt-next strong {
    display: block;
    font-family: var(--font-display);
    font-weight: var(--font-display-weight);
    font-size: 3.2cqw;
    line-height: 1.15;
    color: var(--accent-on-dark);
    white-space: nowrap;
    overflow: hidden;
    text-overflow: ellipsis;
  }

  /* Before and after. */
  .dgt-ready,
  .dgt-finish {
    grid-column: 1 / -1;
    display: flex;
    flex-direction: column;
    align-items: center;
    gap: 1.4cqw;
    text-align: center;
    min-height: 0;
  }
  .dgt-ready {
    justify-content: center;
  }
  .dgt-finish {
    padding-top: 2cqw;
  }
  .dgt .dgt-winner {
    font-family: var(--font-display);
    font-weight: var(--font-display-weight);
    font-size: 5.2cqw;
    line-height: 1.05;
    letter-spacing: -0.03em;
  }
  .dgt-count {
    font-family: var(--font-display);
    font-weight: var(--font-display-weight);
    font-size: 15cqw;
    line-height: 1.1;
    color: var(--accent-on-dark);
  }
  .dgt .dgt-foot {
    margin-top: 2cqw;
    font-family: var(--font-mono);
    font-size: 1.1cqw;
    color: var(--on-ink-55);
  }
  .dgt-final {
    display: flex;
    align-items: flex-end;
    justify-content: center;
    gap: 4cqw;
    width: 100%;
  }
  .dgt-podium,
  .dgt-rest {
    list-style: none;
    margin: 0;
    padding: 0;
  }
  .dgt-podium {
    display: flex;
    align-items: flex-end;
    gap: 1.2cqw;
  }
  .dgt-step {
    display: flex;
    flex-direction: column;
    gap: 0.8cqw;
    width: 15cqw;
  }
  .dgt-step-1 {
    order: 2;
  }
  .dgt-step-2 {
    order: 1;
  }
  .dgt-step-3 {
    order: 3;
  }
  .dgt-step-name {
    font-family: var(--font-display);
    font-weight: var(--font-display-weight);
    font-size: 2.2cqw;
    white-space: nowrap;
    overflow: hidden;
    text-overflow: ellipsis;
  }
  .dgt-step-block {
    display: grid;
    place-items: center;
    height: 8cqw;
    border-radius: 2px 2px 0 0;
    background: var(--on-ink-14);
    font-family: var(--font-display);
    font-weight: var(--font-display-weight);
    font-size: 5cqw;
  }
  .dgt-step-1 .dgt-step-block {
    height: 18cqw;
  }
  .dgt-step-2 .dgt-step-block {
    height: 12.5cqw;
  }
  .dgt-step-win .dgt-step-block {
    background: var(--accent);
    color: var(--chrome-bg);
  }
  .dgt-rest {
    display: grid;
    gap: 0.5cqw;
    width: 24cqw;
    text-align: left;
  }
  .dgt-rest .dgt-row {
    grid-template-columns: 2cqw minmax(0, 1fr) 3.2cqw;
  }
</style>
