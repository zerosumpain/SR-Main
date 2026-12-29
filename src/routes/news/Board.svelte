<script lang="ts">
  // The top five on one split-flap board. Each story is one run of flaps:
  // time, source, headline, and the figure the desk is ordered by. The lines stay where they are and what is
  // on them changes, so a new view, filter or order turns the flaps over. As on
  // the front page the flaps are a picture: the headline is a real link lying
  // over them, and is printed underneath whenever they had to cut it short.
  import { onMount, type Snippet } from 'svelte';
  import type { NewsStory } from '$lib/news/types';
  import type { StoryCorrelation } from '$lib/news/desk';
  import type { Pulse } from '$lib/news/pulse';
  import { NEWS_SOURCE_CODES } from '$lib/constants/news-sources';
  import Drawing from '$lib/components/now/Drawing.svelte';
  import { flaps, lamps } from '$lib/now/flaps';
  import { full, plural } from '$lib/now/maths';
  import { useStage } from '$lib/now/stage.svelte';
  import { boardLine, boardNotice, figureOf, flapTime, heatOf, LINES, PHONE, WIDE, type Measure } from './board';
  import StoryNotes from './StoryNotes.svelte';

  interface Props {
    stories: NewsStory[];
    /** When the desk was gathered. */
    now: string;
    /** What the figure at the end of a line is. */
    by: Measure;
    /** The highest of those on the desk: every row of lamps is to this scale. */
    most: number;
    correlations: Record<string, StoryCorrelation>;
    read: Set<string>;
    kept: Set<string>;
    /** Where daydream's note on a story is, by its key. */
    notes: Record<string, string>;
    pulses: Record<string, Pulse>;
    votes: Record<string, 1 | -1>;
    onread: (story: NewsStory) => void;
    /** The controls, in the head of the board. */
    head: Snippet;
  }
  let { stories, now, by, most, correlations, read, kept, notes, pulses, votes, onread, head }: Props = $props();

  const stage = useStage();
  let small = $state(false);
  let face = $state('monospace');
  const lines = $derived(
    Array.from({ length: LINES }, (_, i) => {
      const story = stories[i] ?? null;
      const words = story && { title: story.title, time: flapTime(story.publishedAt, now), code: NEWS_SOURCE_CODES[story.source] ?? '?', figure: figureOf(story, by) };
      const set = !stories.length && i === 1 ? boardNotice('Nothing on this line. Try another platform.', small) : boardLine(words, small);
      return {
        story,
        // Both boards are worked out here, so the server can print the right one for either.
        cut: { wide: boardLine(words, false).cut, phone: boardLine(words, true).cut },
        data: { rows: set.rows, figures: set.figures, cols: (small ? PHONE : WIDE).cols, line: i, face },
        lamps: { comments: story ? figureOf(story, by) : 0, most, line: i },
        // The one that is not on the flaps.
        other: story && (by === 'heat' ? (story.score ? `${full(story.score)} ${plural(story.score, 'point')}` : undefined) : heatOf(story) ? `heat ${heatOf(story)}` : undefined),
      };
    }),
  );

  /** One line at a time turns itself over. Not while the page is held still. */
  let nudges = $state(0);
  $effect(() => {
    if (!stage?.live || stage.held) return;
    const id = setInterval(() => nudges++, 3200);
    return () => clearInterval(id);
  });
  const nudged = (line: number) => Math.floor((nudges + LINES - 1 - line) / LINES);

  onMount(() => {
    const phone = matchMedia('(max-width: 820px)');
    const follow = () => (small = phone.matches);
    follow();
    phone.addEventListener('change', follow);
    void document.fonts.ready.then(() => (face = getComputedStyle(document.documentElement).getPropertyValue('--font-mono').trim() || 'monospace'));
    return () => phone.removeEventListener('change', follow);
  });
</script>

<div class="board" style="--wide: {WIDE.cols}; --wide-rows: {WIDE.rows}; --phone: {PHONE.cols}; --phone-rows: {PHONE.rows}">
  {@render head()}
  <ol>
    {#each lines as l, i (i)}
      <li class="line">
        <div class="run">
          {#if stage?.live}<div class="flaps"><Drawing painting={flaps} data={{ ...l.data, nudge: nudged(i) }} /></div>{/if}
          {#if l.story}
            {@const s = l.story}
            <a href={s.url} target="_blank" rel="noopener" onclick={() => onread(s)} onauxclick={(e) => { if (e.button === 1) onread(s); }}>
              <span class="written" class:sr-only={stage?.live}>{s.title}</span><span class="sr-only">, {full(figureOf(s, by))} {by}</span>
            </a>
          {/if}
        </div>
        <div class="lamps">{#if most && stage?.live}<Drawing painting={lamps} data={l.lamps} />{/if}</div>
        <div class="under">
          {#if l.story}
            {#if l.cut.wide || l.cut.phone}<p class="whole" class:wide={l.cut.wide} class:phone={l.cut.phone} aria-hidden="true">{l.story.title}</p>{/if}
            <StoryNotes story={l.story} why={correlations[l.story.key]} read={read.has(l.story.key)} kept={kept.has(l.story.key)} note={notes[l.story.key]} figures={l.other || undefined} pulse={pulses[l.story.key]} vote={votes[l.story.key]} />
          {/if}
        </div>
      </li>
    {/each}
  </ol>
</div>

<style>
  /* Black in both themes, and everything on it is told so. */
  .board {
    --p-ground: var(--c-ink);
    --p-text: var(--c-cream);
    --p-soft: color-mix(in srgb, var(--c-cream) 80%, var(--c-ink));
    --p-line: color-mix(in srgb, var(--c-cream) 26%, var(--c-ink));
    --tracks: var(--c-pale);
    --edge: clamp(12px, 1.6vw, 24px);
    --cell: calc((100cqi - 2 * var(--pad) - 2 * var(--edge)) / var(--wide));
    --run: calc(var(--cell) * 1.4 * var(--wide-rows));
    background: var(--p-ground);
    color: var(--p-text);
  }
  ol { margin: 0; padding: 6px var(--edge) 12px; list-style: none; }
  .line { padding: 9px 0 5px; }
  .run { position: relative; height: var(--run); }
  .flaps { height: 100%; }
  .run a { position: absolute; inset: 0; color: inherit; text-decoration: none; }
  .run a:hover { outline: 2px solid var(--c-orange); outline-offset: 3px; }
  .written:not(:global(.sr-only)) { display: block; max-height: 100%; overflow: hidden; font-size: var(--fs-body-lg); line-height: 1.3; }
  .lamps { height: 9px; margin-top: 2px; }
  .under { min-height: calc(var(--fs-body-sm) * 1.4); margin-top: 3px; }
  .whole { display: none; margin: 0 0 2px; font-size: var(--fs-body); line-height: 1.35; overflow-wrap: anywhere; }
  .whole.wide { display: block; }
  @media (max-width: 820px) {
    .board { --edge: 10px; --cell: calc((100cqi - 2 * var(--edge)) / var(--phone)); --run: calc(var(--cell) * 1.5 * var(--phone-rows)); margin-inline: calc(var(--pad) * -1); }
    .line { padding: 12px 0 2px; }
    .whole.wide { display: none; }
    .whole.phone { display: block; }
  }
</style>
