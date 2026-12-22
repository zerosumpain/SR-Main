<script lang="ts">
  // Beat — one move of the loop as a poster: its figure, what the figure counts, the beat's
  // own words from lib/story, the chapter that tells the whole of it, and a drawing.
  // `side` stands the words on the left of the drawing; `floor` runs the drawing along the
  // foot of the poster, edge to edge, with the words over it.
  import type { Snippet } from 'svelte';
  import type { Ground } from '$lib/now/palette';
  import Figure from '$lib/components/now/Figure.svelte';
  import Poster from '$lib/components/now/Poster.svelte';
  import { app } from '../../lib/appState.svelte';
  import { href } from '../../lib/nav';
  import { STORY, type Beat } from '../../lib/story';

  interface Props {
    is: Beat['id'];
    ground: Ground;
    shape?: 'side' | 'floor';
    value: number | null;
    /** What the figure counts, straight after it. */
    counts: Snippet;
    more?: Snippet;
    key?: Snippet;
    art: Snippet;
  }
  let { is, ground, shape = 'side', value, counts, more, key, art }: Props = $props();
  const n = $derived(STORY.findIndex((b) => b.id === is));
  const beat = $derived(STORY[n]);
</script>

<Poster id="er-{is}" {ground} label="{n + 1}. {beat.title}" {key}>
  <div class="beat {shape}">
    <div class="b-words">
      <div class="b-figure">
        <Figure {value} hero />
        <p class="say">{@render counts()}</p>
      </div>
      <!-- .facts is a word to the cuts, so the rule over it goes when the words do. -->
      <div class="b-rest facts">
        <p class="sub">{app.narrative === 'eli5' ? beat.plain : beat.eng}</p>
        {#if more}<p class="sub">{@render more()}</p>{/if}
        <p class="say"><a href={href(beat.more.part, beat.more.slug)}>{beat.more.label}</a></p>
      </div>
    </div>
    <div class="b-art">{@render art()}</div>
  </div>
</Poster>

<style>
  .beat { flex: 1; display: flex; }
  .b-words { position: relative; z-index: 1; }
  .b-figure, .b-rest { display: grid; gap: 14px; align-content: start; }
  /* The room above and below its digits, taken back. Not a lower line height: the digits need the whole line while they roll. */
  .b-figure :global(.figure) { margin-block: -0.13em -0.08em; }

  .side { align-items: flex-end; }
  .side .b-words { --hero-fit: 34cqi; --hero-max: min(24rem, 38svh); width: 34cqi; display: grid; gap: 20px; }
  .side .b-rest { padding-top: 18px; border-top: 4px solid var(--p-text); }
  .side .b-art { position: absolute; inset: 0 0 0 40cqi; }

  .floor { flex-direction: column; gap: 24px; }
  .floor .b-words { --hero-fit: 40cqi; --hero-max: min(15rem, 25svh); display: flex; gap: clamp(28px, 5cqi, 80px); align-items: flex-end; }
  .floor .b-figure { flex: 1 1 0; min-width: 0; }
  .floor .b-rest { flex: 1.15 1 0; min-width: 0; }
  .floor .b-art { position: relative; flex: 1; min-height: 330px; margin: 0 calc(-1 * var(--pad)) calc(-1 * var(--pad)); }
  :global([data-cuts]) .floor .b-art { margin-bottom: calc(-1 * var(--pad) - 100lvh + 100svh); }

  .b-art > :global(svg) { display: block; width: 100%; height: 100%; }

  @media (max-width: 820px) {
    .beat { flex-direction: column; gap: 22px; align-items: stretch; }
    .side .b-words, .floor .b-words { --hero-fit: calc(100cqi - 2 * var(--pad)); --hero-max: 9.5rem; width: auto; display: grid; gap: 18px; }
    .side .b-art { position: relative; inset: auto; }
    .side .b-art > :global(svg) { height: auto; max-height: 108vw; }
    .side { flex-direction: column-reverse; justify-content: flex-end; }
  }
</style>
