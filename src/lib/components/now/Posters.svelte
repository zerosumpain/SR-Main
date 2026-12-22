<script lang="ts">
  // The wall the posters hang on. Everything they share is declared here and
  // nowhere else: the stage (one clock, "Hold still", arrivals, which poster is
  // on), the palette each ground colour is made of, the text classes, and the
  // layout the cuts run on ($lib/now/stack; the cuts are in $lib/now/cuts).
  // See Track, Poster, Figure and Drawing for the parts.
  import { onMount, type Snippet } from 'svelte';
  import type { Cuts } from '$lib/now/cuts/choose';
  import { provideStage } from '$lib/now/stage.svelte';
  import { useSiteTheme } from '$lib/theme/site-theme.svelte';

  /** The page's own cuts, by the id of the poster being left. Without any it gets the plain ones. */
  let { cuts, children }: { cuts?: Cuts; children: Snippet } = $props();

  const stage = provideStage();
  const theme = useSiteTheme();
  let root = $state<HTMLElement>();
  let sheet = $state<HTMLCanvasElement>();

  onMount(() => {
    const stop = stage.start(root!, sheet!, cuts);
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
</script>

<div class="posters" bind:this={root} data-live={stage.live ? '' : undefined} data-held={stage.held ? '' : undefined}>
  {@render children()}
  <!-- What has left its poster during a cut is drawn here, over both of them. It is also how high the view is. -->
  <div class="sheet" aria-hidden="true"><canvas bind:this={sheet}></canvas></div>
</div>

<style>
  /* ---- the palette, made from the design tokens ---- */
  .posters {
    /* The same in both themes. */
    --c-ink: var(--code-bg);
    --c-cream: var(--code-text);
    --c-paper: color-mix(in srgb, var(--code-text) 62%, white);
    /* Hue from the token, lightness fixed: `--accent-ink` is dark by day and light by night, and the
       studio can change it, but the words on these grounds must stay readable either way. The three
       cool ones follow the studio only between green and violet: a yellow or a red this dark is mud,
       and four posters are painted in it. The color-mix makes the browser hand a canvas plain sRGB. */
    --c-orange: color-mix(in srgb, oklch(from var(--accent-on-dark) 0.715 0.15 h) 100%, black);
    --c-burnt: color-mix(in srgb, oklch(from var(--accent-on-dark) 0.565 0.16 calc(h - 9)) 100%, black);
    --c-rust: color-mix(in srgb, oklch(from var(--accent-on-dark) 0.34 0.085 h) 100%, black);
    --c-petrol: color-mix(in srgb, oklch(from var(--accent-ink) 0.434 0.073 clamp(165, h, 285)) 100%, black);
    --c-deep: color-mix(in srgb, oklch(from var(--accent-ink) 0.345 0.058 clamp(165, h, 285)) 100%, black);
    --c-pale: color-mix(in srgb, oklch(from var(--accent-ink) 0.745 0.062 clamp(165, h, 285)) 100%, black);
    --c-olive: color-mix(in srgb, oklch(from var(--good) 0.482 0.065 h) 100%, black);
    --c-leaf: color-mix(in srgb, oklch(from var(--good) 0.665 0.085 h) 100%, black);
    /* The two that change over: `ink` is the page's own ground, `cream` is the other one. */
    --c-turned-mark: var(--c-burnt);
    --c-turned-mark2: var(--c-petrol);
    display: flow-root;
    background: var(--bg);
  }
  /* By day the cream posters turn dark, so their marks have to turn light. */
  :global(.sr-page:not(.sr-dark)) .posters {
    --c-turned-mark: var(--c-orange);
    --c-turned-mark2: var(--c-pale);
  }
  .posters :global([data-ground='ink']) {
    --p-ground: var(--c-page);
    --p-text: var(--c-page-text);
    --p-soft: var(--c-page-soft);
    --p-mark: var(--c-page-mark);
    --p-mark2: var(--c-page-mark2);
    --p-line: color-mix(in srgb, var(--c-page-text) 24%, var(--c-page));
  }
  .posters {
    --c-page: var(--bg);
    --c-page-text: var(--text-primary);
    --c-page-soft: var(--text-secondary);
    --c-page-mark: var(--accent);
    --c-page-mark2: var(--accent-ink);
  }
  .posters :global([data-ground='cream']) {
    --p-ground: var(--c-page-text);
    --p-text: var(--c-page);
    --p-soft: color-mix(in srgb, var(--c-page) 80%, var(--c-page-text));
    --p-mark: var(--c-turned-mark);
    --p-mark2: var(--c-turned-mark2);
    --p-line: color-mix(in srgb, var(--c-page) 24%, var(--c-page-text));
  }
  .posters :global([data-ground='orange']) {
    --p-ground: var(--c-orange);
    --p-text: var(--c-ink);
    --p-soft: color-mix(in srgb, var(--c-ink) 88%, var(--c-orange));
    --p-mark: var(--c-paper);
    --p-mark2: var(--c-deep);
    --p-line: color-mix(in srgb, var(--c-ink) 26%, var(--c-orange));
  }
  .posters :global([data-ground='petrol']) {
    --p-ground: var(--c-petrol);
    --p-text: var(--c-cream);
    --p-soft: color-mix(in srgb, var(--c-cream) 86%, var(--c-petrol));
    --p-mark: var(--c-orange);
    --p-mark2: var(--c-pale);
    --p-line: color-mix(in srgb, var(--c-pale) 34%, var(--c-petrol));
  }
  .posters :global([data-ground='pale']) {
    --p-ground: var(--c-pale);
    --p-text: var(--c-ink);
    --p-soft: color-mix(in srgb, var(--c-ink) 86%, var(--c-pale));
    --p-mark: var(--c-paper);
    --p-mark2: var(--c-deep);
    --p-line: color-mix(in srgb, var(--c-ink) 26%, var(--c-pale));
  }
  .posters :global([data-ground='olive']) {
    --p-ground: var(--c-olive);
    --p-text: var(--c-paper);
    --p-soft: color-mix(in srgb, var(--c-paper) 88%, var(--c-olive));
    --p-mark: var(--c-orange);
    --p-mark2: color-mix(in srgb, var(--c-leaf) 50%, var(--c-cream));
    --p-line: color-mix(in srgb, var(--c-cream) 26%, var(--c-olive));
  }
  .posters :global([data-ground='sky']) {
    --p-ground: color-mix(in srgb, var(--c-deep) 55%, var(--c-ink));
    --p-text: var(--c-cream);
    --p-soft: color-mix(in srgb, var(--c-cream) 86%, var(--c-deep));
    --p-mark: var(--c-orange);
    --p-mark2: var(--c-pale);
    --p-line: color-mix(in srgb, var(--c-pale) 26%, var(--c-ink));
  }
  .posters :global([data-ground]) {
    background: var(--p-ground);
    color: var(--p-text);
    /* The site's own parts (.btn, a focus ring) follow the poster they stand on. */
    --text-primary: var(--p-text);
    --text-secondary: var(--p-soft);
    --text-muted: var(--p-soft);
    --accent: var(--p-text);
    --accent-text: var(--p-text);
    --bg: var(--p-ground);
    --line-strong: var(--p-text);
    --line-hair: var(--p-line);
  }

  /* ---- words: sentences in the body face, short labels in mono ---- */
  .posters :global(.say) { margin: 0; font-size: var(--fs-body-lg); line-height: 1.42; text-wrap: pretty; }
  .posters :global(.sub) { margin: 0; font-size: var(--fs-body); line-height: 1.5; color: var(--p-soft); text-wrap: pretty; }
  .posters :global(.label) { margin: 0; font-family: var(--font-mono); font-size: var(--fs-label); font-weight: 500; line-height: 1.4; letter-spacing: var(--tracking-chip); text-transform: uppercase; }
  .posters :global(.title) { margin: 0; font-family: var(--font-display); font-weight: 800; font-size: var(--title, clamp(2.5rem, 7.4cqi, 7rem)); line-height: 0.92; letter-spacing: -0.045em; text-transform: uppercase; text-wrap: balance; }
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
  .sheet canvas { display: block; width: 100%; height: 100%; }
  .posters:global([data-cutting]) .sheet { visibility: visible; }

  .posters:global([data-cuts]) { overflow: clip; overflow-anchor: none; }
  /* The next poster's track lies over this one's, and only what can be seen of the poster in it may be pressed. */
  .posters:global([data-cuts]) :global(.track) { position: relative; margin-bottom: var(--t-pull); pointer-events: none; }
  /* Boxes and not padding: a sticky box may not go into its parent's padding. The lengths are from $lib/now/cuts/tracks. */
  .posters:global([data-cuts]) :global(.track::after) { content: ''; display: block; height: var(--t-after); }
  .posters:global([data-cuts]) :global(.track > .hold::after) { content: ''; display: block; height: var(--t-before); }
  .posters:global([data-cuts]) :global(.at) { position: absolute; top: var(--t-mark); }
  .posters:global([data-cuts]) :global(.track > .hold) { position: sticky; top: calc(var(--site-nav-height) - var(--t-over) - var(--t-before)); }
  .posters:global([data-cuts]) :global(.track > .hold > .poster) { position: sticky; top: var(--site-nav-height); min-height: var(--view); pointer-events: auto; }

  /* ---- standing still ---- */
  .posters :global(:is([data-off], [data-covered], [data-shut]) *) { animation-play-state: paused !important; }
  .posters:global([data-laboured]) :global([data-leaving] *) { animation-play-state: paused !important; }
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
    .posters.posters :global(.track > .hold > .poster) { position: static !important; min-height: 0; transform: none !important; clip-path: none !important; break-inside: avoid; }
    .posters :global(:is([data-cut-from], [data-cut-to], [data-cut-part], [style*='opacity'])) { visibility: visible !important; transform: none !important; opacity: 1 !important; }
  }
</style>
