<script lang="ts">
  // Band — one section of a chapter: a flat ground from the front page's palette, edge to
  // edge, with its words and its drawing on it. The ground sets every colour below it
  // (--p-text, --p-mark and the study's own --fg, --tone and so on, in +layout.svelte), so a
  // component never needs to be told what it is standing on.
  //
  // Without a `ground` it takes the page's rhythm: a part's own colour for `part`, the dark
  // page for `ink`, and cream for `paper`.
  import type { Snippet } from 'svelte';
  import type { Ground } from '$lib/now/palette';
  import { PART_GROUND } from '../../lib/grounds';
  import type { PartId } from '../../lib/nav';

  interface Props {
    ground?: Ground | 'part';
    part?: PartId;
    id?: string;
    /** Vertical padding: hero is tall, tight is for a strip. */
    pad?: 'hero' | 'normal' | 'tight' | 'none';
    label?: string;
    /** It comes up out of the colour of the band before it as the page is scrolled. For the one place in a chapter where it turns to something else, and for the way on. */
    fade?: boolean;
    children: Snippet;
  }
  let { ground = 'ink', part, id, pad = 'normal', label, fade = false, children }: Props = $props();
  const on = $derived<Ground>(ground === 'part' ? (part ? PART_GROUND[part] : 'ink') : ground);
  /** What it comes out of. It has to look, because the bands on a page are not told about each other. */
  let before = $state('ink');
  const look = (el: HTMLElement) => { before = (el.previousElementSibling as HTMLElement | null)?.dataset.ground ?? 'ink'; };
</script>

<section class="poster band pad-{pad}" class:fade data-ground={on} data-part={part} {id} aria-label={label} {@attach look}>
  {@render children()}
  {#if fade}<span class="veil" data-ground={before} aria-hidden="true"></span>{/if}
</section>

<style>
  .band { --word-fit: 100cqi; container-type: inline-size; overflow: clip; padding-inline: var(--gutter); scroll-margin-top: var(--site-nav-height, 0px); }
  .pad-hero { padding-block: clamp(28px, 3vw, 48px) clamp(40px, 5vw, 80px); }
  .pad-normal { padding-block: clamp(48px, 6vw, 96px); }
  .pad-tight { padding-block: clamp(24px, 3vw, 40px); }

  /* The scroll itself moves it, so it runs backwards too and nothing waits for a script. Where a browser can't, or the reader would rather it didn't, the band is simply there. */
  .veil { position: absolute; z-index: 5; inset: 0; opacity: 0; pointer-events: none; }
  @supports (animation-timeline: view()) {
    @media screen and (prefers-reduced-motion: no-preference) {
      .fade { view-timeline: --band block; }
      .veil { animation: lift linear both; animation-timeline: --band; animation-range: entry 6vh entry min(52vh, 460px); }
    }
  }
  @keyframes lift { from { opacity: 1; } to { opacity: 0; } }
</style>
