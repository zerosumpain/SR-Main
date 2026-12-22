<script lang="ts">
  // The front of the wall: PROJECTS as wide as the page, and a toy block on
  // the floor for every one of them. The room behind the front page's
  // Projects door has these blocks in it; this is that room. With the scroll
  // effects on, the O is the ball that drops out as the page is scrolled (./cuts).
  import type { Snippet } from 'svelte';
  import HoldStill from '$lib/components/now/HoldStill.svelte';
  import Track from '$lib/components/now/Track.svelte';
  import type { ProjectEntry } from '$lib/projects/views';
  import Block from './Block.svelte';
  import ScrollEffects from './ScrollEffects.svelte';
  import { columnsFor, nameOf, stack, type Family } from './posters';

  interface Props {
    entries: ProjectEntry[];
    families: { family: Family; count: number }[];
    switcher: Snippet;
  }
  let { entries, families, switcher }: Props = $props();

  const kinds = $derived(entries.map((e) => e.family));
  const cols = $derived(columnsFor(kinds, 13));
  const few = $derived(columnsFor(kinds, 9));
  const wide = $derived(stack(kinds, cols));
  const small = $derived(stack(kinds, few));
  /** The block under the hand, whose name is said. */
  let on = $state<ProjectEntry | null>(null);
</script>

<Track id="pj-top">
  <section class="poster pw" data-ground="petrol" aria-labelledby="pw-t">
    <div class="pw-top">{@render switcher()}<div class="pw-ctl"><ScrollEffects /><HoldStill /></div></div>
    <h1 id="pw-t">
      <span class="sr-only">Projects</span>
      <span class="pw-a" aria-hidden="true">Pr<svg class="pw-o" viewBox="0 0 100 100" data-cut-from data-cut-part="o"><circle cx="50" cy="50" r="50" fill="var(--c-orange)" /></svg></span><span class="pw-b" aria-hidden="true">jects</span>
    </h1>
    <div class="pw-floor" style="--cols: {cols}; --few: {few}">
      <div class="pw-words">
        <p class="pw-line">Things I’ve built.<br />Some of them work.</p>
        <ul>
          {#each families as { family: f, count } (f.id)}
            <li><a href="#{f.at}"><span class="pw-k"><Block family={f.id} /></span><b>{count}</b> {count === 1 ? f.one : f.many}</a></li>
          {/each}
        </ul>
      </div>
      <!-- The names are all on the posters below, so a reader who tabs or listens is not taken through them twice. -->
      <div class="pw-town" aria-hidden="true" data-cut-keep>
        {#each entries as e, i (e.key)}
          <a class="pw-block" href={e.href} tabindex="-1" data-sveltekit-reload={e.separateApp ? '' : undefined} style="--i: {i}; --x: {wide[i].col}; --y: {wide[i].level}; --xs: {small[i].col}; --ys: {small[i].level}" onpointerenter={() => (on = e)} onpointerleave={() => (on = null)}><span><Block family={e.family} /></span></a>
        {/each}
        <p class="pw-says" class:on>{on ? nameOf(on.title).name : ' '}</p>
      </div>
    </div>
  </section>
</Track>

<style>
  .pw { --wide: calc(100cqi - 2 * var(--gutter)); --high: calc(100svh - var(--site-nav-height) - var(--bar, 0px)); --pvs-dim: var(--p-soft); --pvs-ink: var(--p-text); --pvs-on: var(--p-text); container-type: inline-size; overflow: clip; box-sizing: border-box; display: flex; flex-direction: column; min-height: var(--high); }
  .pw-top { display: flex; flex-wrap: wrap; align-items: center; justify-content: space-between; gap: 6px 24px; padding: clamp(14px, 1.6vw, 24px) var(--gutter) clamp(18px, 2vw, 30px); }
  .pw-ctl { display: flex; flex-wrap: wrap; gap: 8px; }
  /* PROJECTS is 4.95 times as wide as its letters are big. A line is as high as its capitals. */
  /* Its letters' own boxes reach well above them, over the buttons: it takes no pointer. */
  h1 { --size: calc(var(--wide) / 4.96); display: flex; align-items: flex-end; margin: 0 var(--gutter); height: calc(var(--size) * 0.727); font-family: var(--font-display); font-weight: 800; font-size: var(--size); line-height: calc(var(--size) * 0.74); letter-spacing: -0.045em; text-transform: uppercase; white-space: nowrap; pointer-events: none; }
  h1 > span:not(.sr-only) { display: flex; align-items: flex-end; height: 0.727em; margin-left: -0.05em; }
  .pw-o { flex: none; width: 0.76em; height: 0.76em; margin: 0 0.03em -0.017em 0.035em; }
  .pw-b { margin-left: 0; }

  /* The floor is a darker strip, and everything stands on its edge. */
  .pw-floor { --u: calc(100cqi / var(--cols)); --strip: clamp(18px, 3.2svh, 34px); flex: 1; position: relative; display: flex; flex-direction: column; min-height: calc(var(--u) * 2.6); margin-top: clamp(20px, 3svh, 36px); padding: 0 var(--gutter) calc(var(--strip) + var(--u) * 1.1); background: linear-gradient(var(--c-deep), var(--c-deep)) bottom / 100% var(--strip) no-repeat; }
  .pw-words { display: grid; align-content: start; gap: clamp(12px, 1.6vw, 22px); }
  .pw-line { margin: 0; font-family: var(--font-display); font-weight: 800; font-size: clamp(1.75rem, 3cqi, 3.25rem); line-height: 0.98; letter-spacing: -0.045em; }
  ul { display: flex; flex-wrap: wrap; gap: 6px clamp(16px, 1.8vw, 28px); margin: 0; padding: 0; list-style: none; }
  li a { display: inline-flex; align-items: center; gap: 9px; min-height: 40px; color: inherit; font-size: var(--fs-body-lg); text-decoration: none; }
  li a:hover { text-decoration: underline; text-decoration-thickness: 3px; text-underline-offset: 0.2em; }
  li b { font-family: var(--font-display); font-weight: 800; letter-spacing: -0.045em; }
  .pw-k { flex: none; width: 18px; height: 18px; }

  .pw-town { position: absolute; inset: 0; pointer-events: none; }
  .pw-block { --at: var(--x); --up: var(--y); position: absolute; left: calc(var(--at) * var(--u)); bottom: calc(var(--strip) + var(--up) * var(--u)); width: var(--u); height: var(--u); pointer-events: auto; animation: pw-drop 0.62s cubic-bezier(0.5, 0, 0.9, 0.6) calc(0.1s + var(--i) * 38ms) backwards; }
  .pw-block > span { display: block; width: 100%; height: 100%; transform-origin: 50% 100%; animation: pw-land 0.42s ease-out calc(0.72s + var(--i) * 38ms) backwards; transition: transform 0.3s cubic-bezier(0.2, 0.9, 0.3, 1.5); }
  .pw-block:hover > span { transform: translateY(-9%) rotate(-5deg); }
  /* Two boxes side by side need an edge between them. */
  .pw-block { box-sizing: border-box; padding: 0 1px 1px 0; }
  .pw-says { position: absolute; right: var(--gutter); bottom: 0; margin: 0; height: var(--strip); display: flex; align-items: center; font-family: var(--font-mono); font-size: var(--fs-label); color: var(--c-cream); opacity: 0; }
  .pw-says.on { opacity: 1; }
  @keyframes pw-drop { from { transform: translateY(calc(-1 * var(--high))); } }
  @keyframes pw-land { 0% { transform: scale(1.09, 0.86); } 55% { transform: scale(0.98, 1.04); } }
  @media (prefers-reduced-motion: reduce) { .pw-block, .pw-block > span { animation: none; } }

  @media (max-width: 820px) {
    .pw { min-height: 0; }
    /* PRO is 2.02 times as wide as its letters are big, and JECTS 3.05 times. */
    h1 { flex-direction: column; align-items: flex-start; gap: 14px; height: auto; line-height: 1; }
    .pw-a, .pw-b { line-height: 0.74em; }
    .pw-a { font-size: calc(var(--wide) / 2.03); }
    .pw-b { font-size: calc(var(--wide) / 3.06); }
    .pw-floor { --u: calc(100cqi / var(--few)); padding-bottom: calc(var(--strip) + var(--u) * 3.3); }
    .pw-block { --at: var(--xs); --up: var(--ys); }
    li a { min-height: 44px; }
    .pw-says { display: none; }
  }
</style>
