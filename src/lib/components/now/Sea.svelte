<script lang="ts">
  // Every line written since the first release, printed on one strip and fed
  // into the sea. `lines` is every line added, ever; `tests` is what is in the
  // site today. Neither is a share of the other, so they are two strips.
  import { onMount } from 'svelte';
  import { AIR, DEEPEST, depthWords, dive, farWords, FOOT, HANG, LAYERS, LINE_M, metresOf, sea, SLICES } from '$lib/now/sea';
  import { full, plural } from '$lib/now/maths';
  import { useStage } from '$lib/now/stage.svelte';
  import Drawing from './Drawing.svelte';
  import Figure from './Figure.svelte';
  import Key from './Key.svelte';
  import Poster from './Poster.svelte';

  let { lines, tests }: { lines: number | null; tests: number | null } = $props();

  const plan = $derived(dive(lines ?? 0, tests));
  const shown = $derived(plan.marks.some((m) => m.art === 'strip'));
  /** A short strip gets a shallow sea. */
  const share = $derived(Math.min(1, 0.36 + plan.floor / 3000));
  /** The five layers as flat bands, for before the water is painted. */
  const water = $derived(
    LAYERS.map((l, i) => {
      const next = LAYERS[i + 1];
      const stop = (m: number) => `calc(var(--air) + (100% - var(--air) - var(--foot)) * ${Math.min(1, m / Math.max(1, plan.floor)).toFixed(4)})`;
      return `color-mix(in srgb, var(--c-ink) ${l.dark * 100}%, var(--c-petrol)) ${stop(l.m)} ${next ? stop(next.m) : '100%'}`;
    }).join(', '),
  );

  // The gauge: how far down the strip you have scrolled. Only there once the page is awake.
  // `deep` is the water alone, from the surface to the end of the longer strip.
  let deep: HTMLElement | undefined = $state();
  let gauge: HTMLElement | undefined = $state();
  let down = $state<number | null>(null);
  const stage = useStage();
  /** During a cut the poster stands still, so the gauge does as well. */
  const cutting = $derived(stage !== null && !Number.isInteger(stage.at));
  let ask = $state.raw<(() => void) | null>(null);
  $effect(() => {
    if (!cutting) ask?.();
  });
  onMount(() => {
    let asked = 0;
    let near = false;
    const read = () => {
      asked = 0;
      if (!deep || !gauge || (cutting && down !== null)) return;
      const [box, g] = [deep.getBoundingClientRect(), gauge.getBoundingClientRect()];
      down = Math.min(1, Math.max(0, (g.top + g.height / 2 - box.top) / box.height));
    };
    // Only while the water is in the window. Anywhere else on the page a scroll is none of its business.
    const soon = () => {
      if (near) asked ||= requestAnimationFrame(read);
    };
    ask = soon;
    const seen = new IntersectionObserver((es) => {
      near = es[es.length - 1].isIntersecting;
      soon();
    });
    if (deep) seen.observe(deep);
    addEventListener('scroll', soon, { passive: true });
    addEventListener('resize', soon);
    return () => {
      seen.disconnect();
      cancelAnimationFrame(asked);
      removeEventListener('scroll', soon);
      removeEventListener('resize', soon);
    };
  });
  const depth = $derived((down ?? 0) * plan.floor);
  const passed = $derived(Math.min(lines ?? 0, Math.round(depth / LINE_M)));
  const read = $derived(passed < 2000 ? passed : Math.round(passed / 1000) * 1000);
</script>

{#snippet art(kind: string)}
  {#if kind === 'diver'}<svg class="art bob" viewBox="0 0 96 44"><path d="M8 22h30l14-7 20 3 14-5-4 10-18 4-6 9-14-2-6-6H10ZM88 6a7 7 0 1 1-14 0 7 7 0 0 1 14 0ZM8 14l-8 4 8 4v8l-8 4 14-4Z" /></svg>
  {:else if kind === 'monster'}<svg class="art humps" viewBox="0 0 230 84"><g><path fill-rule="evenodd" d="M20 84c5-16 7-28 5-39-1-7-6-9-13-9-8 0-12-4-10-9 1-3 5-4 9-6C16 11 25 4 36 4c17 0 25 13 26 31 1 20 4 35 14 49ZM28 13a4 4 0 1 0 0 8 4 4 0 0 0 0-8Z" /></g><g><path d="M86 84c3-30 14-42 27-42s24 12 27 42Z" /></g><g><path d="M146 84c2-22 11-31 21-31s19 9 21 31Z" /></g><g><path d="M194 84c2-14 7-20 14-20s12 6 14 20Z" /></g></svg>
  {:else if kind === 'whale'}<svg class="art swim" viewBox="0 0 250 74"><path d="M4 30C4 12 14 6 34 6H98C142 6 176 22 206 34C214 24 226 14 246 12C240 24 236 32 226 40C236 46 242 54 246 66C228 64 214 56 204 46C170 58 128 62 92 58L78 72 72 56C40 52 22 50 10 46L64 42H6Z" /></svg>
  {:else if kind === 'ship'}<svg class="art" viewBox="0 0 250 84"><path d="M0 84 18 46l96 14-8 24ZM40 47l6-20 14 2-4 20ZM72 52l5-20 14 2-4 20ZM136 84l4-16 90-26 20 42ZM168 58l-9-19 13-4 9 19ZM199 49l-9-19 13-4 9 19Z" /></svg>
  {:else if kind === 'peak'}<svg class="art under" viewBox="0 0 190 92"><path d="M0 0h190l-38 34-12-6-28 40-10-8-14 32-20-38-12 8-22-34-12 8Z" /><path class="snow" d="m88 92 14-32-8-4-8 6-10-4-8-4Z" /></svg>{/if}
{/snippet}

<Poster id="lines" ground={lines === null ? 'petrol' : 'pale'} label="Lines written since the first release" quiet={lines === null ? 'No count, so no strip, so no swim.' : null} bare={lines !== null}>
  {#snippet key()}{#if lines}<Key colour="cream" w={20} h={14}>One strip, printed in 12 point</Key>{/if}{/snippet}
  <div class="intro">
    <div class="big"><Figure value={lines} hero /></div>
    <div class="words">
      {#if lines}
        <p class="say">{plural(lines, 'line')} written by agents. Print {lines === 1 ? 'it' : 'them'} on one long strip, feed the end into the sea, and it goes down <b>{farWords(Math.min(DEEPEST, metresOf(lines)))}</b>.{#if plan.floor > 400}{' '}Come down with me.{/if}</p>
        <p class="sub">That's every line added in every release, including the ones since thrown away.</p>
      {:else}<p class="say">lines written since the first release. Nothing to print yet, so nobody gets wet.</p>{/if}
    </div>
  </div>
  {#if plan.floor > 0}
    <div class="deep" data-ground="petrol" data-cut-from="strip" data-cut-to="strip" style:background="linear-gradient(var(--c-pale) 0 var(--air), {water})" style="--air: {AIR.wide}px; --air-s: {AIR.small}px; --foot: {FOOT}px; --share: {share}; --x: {HANG.wide.lines[0] * 100}cqi; --xs: {HANG.small.lines[0] * 100}cqi">
      {#each { length: SLICES }, i}
        <div class="slice"><Drawing painting={sea} data={{ i, floor: plan.floor, lines: plan.lines, tests: plan.tests }} /></div>
      {/each}
      <ul class="marks" bind:this={deep}>
        {#each plan.marks as m (m.m + (m.art ?? ''))}
          <li style="--at: {m.at}" class:wide={!m.small} class:hangs={m.art === 'peak'}>
            {#if m.art && m.art !== 'strip'}<span class="pic" aria-hidden="true">{@render art(m.art)}</span>{/if}
            <b>{depthWords(m.m)}</b>
            <p class="sub">{#if m.art === 'strip'}The {plan.tests !== null && plan.tests > plan.lines ? 'longer' : 'shorter'} strip ends: {full(tests)} {plural(tests, 'line')} of tests<span class="more"> in the site today</span>, also written by agents<span class="more">, there to catch the agents out</span>.{:else}{m.says}{/if}</p>
          </li>
        {/each}
      </ul>
      <div class="rail" aria-hidden="true">
        <div class="gauge figure" bind:this={gauge} class:asleep={down === null}><b>{read.toLocaleString('en-GB')}</b><span>{plural(read, 'line')}, {depthWords(depth)} down</span></div>
      </div>
      <div class="end">
        <b class="figure">{plan.over ? `About ${depthWords(DEEPEST)}` : depthWords(plan.floor)}</b>
        <p class="say">
          {#if plan.over}The Challenger Deep, the deepest place there is, and there are {farWords(plan.over)} of strip left over.
          {:else if plan.floor > 6000}That's the bottom, for now. Most of the sea floor isn't this deep. I haven't read all of it either.
          {:else}That's the end of the {plan.tests !== null && plan.tests > plan.lines ? 'longer strip' : 'strip'}, for now.{/if}
        </p>
        {#if tests !== null && !shown}<p class="sub">{full(tests)} {plural(tests, 'line')} of tests in the site today{plan.tests !== null ? ', on a strip of their own' : ''}, also written by agents, there to catch the agents out.</p>{/if}
      </div>
    </div>
  {:else if tests}
    <p class="sub alone">{full(tests)} {plural(tests, 'line')} of tests in the site today, also written by agents, there to catch the agents out.</p>
  {/if}
</Poster>

<style>
  .intro { display: flex; align-items: flex-end; justify-content: space-between; gap: 20px 56px; padding: 0 var(--pad) 12px; }
  .big { --hero-fit: 56cqi; --hero-max: 22rem; flex: none; }
  .words { flex: 1; min-width: 0; display: grid; gap: 8px; padding-bottom: 1.4cqi; }
  .words b { font-weight: 700; }
  .alone { padding: 0 var(--pad) var(--pad); }
  .deep { position: relative; height: calc(1700px * var(--share)); }
  .slice { height: 25%; }
  .marks { position: absolute; inset: var(--air) 0 var(--foot); list-style: none; margin: 0; padding: 0; }
  .marks li { position: absolute; top: calc(100% * var(--at)); left: var(--pad); width: 43cqi; padding-top: 10px; border-top: 3px solid var(--c-cream); display: flex; align-items: flex-start; gap: 4px 22px; }
  .marks b, .end b { flex: none; font-family: var(--font-display); font-weight: var(--font-display-weight); font-size: var(--fs-num-lg); line-height: 1; letter-spacing: var(--tracking-title); }
  .marks .sub { padding-top: 6px; color: var(--c-cream); }
  .pic { position: absolute; right: 0; bottom: 100%; line-height: 0; }
  .hangs .pic { top: -3px; bottom: auto; }
  .hangs .sub { padding-right: 200px; }
  .art { display: block; height: 78px; width: auto; fill: var(--c-cream); overflow: visible; }
  .under { height: 92px; fill: color-mix(in srgb, var(--c-cream) 26%, var(--c-ink)); }
  .snow { fill: var(--c-cream); }
  .bob { animation: bob 5s ease-in-out infinite alternate; }
  .swim { animation: swim 14s ease-in-out infinite alternate; }
  /* Dark against the sky, as in the photograph. It never goes right under: half a joke is no joke. */
  .humps { height: 106px; fill: var(--c-ink); overflow: hidden; }
  .humps g { animation: hump 4.5s ease-in-out infinite alternate; }
  .humps g:nth-child(2) { animation-delay: -1.2s; }
  .humps g:nth-child(3) { animation-delay: -2.4s; }
  .humps g:nth-child(4) { animation-delay: -3.6s; }
  @keyframes bob { from { transform: translateY(-14px) rotate(-3deg); } to { transform: translateY(-4px) rotate(4deg); } }
  @keyframes swim { from { transform: translate(-190px, -8px) rotate(2deg); } to { transform: translate(0, -18px) rotate(-3deg); } }
  @keyframes hump { from { transform: translateY(12px); } to { transform: none; } }
  .rail { position: absolute; inset: 0; padding: calc(var(--air) + 24px) 0 170px; pointer-events: none; }
  .gauge { position: sticky; top: calc(50svh - 40px); width: max-content; margin-left: calc(var(--x) + 5cqi); padding: 12px 18px 10px; background: var(--c-orange); color: var(--c-ink); }
  .gauge b { display: block; font-family: var(--font-display); font-weight: var(--font-display-weight); font-size: var(--fs-num-lg); line-height: 1; letter-spacing: -0.05em; font-variant-numeric: tabular-nums; }
  .gauge span { font-family: var(--font-mono); font-size: var(--fs-label); font-weight: 500; }
  .asleep { visibility: hidden; }
  .end { position: absolute; left: var(--pad); bottom: var(--pad); width: 43cqi; display: grid; gap: 8px; }
  /* Narrower notes run to more lines, so fewer of them fit. */
  @media (max-width: 1100px) {
    .marks .wide { display: none; }
  }
  @media (max-width: 820px) {
    .intro { flex-direction: column; align-items: stretch; }
    .big { --hero-fit: calc(100cqi - 2 * var(--pad)); --hero-max: 14rem; }
    .deep { --air: var(--air-s) !important; height: calc(1560px * var(--share)); }
    .marks li, .end { width: 45cqi; }
    .marks li { flex-direction: column; gap: 2px; }
    .more { display: none; }
    .hangs .sub { padding-right: 0; }
    .hangs .pic { position: static; order: 1; align-self: flex-end; margin-top: 8px; }
    .marks b, .end b { font-size: var(--fs-display-sm); }
    .art { height: 48px; }
    .humps { height: 66px; }
    .under { height: 60px; }
    .gauge { margin: 0 var(--gutter) 0 auto; padding: 9px 10px 8px; }
    .gauge b { font-size: var(--fs-num-md); }
    @keyframes swim { from { transform: translate(-26px, -6px) rotate(2deg); } to { transform: translate(0, -12px) rotate(-3deg); } }
  }
</style>
