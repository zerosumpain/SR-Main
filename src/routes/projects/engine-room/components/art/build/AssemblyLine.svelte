<script lang="ts">
  // AssemblyLine — an idea's stages as stations on a conveyor, with a parcel that rides
  // to whichever station is picked. Play walks it from suggested to live. Stations that wait
  // on me say so.
  //
  // Built in HTML and CSS rather than one SVG so the station names stay real text at any
  // width: across on a wide screen, down the side on a phone. The parcel's position is a CSS
  // variable, so the browser does the travelling.
  import { still } from '../../../lib/motion';

  interface Station { id: string; label: string; text: string; mine?: boolean }
  let { stations, selected = $bindable(stations[0]?.id) }: { stations: Station[]; selected?: string } = $props();

  const n = $derived(stations.length);
  const idx = $derived(Math.max(0, stations.findIndex((s) => s.id === selected)));
  const cur = $derived(stations[idx]);
  let playing = $state(false);

  $effect(() => {
    if (!playing) return;
    const h = setInterval(() => {
      if (idx >= n - 1) { playing = false; return; }
      selected = stations[idx + 1].id;
    }, 1600);
    return () => clearInterval(h);
  });
  function play() {
    if (playing) { playing = false; return; }
    if (idx >= n - 1) selected = stations[0].id;
    playing = !still();
  }
</script>

<div class="line" style="--n:{n};--i:{idx}">
  <div class="belt-wrap">
    <div class="belt" class:playing aria-hidden="true"></div>
    <span class="parcel" aria-hidden="true">
      <svg viewBox="0 0 110 86"><rect width="110" height="86" fill="var(--c-paper)" /><path d="M46 0H64V86H46Z" fill="var(--c-burnt)" /><path d="M74 58H100V64H74ZM74 70H92V76H74Z" fill="var(--c-ink)" /></svg>
    </span>
    <ol>
      {#each stations as s, i (s.id)}
        <li>
          <button class:past={i < idx} onclick={() => { playing = false; selected = s.id; }} aria-pressed={i === idx}>
            <span class="no">{i + 1}</span><b>{s.label}</b>{#if s.mine}<span>my move</span>{/if}
          </button>
        </li>
      {/each}
    </ol>
  </div>

  <div class="card" data-ground="cream" aria-live="polite">
    <div class="c-head"><p class="label">Station {idx + 1} of {n}{cur?.mine ? ', waits on me' : ''}</p><p class="title">{cur?.label}</p></div>
    <div class="c-body">
      <p class="say">{cur?.text}</p>
      <button class="er-btn" onclick={play} aria-pressed={playing}>{playing ? 'Pause' : 'Send one down the line'}</button>
    </div>
  </div>
</div>

<style>
  .line { --belt: 44px; }
  .belt-wrap { position: relative; padding-top: 104px; }
  .belt { position: absolute; top: 86px; left: calc(-1 * var(--gutter)); right: calc(-1 * var(--gutter)); height: var(--belt); background: radial-gradient(circle, var(--c-orange) 9px, transparent 9.5px) 0 0 / var(--belt) var(--belt) repeat-x var(--c-ink); }
  .belt.playing { animation: roll 0.8s linear infinite; }
  @keyframes roll { to { background-position-x: var(--belt); } }
  .parcel { position: absolute; top: 0; left: calc((100% / var(--n)) * (var(--i) + 0.5)); width: 110px; transform: translateX(-50%); transition: left 1s var(--er-ease); }
  .parcel svg { display: block; width: 100%; }

  ol { list-style: none; margin: 0; padding: 42px 0 0; display: grid; grid-template-columns: repeat(var(--n), minmax(0, 1fr)); }
  li button { width: 100%; height: 100%; display: grid; gap: 6px; align-content: start; justify-items: center; padding: 10px 4px; background: none; border: 0; cursor: pointer; color: inherit; font: inherit; font-size: var(--fs-body-sm); line-height: 1.2; text-align: center; }
  li button:hover { background: var(--p-line); }
  li button[aria-pressed='true'] { background: var(--c-ink); color: var(--c-cream); }
  .no { font-family: var(--font-display); font-weight: var(--font-display-weight); font-size: clamp(2rem, 4cqi, 4rem); line-height: 0.9; letter-spacing: var(--tracking-title); }
  .past .no { color: var(--p-mark); }

  .card { margin-top: 28px; display: flex; flex-wrap: wrap; gap: 18px 40px; align-items: center; padding: clamp(20px, 2.6cqi, 36px); }
  .c-head { flex: 1 1 260px; display: grid; gap: 10px; }
  .c-head .title { --title: clamp(2rem, 4.2cqi, 4rem); }
  .c-body { flex: 1.7 1 320px; display: grid; gap: 16px; justify-items: start; }

  @container (max-width: 760px) {
    /* Down the side, on a phone. */
    .belt-wrap { padding: 0 0 0 84px; }
    .belt { top: 0; bottom: 0; left: 14px; right: auto; width: var(--belt); height: auto; background-repeat: repeat-y; }
    .belt.playing { animation-name: roll-down; }
    .parcel { top: calc((100% / var(--n)) * (var(--i) + 0.5)); left: 36px; width: 68px; transform: translate(-50%, -50%); transition-property: top; }
    ol { padding: 0; grid-template-columns: minmax(0, 1fr); }
    li button { display: flex; align-items: center; gap: 12px; min-height: 54px; text-align: left; }
  }
  @keyframes roll-down { to { background-position-y: var(--belt); } }
</style>
