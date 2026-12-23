<script lang="ts">
  // The study's front door. ENGINE ROOM as wide as the page, with the two Os of ROOM as a
  // pair of gears whose teeth really do meet (lib/gear). The hole in the first is the way in:
  // it is the next poster's colour, and it opens when the page is scrolled.
  import HoldStill from '$lib/components/now/HoldStill.svelte';
  import Track from '$lib/components/now/Track.svelte';
  import { app } from '../../lib/appState.svelte';
  import { cog, meshed } from '../../lib/gear';
  import { OVERVIEW_COPY as C } from '../../lib/story';

  // In thousandths of the letters' own size. A gear is as high as a capital and a little over.
  const GEAR = { n: 12, r: 318, tooth: 66 };
  const R = GEAR.r + GEAR.tooth;
  const first = cog(GEAR, 0);
  const second = cog(GEAR, meshed(GEAR, 0, 0, GEAR));
  /**
   * The gears notice. They pick up speed while the pointer or the page is moving, and run down
   * afterwards. Both are given the same rate, or their teeth would stop meeting.
   */
  function drive(el: HTMLElement) {
    let [rate, push, frame, last] = [1, 0, 0, 0];
    const turn = (now: number) => {
      const dt = Math.min(0.05, (now - last) / 1000 || 0.016);
      last = now;
      push *= Math.exp(-2.1 * dt);
      rate += (1 + push - rate) * (1 - Math.exp(-7 * dt));
      for (const g of el.querySelectorAll('.cog')) for (const a of g.getAnimations()) a.playbackRate = rate;
      frame = Math.abs(rate - 1) > 0.02 || push > 0.02 ? requestAnimationFrame(turn) : 0;
    };
    const shove = (by: number) => {
      push = Math.min(15, push + by);
      if (!frame) { last = performance.now(); frame = requestAnimationFrame(turn); }
    };
    const point = (e: PointerEvent) => shove(Math.min(1.4, Math.hypot(e.movementX, e.movementY) * 0.045));
    let was = scrollY;
    const roll = () => { if (scrollY < innerHeight * 2) shove(Math.min(2.4, Math.abs(scrollY - was) * 0.05)); was = scrollY; };
    el.addEventListener('pointermove', point);
    addEventListener('scroll', roll, { passive: true });
    return () => { cancelAnimationFrame(frame); el.removeEventListener('pointermove', point); removeEventListener('scroll', roll); };
  }
  const box = `${-R} ${-R} ${2 * R} ${2 * R}`;
</script>

<Track id="er-top">
  <section class="poster" data-ground="ink" aria-labelledby="er-title" {@attach drive}>
    <div class="cover">
      <div class="c-top">
        <p class="label">A field study of strangeramblings.com</p>
        <HoldStill />
      </div>
      <h1 class="c-name" id="er-title">
        <span class="sr-only">The Engine Room</span>
        <span class="c-line" aria-hidden="true">Engine</span>
        <span class="c-line room" aria-hidden="true"
          ><span class="c-r">R</span
          ><svg class="o" viewBox={box}><path class="cog" d={first} fill="var(--c-orange)" /><circle r="142" fill="var(--c-petrol)" data-cut-from /></svg
          ><svg class="o second" viewBox={box}><path class="cog back" d={second} fill="var(--p-text)" /><circle r="142" fill="var(--p-ground)" /></svg
          ><span class="c-m">M</span></span>
      </h1>
      <div class="c-side">
        <p class="say">{app.narrative === 'eli5' ? C.hook.plain : C.hook.eng}</p>
        <div class="c-do keys">
          <a class="er-btn" href="#er-notice">See how it works</a>
          <button class="er-btn quiet" onclick={() => (app.askOpen = true)}>Ask it a question</button>
        </div>
      </div>
    </div>
  </section>
</Track>

<style>
  .poster { container-type: inline-size; overflow: clip; }
  /* ENGINE is 3.44 times as wide as its letters are big, and the two lines are 1.58 times as high. */
  .cover { --wide: calc(100cqi - 2 * var(--gutter)); --top: 46px; --gap: 22px;
    --size: min(calc(var(--wide) / (3.45 * var(--display-fit, 1))), calc((100svh - var(--site-nav-height) - 2 * var(--gutter) - var(--top) - var(--gap)) / 1.6));
    position: relative; box-sizing: border-box; min-height: calc(100svh - var(--site-nav-height)); padding: var(--gutter); display: grid; align-content: start; gap: var(--gap); }
  .c-top { display: flex; align-items: center; justify-content: space-between; gap: 16px; min-height: var(--top); }
  .c-top :global(.hold) { flex: none; }
  .c-name { margin: 0; font-family: var(--font-display); font-weight: var(--font-display-weight); font-size: var(--size); line-height: 1; letter-spacing: var(--tracking-title); text-transform: uppercase; white-space: nowrap; display: grid; gap: 0.11em; }
  /* A line is as high as its capitals: nothing hangs below them. */
  .c-line { display: flex; align-items: flex-end; height: 0.727em; margin-left: -0.045em; line-height: 0.727em; }
  .c-line:not(.room), .c-r, .c-m { line-height: 0.74em; }
  .o { flex: none; width: 0.768em; height: 0.768em; margin: 0 0 -0.0205em 0.03em; overflow: visible; }
  /* So that the teeth of one stand in the gaps of the other. */
  .second { margin-left: -0.066em; }
  .c-m { margin-left: 0.02em; }
  .cog { animation: turn 48s linear infinite; }
  .back { animation-direction: reverse; }
  @keyframes turn { to { transform: rotate(1turn); } }

  .c-side { position: absolute; right: var(--gutter); bottom: var(--gutter); width: calc(var(--wide) - var(--size) * 3.05); min-height: calc(var(--size) * 0.727); display: flex; flex-direction: column; justify-content: space-between; gap: 16px; }
  .c-side .say { font-size: clamp(1.0625rem, 1.5cqi, 1.625rem); line-height: 1.3; font-weight: 600; }
  .c-do { display: grid; gap: 10px; }
  .c-do .er-btn { padding-inline: 10px; }

  @media (max-width: 820px) {
    .cover { --size: calc(var(--wide) / (3.45 * var(--display-fit, 1))); --gap: 20px; }
    .room { flex-wrap: wrap; height: auto; font-size: calc(var(--wide) / (1.76 * var(--display-fit, 1))); justify-content: space-between; row-gap: 0.09em; margin-left: -0.03em; }
    .room > * { margin-left: 0; }
    .c-r { width: 0.8em; }
    .c-r, .c-m { height: 0.727em; }
    .c-side { position: static; width: auto; min-height: 0; }
    .c-side .say { font-size: var(--fs-display-xs); }
    .c-do { display: flex; }
    .c-do > * { flex: 1; }
  }
</style>
