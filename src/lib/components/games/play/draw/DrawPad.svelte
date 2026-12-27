<script lang="ts">
  // Draw & Guess on a phone at the TV. The drawer picks one of three words and
  // draws on a sheet as wide as the phone; every line goes to the server in
  // pieces while the finger is still down (`InkSender`), and the TV shows it.
  // Everybody else has one text box, near the top of the page so the keyboard
  // never covers it, and is told at once whether a guess was right or close.
  // Drives the wire from `toWire` in $lib/games/draw-guess.
  import { onMount, untrack } from 'svelte';
  import type { Color, Stroke, Width, WireRoom } from '$lib/games/draw-guess';
  import { CANVAS, INK, InkPainter, addPoints, copyStrokes, fold, hintWords, inkName, type Held } from '../../draw/ink';
  import { PlayError, playAct } from '../play-stream';
  import { InkSender, POINT_GAP_MS } from './sender';

  let { code, room, skewMs = 0 }: { code: string; room: WireRoom; skewMs?: number } = $props();

  let now = $state(Date.now());
  let canvas = $state<HTMLCanvasElement | null>(null);
  let color = $state<Color>('black');
  let width = $state<Width>(14);
  let strokeCount = $state(0);
  let clearAsked = $state(false);
  let picked = $state<number | null>(null);
  let guessText = $state('');
  let toast = $state<{ text: string; key: number } | null>(null);

  // Plain handles, never reactive (svelte5-pitfalls §1).
  let held: Held | null = null;
  let heldRoom = '';
  let painter: InkPainter | null = null;
  /** The sheet as this phone has drawn it: ahead of the server while ink is on its way. */
  let sheet: Stroke[] = [];
  let nextId = 1;
  let pen: { pointer: number; id: number; color: Color; width: Width; at: number; tip: [number, number]; pending: boolean } | null = null;
  let toastTimer: ReturnType<typeof setTimeout> | null = null;
  let clearTimer: ReturnType<typeof setTimeout> | null = null;
  let guessTimer: ReturnType<typeof setTimeout> | null = null;
  let guessQueue: string[] = [];
  let guessing = false;
  let toastSeq = 0;

  /** The rules want guesses 700 ms apart; a fast typist's wait here rather than being refused. */
  const GUESS_GAP_MS = 750;

  const sender = new InkSender({
    send: async (body) => (await playAct<WireRoom>(code, body)).drawing?.revision ?? null,
    retry: (err) => err instanceof PlayError && (err.status === 0 || err.status === 429 || err.status >= 500),
    refused: (err) => {
      // The clock beat the last bit of ink: nothing to say.
      if (room.phase === 'drawing') say((err as Error).message);
    },
    idle: () => adopt(),
  });

  onMount(() => {
    const ticker = setInterval(() => (now = Date.now()), 250);
    return () => {
      clearInterval(ticker);
      sender.reset();
      for (const t of [toastTimer, clearTimer, guessTimer]) if (t) clearTimeout(t);
    };
  });

  const turn = $derived(room.turn);
  const drawing = $derived(turn?.drawerId === room.meId);
  const me = $derived(room.players.find((p) => p.id === room.meId) ?? null);
  const drawer = $derived(room.players.find((p) => p.id === turn?.drawerId)?.name ?? 'Somebody');
  const guessers = $derived(room.players.filter((p) => p.status === 'joined' && !p.isDrawing).length);
  const secondsLeft = $derived(room.phaseEndsAt ? Math.max(0, Math.ceil((room.phaseEndsAt - now - skewMs) / 1000)) : 0);
  const urgent = $derived(room.phase === 'drawing' && secondsLeft <= 10);
  const mine = $derived(turn?.solvers.find((s) => s.id === room.meId) ?? null);
  const cells = $derived(turn?.hint ? hintWords(turn.hint) : []);
  const letters = $derived(cells.map((w) => w.filter((c) => c !== '-').length).join(' + '));
  /** What I have guessed at this drawing, newest first. */
  const myGuesses = $derived((turn?.feed ?? []).filter((f) => f.playerId === room.meId && f.kind !== 'solved').reverse());
  const last = $derived(myGuesses[0] ?? null);
  /** Changes with each drawing, so what belonged to the last one is dropped. */
  const turnKey = $derived(`${room.id}:${turn?.index ?? -1}`);

  $effect(() => {
    void turnKey;
    untrack(() => {
      sender.reset();
      pen = null;
      picked = null;
      clearAsked = false;
      guessText = '';
      guessQueue = [];
      color = 'black';
      width = 14;
    });
  });

  // The server's drawing, held beside this phone's own sheet.
  $effect(() => {
    const id = room.id;
    const wire = room.drawing;
    untrack(() => {
      if (heldRoom !== id) {
        heldRoom = id;
        held = null;
        sender.acked = 0;
      }
      if (!wire || (held && wire.revision === held.revision)) return;
      held = fold(held, $state.snapshot(wire) as Parameters<typeof fold>[1]);
      adopt();
    });
  });

  /**
   * Take the server's drawing as this phone's sheet, once nothing of its own is
   * still on the way: after a reload, and to agree again after a bad connection.
   */
  function adopt() {
    if (!held || pen || !sender.isIdle || held.revision < sender.acked) return;
    sender.acked = held.revision;
    sheet = copyStrokes(held.strokes);
    nextId = Math.max(nextId, ...sheet.map((s) => s.id + 1));
    strokeCount = sheet.length;
    painter?.paint(sheet);
  }

  $effect(() => {
    const el = canvas;
    if (!el) return;
    painter = new InkPainter(el);
    painter.paint(sheet);
    const watch = new ResizeObserver(() => {
      if (painter?.fit()) painter.paint(sheet);
    });
    watch.observe(el);
    return () => {
      watch.disconnect();
      painter = null;
    };
  });

  function point(e: PointerEvent): [number, number] {
    const box = (e.currentTarget as HTMLElement).getBoundingClientRect();
    const q = (v: number, size: number) => Math.min(CANVAS, Math.max(0, Math.round((v / size) * CANVAS)));
    return [q(e.clientX - box.left, box.width), q(e.clientY - box.top, box.height)];
  }

  function ink(p: [number, number]) {
    if (!pen) return;
    pen.pending = false;
    addPoints(sheet, pen.id, pen.color, pen.width, [p]);
    painter?.paint(sheet);
    sender.ink(pen.id, pen.color, pen.width, [p]);
  }

  function onDown(e: PointerEvent) {
    // One finger draws; a palm or a second finger is not a line.
    if (pen || (e.pointerType === 'mouse' && e.button !== 0)) return;
    e.preventDefault();
    (e.currentTarget as HTMLElement).setPointerCapture(e.pointerId);
    (document.activeElement as HTMLElement | null)?.blur?.();
    const p = point(e);
    pen = { pointer: e.pointerId, id: nextId++, color, width, at: e.timeStamp, tip: p, pending: false };
    clearAsked = false;
    ink(p);
    strokeCount = sheet.length;
  }

  function onMove(e: PointerEvent) {
    if (!pen || e.pointerId !== pen.pointer) return;
    const p = point(e);
    if (p[0] === pen.tip[0] && p[1] === pen.tip[1]) return;
    pen.tip = p;
    pen.pending = true;
    if (e.timeStamp - pen.at < POINT_GAP_MS) return;
    pen.at = e.timeStamp;
    ink(p);
  }

  function onUp(e: PointerEvent) {
    if (!pen || e.pointerId !== pen.pointer) return;
    // Where the finger left the paper, if the last move came too soon to count.
    if (pen.pending) ink(pen.tip);
    pen = null;
    adopt();
  }

  function undo() {
    if (pen || !sheet.length) return;
    sheet.pop();
    strokeCount = sheet.length;
    painter?.paint(sheet);
    sender.undo();
  }

  function clearSheet() {
    if (pen || !sheet.length) return;
    if (clearTimer) clearTimeout(clearTimer);
    if (!clearAsked) {
      clearAsked = true;
      clearTimer = setTimeout(() => (clearAsked = false), 2500);
      return;
    }
    clearAsked = false;
    sheet = [];
    strokeCount = 0;
    painter?.paint(sheet);
    sender.clear();
  }

  async function pickWord(index: number) {
    if (picked !== null) return;
    picked = index;
    navigator.vibrate?.(20);
    try {
      await playAct(code, { action: 'pick', index });
    } catch (err) {
      picked = null;
      if (room.phase === 'picking') say((err as Error).message);
    }
  }

  function onGuess(e: SubmitEvent) {
    e.preventDefault();
    const text = guessText.trim();
    if (!text) return;
    guessText = '';
    guessQueue.push(text);
    void sendGuesses();
  }

  async function sendGuesses() {
    if (guessing || guessTimer) return;
    const text = guessQueue.shift();
    if (text === undefined) return;
    guessing = true;
    const key = turnKey;
    try {
      const out = await playAct<WireRoom>(code, { action: 'guess', text, since: held?.revision });
      const got = out.turn?.solvers.some((s) => s.id === out.meId);
      if (got) {
        guessQueue = [];
        navigator.vibrate?.([40, 40, 120]);
      } else if (out.turn?.feed.filter((f) => f.playerId === out.meId).at(-1)?.kind === 'close') navigator.vibrate?.([30, 30, 30]);
    } catch (err) {
      if (key === turnKey && room.phase === 'drawing' && !mine) {
        say((err as Error).message);
        // Not lost: back in the box, unless something else has been typed.
        if (err instanceof PlayError && err.status !== 400 && !guessText) guessText = text;
      }
    }
    guessing = false;
    guessTimer = setTimeout(() => {
      guessTimer = null;
      void sendGuesses();
    }, GUESS_GAP_MS);
  }

  function say(text: string) {
    toast = { text, key: ++toastSeq };
    if (toastTimer) clearTimeout(toastTimer);
    toastTimer = setTimeout(() => (toast = null), 2600);
  }

  const ordinal = (n: number) => {
    const t = n % 100;
    if (t >= 11 && t <= 13) return `${n}th`;
    return `${n}${['th', 'st', 'nd', 'rd'][n % 10] ?? 'th'}`;
  };
  const myRank = $derived.by(() => {
    const list = room.standings ?? [];
    const row = list.find((s) => s.id === room.meId);
    return row ? list.findIndex((s) => s.score === row.score) + 1 : null;
  });
  const myGain = $derived(drawing ? (turn?.drawerPoints ?? 0) : (mine?.points ?? 0));
</script>

<!-- `sr-dark`: the join page is night-coloured, so the pad takes the palette that reads on it. -->
<div class="dgp sr-dark">
  {#if room.phase === 'countdown'}
    <section class="dgp-centre">
      <p class="dgp-kicker">Draw &amp; Guess</p>
      <p class="dgp-huge">{Math.max(1, secondsLeft)}</p>
      <p class="dgp-lead">Take turns to draw. Everyone else guesses, fast.</p>
    </section>
  {:else if room.phase === 'picking' && turn}
    {#if drawing}
      <section class="dgp-pick">
        <p class="dgp-kicker">Your turn · {secondsLeft}s to pick</p>
        <h1 class="dgp-title">What will you draw?</h1>
        {#each turn.choices ?? [] as word, i (word)}
          <button type="button" class="dgp-word" class:dgp-word-on={picked === i} disabled={picked !== null} onclick={() => pickWord(i)}>{word}</button>
        {/each}
        <p class="dgp-lead dgp-quiet">Keep your screen to yourself. No letters or numbers!</p>
      </section>
    {:else}
      <section class="dgp-centre">
        <p class="dgp-kicker">Drawing {turn.index + 1} of {turn.of}</p>
        <h1 class="dgp-title">{drawer} is picking a word</h1>
        <p class="dgp-lead">Watch the TV. Your box to guess in comes up here.</p>
      </section>
    {/if}
  {:else if room.phase === 'drawing' && turn && drawing}
    <header class="dgp-bar">
      <p class="dgp-bar-word"><span class="dgp-kicker">Draw</span>{turn.word}</p>
      <p class="dgp-clock" class:dgp-clock-urgent={urgent}>{secondsLeft}</p>
    </header>
    <div class="dgp-sheet">
      <canvas
        bind:this={canvas}
        class="dgp-canvas"
        aria-label="Draw here"
        onpointerdown={onDown}
        onpointermove={onMove}
        onpointerup={onUp}
        onpointercancel={onUp}
        oncontextmenu={(e) => e.preventDefault()}
      ></canvas>
    </div>
    <!-- Picked as the finger lands (the click is for a keyboard), so the very next touch draws in it. -->
    <div class="dgp-inks" role="group" aria-label="Colours">
      {#each room.palette as c (c)}
        <button type="button" class="dgp-ink" class:dgp-ink-on={color === c} aria-label={inkName(c)} aria-pressed={color === c} onpointerdown={() => (color = c)} onclick={() => (color = c)}>
          {#if c === 'white'}
            <svg viewBox="0 0 24 24" aria-hidden="true"><path d="M9 20h11M4.6 14.6l8.5-8.9a2 2 0 0 1 2.9 0l3.4 3.5a2 2 0 0 1 0 2.8L11.6 20H8.2l-3.6-3.6a1.3 1.3 0 0 1 0-1.8zM9 10l6 6" /></svg>
          {:else}
            <span style:background={INK[c]}></span>
          {/if}
        </button>
      {/each}
    </div>
    <div class="dgp-tools">
      <div class="dgp-widths" role="group" aria-label="Pen size">
        {#each room.widths as w, i (w)}
          <button type="button" class="dgp-tool" class:dgp-tool-on={width === w} aria-label={['Thin', 'Medium', 'Thick'][i]} aria-pressed={width === w} onpointerdown={() => (width = w)} onclick={() => (width = w)}>
            <span class="dgp-dot" style:width="{[5, 11, 22][i]}px"></span>
          </button>
        {/each}
      </div>
      <button type="button" class="dgp-tool dgp-tool-text" disabled={!strokeCount} onclick={undo}>Undo</button>
      <button type="button" class="dgp-tool dgp-tool-text" class:dgp-tool-sure={clearAsked} disabled={!strokeCount} onclick={clearSheet}>{clearAsked ? 'Sure?' : 'Clear'}</button>
    </div>
    <p class="dgp-lead dgp-quiet dgp-count">{turn.solvers.length} of {guessers} got it</p>
  {:else if room.phase === 'drawing' && turn}
    <header class="dgp-bar">
      <p class="dgp-kicker">{drawer} is drawing</p>
      <p class="dgp-clock" class:dgp-clock-urgent={urgent}>{secondsLeft}</p>
    </header>
    {#if mine}
      <section class="dgp-got">
        <h1 class="dgp-title">You got it!</h1>
        <p class="dgp-got-word">{turn.word}</p>
        <p class="dgp-got-points">+{mine.points}</p>
        <p class="dgp-lead">Keep it to yourself.</p>
      </section>
    {:else}
      <div class="dgp-cells" aria-label="{letters} letters">
        {#each cells as word, w (w)}
          <span class="dgp-cell-word">
            {#each word as ch, i (i)}<span class="dgp-cell" class:dgp-cell-blank={ch === null}>{ch ?? ''}</span>{/each}
          </span>
        {/each}
        <span class="dgp-kicker">{letters} letters</span>
      </div>
      <form class="dgp-form" onsubmit={onGuess}>
        <input
          class="dgp-input"
          bind:value={guessText}
          maxlength="40"
          placeholder="What is it?"
          aria-label="Your guess"
          autocomplete="off"
          autocapitalize="none"
          autocorrect="off"
          spellcheck="false"
          enterkeyhint="send"
        />
        <!-- Pressing it must not take the focus, or the keyboard shuts after every guess. -->
        <button type="submit" class="dgp-send" onpointerdown={(e) => e.preventDefault()} disabled={!guessText.trim()}>Guess</button>
      </form>
      <div class="dgp-feedback" aria-live="polite">
        {#if last}
          {#key last.n}
            {#if last.kind === 'close'}
              <p class="dgp-close"><strong>So close!</strong> “{last.text}” is nearly it.</p>
            {:else}
              <p class="dgp-wrong">Not “{last.text}”.</p>
            {/if}
          {/key}
        {:else}
          <p class="dgp-lead dgp-quiet">Guess as often as you like.</p>
        {/if}
      </div>
      {#if myGuesses.length > 1}
        <ul class="dgp-tried" aria-label="Already tried">
          {#each myGuesses.slice(1, 13) as g (g.n)}<li class:dgp-tried-close={g.kind === 'close'}>{g.text}</li>{/each}
        </ul>
      {/if}
    {/if}
  {:else if room.phase === 'reveal' && turn}
    <section class="dgp-centre">
      <p class="dgp-kicker">It was</p>
      <h1 class="dgp-title dgp-answer">{turn.word}</h1>
      <p class="dgp-huge" class:dgp-none={!myGain}>+{myGain}</p>
      <p class="dgp-lead">
        {#if drawing}{turn.solvers.length ? `${turn.solvers.length} of ${guessers} got your drawing.` : 'Nobody got it. Tough crowd.'}{:else if mine}Well guessed.{:else}Not this time.{/if}
      </p>
      <p class="dgp-lead dgp-quiet">{me?.score ?? 0} points so far</p>
    </section>
  {:else if room.phase === 'finished'}
    <section class="dgp-finish">
      <p class="dgp-kicker">Game over</p>
      <h1 class="dgp-title">{#if room.winnerIds.includes(room.meId)}You win!{:else if myRank}{ordinal(myRank)}{:else}Finished{/if}</h1>
      <ol class="dgp-list">
        {#each room.standings ?? [] as s, i (s.id)}
          <li class:dgp-mine={s.id === room.meId}><span>{i + 1}. {s.name}</span><span>{s.score}</span></li>
        {/each}
      </ol>
    </section>
  {:else}
    <section class="dgp-centre">
      <p class="dgp-kicker">Draw &amp; Guess</p>
      <p class="dgp-lead">{room.phase === 'lobby' ? 'Waiting for the TV to start…' : 'This game has ended.'}</p>
    </section>
  {/if}

  {#if toast}
    {#key toast.key}
      <p class="dgp-toast" role="status">{toast.text}</p>
    {/key}
  {/if}
</div>

<style>
  .dgp {
    display: flex;
    flex-direction: column;
    gap: 10px;
    padding: 8px 0 20px;
    color: var(--chrome-ink);
  }
  .dgp p,
  .dgp h1 {
    margin: 0;
  }
  .dgp-centre {
    min-height: 60dvh;
    display: flex;
    flex-direction: column;
    align-items: center;
    justify-content: center;
    gap: 12px;
    text-align: center;
  }
  .dgp-pick,
  .dgp-finish {
    display: flex;
    flex-direction: column;
    gap: 14px;
    padding-top: 16px;
  }
  .dgp-kicker {
    font-family: var(--font-mono);
    font-size: var(--fs-label-xs);
    font-weight: 400;
    letter-spacing: 0.1em;
    text-transform: uppercase;
    color: var(--on-ink-70);
  }
  .dgp-title {
    font-family: var(--font-display);
    font-weight: var(--font-display-weight);
    font-size: 2.25rem;
    line-height: 1.05;
    letter-spacing: -0.02em;
  }
  .dgp-answer {
    font-size: 3rem;
    text-transform: capitalize;
    overflow-wrap: anywhere;
  }
  .dgp-lead {
    font-family: var(--font-body);
    font-size: var(--fs-body);
    color: var(--on-ink-80);
  }
  .dgp-quiet {
    color: var(--on-ink-70);
  }
  .dgp-huge {
    font-family: var(--font-display);
    font-weight: var(--font-display-weight);
    font-size: 6rem;
    line-height: 1;
    color: var(--accent-on-dark);
    font-variant-numeric: tabular-nums;
  }
  .dgp-none {
    color: var(--on-ink-55);
  }
  .dgp-word {
    min-height: 84px;
    padding: 12px 16px;
    border: 2px solid var(--on-ink-30);
    border-radius: 2px;
    background: var(--on-ink-05);
    color: var(--chrome-ink);
    font-family: var(--font-display);
    font-weight: var(--font-display-weight);
    font-size: 1.75rem;
    text-transform: capitalize;
    touch-action: manipulation;
  }
  .dgp-word-on {
    border-color: var(--accent);
    background: var(--accent);
    color: var(--chrome-bg);
  }

  .dgp-bar {
    display: flex;
    align-items: center;
    justify-content: space-between;
    gap: 12px;
    min-height: 44px;
  }
  .dgp-bar-word {
    display: flex;
    align-items: baseline;
    gap: 10px;
    font-family: var(--font-display);
    font-weight: var(--font-display-weight);
    font-size: 1.6rem;
    line-height: 1.1;
    text-transform: capitalize;
  }
  .dgp-clock {
    font-family: var(--font-display);
    font-weight: var(--font-display-weight);
    font-size: 2.2rem;
    line-height: 1;
    font-variant-numeric: tabular-nums;
  }
  .dgp-clock-urgent {
    color: var(--accent-on-dark);
  }

  /* The sheet runs to both edges of the phone (the page pads by 16px). */
  .dgp-sheet {
    align-self: center;
    width: min(calc(100% + 32px), 100dvh - 260px);
    min-width: min(100%, 280px);
    margin: 0 -16px;
    aspect-ratio: 1;
    background: #fbf7ef;
  }
  .dgp-canvas {
    display: block;
    width: 100%;
    height: 100%;
    touch-action: none;
    user-select: none;
    -webkit-user-select: none;
    -webkit-touch-callout: none;
    -webkit-tap-highlight-color: transparent;
    cursor: crosshair;
  }
  .dgp-inks {
    display: grid;
    grid-template-columns: repeat(9, minmax(0, 1fr));
    gap: 2px;
  }
  .dgp-ink {
    display: grid;
    place-items: center;
    height: 44px;
    padding: 0;
    border: 2px solid transparent;
    border-radius: 2px;
    background: none;
    touch-action: manipulation;
  }
  .dgp-ink span {
    width: 28px;
    height: 28px;
    border-radius: 100px;
    box-shadow: 0 0 0 1px var(--on-ink-45);
  }
  .dgp-ink svg {
    width: 28px;
    fill: none;
    stroke: var(--chrome-ink);
    stroke-width: 1.8;
    stroke-linejoin: round;
    stroke-linecap: round;
  }
  .dgp-ink-on {
    border-color: var(--chrome-ink);
    background: var(--on-ink-12);
  }
  .dgp-tools,
  .dgp-widths {
    display: flex;
    gap: 6px;
  }
  .dgp-tool {
    display: grid;
    place-items: center;
    min-width: 50px;
    height: 50px;
    padding: 0;
    border: 2px solid var(--on-ink-16);
    border-radius: 2px;
    background: none;
    color: var(--chrome-ink);
    touch-action: manipulation;
  }
  .dgp-tool-on {
    border-color: var(--chrome-ink);
    background: var(--on-ink-12);
  }
  .dgp-tool-text {
    flex: 1;
    font-family: var(--font-body);
    font-size: var(--fs-body);
    font-weight: 600;
  }
  .dgp-tool:disabled {
    opacity: 0.4;
  }
  .dgp-tool-sure {
    border-color: var(--error);
    background: var(--error);
    color: var(--chrome-bg);
  }
  .dgp-dot {
    aspect-ratio: 1;
    border-radius: 100px;
    background: var(--chrome-ink);
  }
  .dgp-count {
    text-align: center;
  }

  /* Guessing: the box is the third thing on the page, so the keyboard comes up under it. */
  .dgp-cells {
    display: flex;
    flex-wrap: wrap;
    align-items: baseline;
    gap: 8px 16px;
    font-size: 1.6rem;
  }
  .dgp-cell-word {
    display: flex;
    gap: 4px;
  }
  .dgp-cell {
    width: 0.78em;
    height: 1.25em;
    font-family: var(--font-display);
    font-weight: var(--font-display-weight);
    line-height: 1.2;
    text-align: center;
    text-transform: uppercase;
    color: var(--accent-on-dark);
    border-bottom: 3px solid transparent;
  }
  .dgp-cell-blank {
    border-bottom-color: var(--chrome-ink);
  }
  .dgp-form {
    display: flex;
    gap: 8px;
  }
  .dgp-input {
    flex: 1;
    min-width: 0;
    height: 60px;
    padding: 0 14px;
    border: 2px solid var(--on-ink-45);
    border-radius: 2px;
    background: transparent;
    color: var(--chrome-ink);
    font-family: var(--font-body);
    font-size: 1.4rem;
  }
  .dgp-input::placeholder {
    color: var(--on-ink-55);
  }
  .dgp-input:focus {
    outline: none;
    border-color: var(--accent-on-dark);
  }
  .dgp-send {
    padding: 0 18px;
    border: 0;
    border-radius: 2px;
    background: var(--accent);
    color: var(--chrome-bg);
    font-family: var(--font-display);
    font-weight: var(--font-display-weight);
    font-size: 1.15rem;
    touch-action: manipulation;
  }
  .dgp-send:disabled {
    background: var(--on-ink-12);
    color: var(--on-ink-55);
  }
  .dgp-feedback {
    min-height: 54px;
    font-family: var(--font-body);
    font-size: 1.2rem;
  }
  .dgp-feedback p {
    padding: 12px 14px;
  }
  .dgp-feedback .dgp-quiet {
    padding-left: 0;
  }
  .dgp-wrong {
    background: var(--on-ink-08);
    animation: dgp-shake 260ms ease-out;
  }
  .dgp-close {
    background: var(--accent);
    color: var(--chrome-bg);
    animation: dgp-shake 420ms ease-out;
  }
  .dgp-tried {
    list-style: none;
    margin: 0;
    padding: 0;
    display: flex;
    flex-wrap: wrap;
    gap: 6px;
  }
  .dgp-tried li {
    padding: 4px 10px;
    border: 1px solid var(--on-ink-30);
    border-radius: 2px;
    font-family: var(--font-body);
    font-size: var(--fs-body-sm);
    color: var(--on-ink-70);
  }
  .dgp-tried li.dgp-tried-close {
    border-color: var(--accent-on-dark);
    color: var(--accent-on-dark);
  }
  .dgp-got {
    display: flex;
    flex-direction: column;
    align-items: center;
    gap: 8px;
    padding: 28px 16px;
    border-radius: 2px;
    background: var(--success);
    color: var(--chrome-bg);
    text-align: center;
    animation: dgp-pop 260ms ease-out;
  }
  .dgp-got .dgp-lead {
    color: inherit;
  }
  .dgp-got-word {
    font-family: var(--font-body);
    font-size: 1.4rem;
    text-transform: capitalize;
  }
  .dgp-got-points {
    font-family: var(--font-display);
    font-weight: var(--font-display-weight);
    font-size: 4.5rem;
    line-height: 1;
  }
  .dgp-list {
    list-style: none;
    margin: 0;
    padding: 0;
    display: flex;
    flex-direction: column;
    gap: 2px;
  }
  .dgp-list li {
    display: flex;
    justify-content: space-between;
    padding: 12px;
    background: var(--on-ink-05);
    font-family: var(--font-body);
    font-size: var(--fs-body);
  }
  .dgp-list li.dgp-mine {
    background: var(--on-ink-14);
  }
  .dgp .dgp-toast {
    position: fixed;
    left: 16px;
    right: 16px;
    top: calc(12px + env(safe-area-inset-top));
    padding: 12px 16px;
    border-radius: 2px;
    background: var(--chrome-ink);
    color: var(--chrome-bg);
    font-family: var(--font-body);
    font-size: var(--fs-body-sm);
    text-align: center;
    z-index: 5;
  }
  @keyframes dgp-shake {
    25% {
      transform: translateX(-7px);
    }
    60% {
      transform: translateX(6px);
    }
  }
  @keyframes dgp-pop {
    from {
      transform: scale(0.92);
      opacity: 0;
    }
  }
  @media (prefers-reduced-motion: reduce) {
    .dgp-wrong,
    .dgp-close,
    .dgp-got {
      animation: none;
    }
  }
</style>
