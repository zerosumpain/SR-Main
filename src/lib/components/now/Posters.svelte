<script lang="ts">
  // The wall the posters hang on. Everything they share is declared here and
  // nowhere else: the stage (one clock, "Hold still", arrivals, which poster is
  // on), the text classes, and the layout the cuts run on ($lib/now/stack; the cuts are in $lib/now/cuts).
  // See Track, Poster, Figure and Drawing for the parts.
  import { onMount, type Snippet } from 'svelte';
  import type { Cuts } from '$lib/now/cuts/choose';
  import type { Pace } from '$lib/now/cuts/tracks';
  import { forgetFaces } from '$lib/now/brush';
  import { STUDIO_DRAWN } from '$lib/now/palette';
  import { provideStage } from '$lib/now/stage.svelte';
  import NextUp from './NextUp.svelte';
  import { useSiteTheme } from '$lib/theme/site-theme.svelte';

  /** The page's own cuts, by the id of the poster being left. Without any it gets the plain ones. */
  let { cuts, pace, onward = false, plain = false, children }: { cuts?: Cuts; /** How slowly it goes by under a mouse or a trackpad. A finger always gets the usual pace. */ pace?: Pace; /** Goes on by itself once somebody has scrolled down and stopped: $lib/now/cuts/onward. */ onward?: boolean; /** Start as an ordinary page, with the cuts for whoever asks (stage.cut). */ plain?: boolean; children: Snippet } = $props();

  // svelte-ignore state_referenced_locally
  const stage = provideStage(!plain);
  const theme = useSiteTheme();
  let root = $state<HTMLElement>();
  let sheet = $state<HTMLCanvasElement>();

  onMount(() => {
    const stop = stage.start(root!, sheet!, cuts, pace, onward);
    // Loops drawn in CSS rest while their poster is off screen.
    const off = new IntersectionObserver((es) => es.forEach((e) => e.target.toggleAttribute('data-off', !e.isIntersecting)), { rootMargin: '60px' });
    for (const p of root!.querySelectorAll('.poster')) off.observe(p);
    return () => {
      off.disconnect();
      stop();
    };
  });

  $effect(() => {
    void theme?.value;
    // After the frame has put the new theme's class on, not before.
    const id = requestAnimationFrame(() => stage.recolour());
    return () => cancelAnimationFrame(id);
  });
  // A drawing keeps the colours it read. In the design studio's preview they change under it, and the studio says when.
  $effect(() => {
    const again = () => {
      forgetFaces();
      stage.recolour();
    };
    document.addEventListener(STUDIO_DRAWN, again);
    return () => document.removeEventListener(STUDIO_DRAWN, again);
  });
</script>

<div class="posters" bind:this={root} data-live={stage.live ? '' : undefined} data-held={stage.held ? '' : undefined} data-plain={stage.cutting ? undefined : ''}>
  {@render children()}
  <!-- What has left its poster during a cut is drawn here, over both of them. It is also how high the view is. -->
  <div class="sheet" aria-hidden="true"><canvas bind:this={sheet}></canvas></div>
  {#if onward}<NextUp />{/if}
</div>

<style>
  /* The palette and the grounds are the site's: $lib/styles/sr-grounds.css, loaded with every page by the root layout. */
  .posters { display: flow-root; background: var(--bg); }

  /* ---- words: sentences in the body face, short labels in mono ---- */
  .posters :global(.say) { margin: 0; font-size: var(--fs-body-lg); line-height: 1.42; text-wrap: pretty; }
  .posters :global(.sub) { margin: 0; font-size: var(--fs-body); line-height: 1.5; color: var(--p-soft); text-wrap: pretty; }
  .posters :global(.label) { margin: 0; font-family: var(--font-mono); font-size: var(--fs-label); font-weight: 500; line-height: 1.4; letter-spacing: var(--tracking-chip); text-transform: uppercase; }
  .posters :global(.title) { margin: 0; font-family: var(--font-display); font-weight: var(--font-display-weight); font-size: var(--title, clamp(2.5rem, 7.4cqi, 7rem)); line-height: 0.92; letter-spacing: var(--tracking-title); text-transform: var(--case-title); text-wrap: balance; }
  .posters :global(.sr-only) { position: absolute; width: 1px; height: 1px; overflow: hidden; clip-path: inset(50%); white-space: nowrap; }
  .posters :global(:is(.say, .sub, .facts) a) { color: inherit; text-decoration: underline; text-decoration-thickness: 1px; text-underline-offset: 0.2em; }
  .posters :global(:is(.say, .sub, .facts) a:hover) { text-decoration-thickness: 3px; }
  .posters :global(a:focus-visible), .posters :global(button:focus-visible), .posters :global([tabindex]:focus-visible), .posters :global(summary:focus-visible) { outline: 3px solid var(--p-text); outline-offset: 3px; }
  @media (min-width: 1200px) {
    .posters :global(.say) { font-size: var(--fs-display-xs); line-height: 1.36; }
  }

  /* ---- the cuts: see Track and $lib/now/stack ---- */
  .posters { --view: calc(100vh - var(--site-nav-height)); position: relative; isolation: isolate; }
  @supports (height: 1lvh) { .posters { --view: calc(100lvh - var(--site-nav-height)); } }
  .posters :global(.at) { display: block; height: 0; scroll-margin-top: var(--site-nav-height); }
  .posters :global(.poster) { position: relative; isolation: isolate; }
  .sheet { position: fixed; z-index: 2; top: var(--site-nav-height); left: 0; width: 100%; height: var(--view); visibility: hidden; pointer-events: none; }
  .sheet :global(canvas) { position: absolute; inset: 0; width: 100%; height: 100%; }
  .posters:global([data-cutting]) .sheet { visibility: visible; }

  .posters:global([data-cuts]) { overflow: clip; overflow-anchor: none; }
  /* The next poster's track lies over this one's, and only what can be seen of the poster in it may be pressed. */
  .posters:global([data-cuts]) :global(.track) { position: relative; margin-bottom: var(--t-pull); pointer-events: none; }
  /* Boxes and not padding: a sticky box may not go into its parent's padding. The lengths are from $lib/now/cuts/tracks. */
  .posters:global([data-cuts]) :global(.track::after) { content: ''; display: block; height: var(--t-after); }
  .posters:global([data-cuts]) :global(.track > .hold::after) { content: ''; display: block; height: var(--t-before); }
  .posters:global([data-cuts]) :global(.at) { position: absolute; top: var(--t-mark); }
  .posters:global([data-cuts]) :global(.track > .hold) { position: sticky; top: calc(var(--site-nav-height) - var(--t-over) - var(--t-before)); }
  .posters:global([data-cuts]) :global(.track > .hold > .cutout) { position: sticky; top: var(--site-nav-height); }
  /* A layer of its own inside the clip: what is clipped from outside need not be drawn again to be clipped in another shape. */
  .posters:global([data-cuts]) :global(.cutout > .poster) { min-height: var(--view); pointer-events: auto; transform: translateZ(0); }

  /* ---- standing still ---- */
  /* data-laboured is on the one poster and not on the page, or every element of all of them is styled again in the middle of a cut. */
  .posters :global(:is([data-off], [data-covered], [data-shut], [data-laboured]) *) { animation-play-state: paused !important; }
  /* Off, not paused: a loop caught half way would be left half drawn. */
  .posters[data-held] :global(*) { animation: none !important; transition: none !important; }
  /* Before the page wakes up, or with no JavaScript at all, the wish is still kept. */
  @media (prefers-reduced-motion: reduce) {
    .posters:not([data-live]) :global(*) { animation: none !important; transition: none !important; }
  }
  /* On paper there are no cuts, whatever the page was in the middle of. */
  @media print {
    .sheet { display: none; }
    .posters.posters:global([data-cuts]) { overflow: visible; }
    .posters.posters:global([data-cuts]) :global(:is(.track, .track > .hold, .at)) { position: static; margin: 0 !important; }
    .posters.posters:global([data-cuts]) :global(:is(.track, .track > .hold)::after) { display: none; }
    .posters.posters :global(:is(.track > .hold > .cutout, .cutout > .poster)) { position: static !important; min-height: 0; transform: none !important; clip-path: none !important; break-inside: avoid; }
    .posters :global(:is([data-cut-from], [data-cut-to], [data-cut-part], [style*='opacity'])) { visibility: visible !important; transform: none !important; opacity: 1 !important; }
  }
</style>
