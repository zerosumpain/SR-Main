<script lang="ts">
  // Popularity, speed and relevance in one picture ($lib/news/field). A dot is
  // picked by pointing at it, tabbing to it or tapping it, and the story is
  // written out underneath: a phone has no hover, and a headline is too long for a tooltip.
  import type { DeskBrief, StoryCorrelation } from '$lib/news/desk';
  import { fieldOf, LIT } from '$lib/news/field';
  import type { Pulse } from '$lib/news/pulse';
  import type { NewsStory } from '$lib/news/types';
  import { speedSaid } from '$lib/news/words';
  import Key from '$lib/components/now/Key.svelte';
  import { full, plural } from '$lib/now/maths';

  interface Props {
    stories: NewsStory[];
    pulses: Record<string, Pulse>;
    relevance: Record<string, number>;
    correlations: Record<string, StoryCorrelation>;
    first: DeskBrief['first'];
    onread: (story: NewsStory) => void;
  }
  let { stories, pulses, relevance, correlations, first, onread }: Props = $props();

  let width = $state(1000);
  const HEIGHT = 380;
  const by = $derived(new Map(stories.map((s) => [s.key, s])));
  // Room for a 22px dot and a hair round it, whatever the width.
  const field = $derived(fieldOf(stories.map((s) => s.key), pulses, relevance, first.map((f) => f.key), { x: 27 / Math.max(280, width - 44), y: 27 / (HEIGHT - 44) }));
  let chosen = $state<string | null>(null);
  const shown = $derived(field.dots.find((d) => d.key === chosen) ?? field.dots.find((d) => d.place === 1) ?? field.dots[0]);
  const story = $derived(shown && by.get(shown.key));
  const why = $derived(story && correlations[story.key]);
  const anyLit = $derived(field.dots.some((d) => d.lit));
  const offLit = $derived(field.uncounted.filter((k) => (relevance[k] ?? 0) >= LIT).flatMap((k) => by.get(k) ?? []).slice(0, 5));
  const placed = $derived(field.dots.some((d) => d.place));

  /** The dot as somebody hears it. */
  const heard = (s: NewsStory, lit: boolean) => [s.title, s.sourceLabel, speedSaid(pulses[s.key]), lit ? 'about you' : null].filter(Boolean).join(', ');
  const points = (line: readonly number[]) => {
    const low = Math.min(...line);
    const span = Math.max(...line) - low || 1;
    return line.map((n, i) => `${((i / (line.length - 1)) * 118 + 1).toFixed(1)},${(31 - ((n - low) / span) * 28).toFixed(1)}`).join(' ');
  };
</script>

<header>
  <h2 class="title" id="field-title">What is moving</h2>
  <p class="sub">Each dot is a story, set against the others on its own source. Higher is more talked about, and further right is gaining faster.</p>
</header>

{#if field.dots.length}
  <div class="field" bind:clientWidth={width} style="height: {HEIGHT}px" role="group" aria-label="Stories by how popular they are and how fast they are moving">
    <span class="axis up" aria-hidden="true">More talked about</span>
    <span class="axis along" aria-hidden="true">Gaining faster</span>
    {#each field.dots as d (d.key)}
      {@const s = by.get(d.key)!}
      <button
        type="button" class="dot" class:lit={d.lit} class:first={d.place} aria-pressed={shown?.key === d.key} aria-label={heard(s, d.lit)}
        style="left: calc(22px + {d.x} * (100% - 44px)); bottom: calc(22px + {d.y} * (100% - 44px))"
        onclick={() => (chosen = d.key)} onpointerenter={(e) => { if (e.pointerType === 'mouse') chosen = d.key; }} onfocus={() => (chosen = d.key)}
      ><i>{d.place ?? ''}</i></button>
    {/each}
  </div>
  <div class="keys">
    {#if anyLit}<Key colour="mark" round>About something you follow or keep notes on</Key>{/if}
    <Key colour="mark2" round>Any other story</Key>
    {#if placed}<p class="key-words">The numbered ones are the ones to look at first.</p>{/if}
  </div>
  {#if story}
    {@const p = pulses[story.key]}
    <article class="shown" aria-live="polite">
      <div>
        <h3><a href={story.url} target="_blank" rel="noopener" onclick={() => onread(story)}>{story.title}</a></h3>
        <p>{story.sourceLabel}, {full(story.score)} {plural(story.score, 'point')} and {full(story.commentCount)} {plural(story.commentCount, 'comment')}{#if speedSaid(p)}, {speedSaid(p)}{/if}.</p>
        {#if why}<p class="why">{why.why || `About ${why.names.join(' and ')}.`}</p>{/if}
      </div>
      {#if p.line.length > 2}
        <figure><svg viewBox="0 0 120 34" aria-hidden="true"><polyline points={points(p.line)} /></svg><figcaption>Points and comments, last {p.line.length} readings</figcaption></figure>
      {/if}
    </article>
  {/if}
{:else}
  <p class="say none">Nothing here is counted. These sources give neither points nor comments, so there is nothing to place them by.</p>
{/if}
{#if field.uncounted.length && field.dots.length}
  <p class="sub off">
    {field.uncounted.length} more {plural(field.uncounted.length, 'story is', 'stories are')} on sources that count nothing, so {plural(field.uncounted.length, 'it is', 'they are')} not up there.
    {#if offLit.length}About you: {#each offLit as s, i (s.key)}{i ? '; ' : ''}<a href={s.url} target="_blank" rel="noopener" onclick={() => onread(s)}>{s.title}</a>{/each}.{/if}
  </p>
{/if}

<style>
  header { display: grid; gap: 8px; }
  .title { --title: clamp(1.875rem, 3.4cqi, 4rem); }
  .field { position: relative; margin-top: 18px; border-left: 2px solid var(--p-soft); border-bottom: 2px solid var(--p-soft); }
  .axis { position: absolute; font-size: var(--fs-body-sm); line-height: 1; color: var(--p-soft); pointer-events: none; }
  .up { top: 0; left: 8px; }
  .along { right: 0; bottom: -20px; }
  /* A target bigger than its mark. */
  .dot { position: absolute; display: grid; place-items: center; width: 27px; height: 27px; margin: 0 0 -13.5px -13.5px; padding: 0; border: 0; background: none; cursor: pointer; }
  .dot i { display: grid; place-items: center; width: 11px; height: 11px; border-radius: 50%; background: var(--p-mark2); font-style: normal; }
  .dot.lit i { width: 17px; height: 17px; background: var(--p-mark); }
  .dot.first { z-index: 1; }
  .dot.first i { width: 24px; height: 24px; color: var(--c-ink); font-family: var(--font-display); font-weight: var(--font-display-weight); font-size: var(--fs-body-sm); line-height: 1; }
  .dot[aria-pressed='true'] { z-index: 2; }
  .dot[aria-pressed='true'] i { box-shadow: 0 0 0 2px var(--p-ground), 0 0 0 5px var(--p-text); }
  .dot:focus-visible { outline: none !important; }
  .dot:focus-visible i { box-shadow: 0 0 0 2px var(--p-ground), 0 0 0 7px var(--p-text); }
  .keys { display: flex; flex-wrap: wrap; gap: 8px 26px; margin-top: 28px; }
  .key-words { margin: 0; font-size: var(--fs-body-sm); line-height: 1.4; }
  /* As tall for a short headline as for a long one, so nothing under it jumps as the pointer goes over the dots. */
  .shown { display: flex; gap: 14px 32px; align-items: flex-start; justify-content: space-between; min-height: 132px; margin-top: 16px; padding-top: 14px; border-top: 1px solid var(--p-line); }
  .shown > div { flex: 1; min-width: 0; }
  h3 { margin: 0; font-family: var(--font-body); font-size: var(--fs-display-xs); font-weight: 700; line-height: 1.25; letter-spacing: 0; text-transform: none; overflow-wrap: anywhere; }
  h3 a { color: inherit; text-decoration: none; }
  h3 a:hover { text-decoration: underline; }
  .shown p { margin: 6px 0 0; font-size: var(--fs-body); line-height: 1.42; color: var(--p-soft); }
  .shown .why { color: var(--p-text); font-weight: 600; }
  figure { flex: none; width: 180px; margin: 0; }
  svg { display: block; width: 100%; height: auto; overflow: visible; }
  polyline { fill: none; stroke: var(--p-text); stroke-width: 2; vector-effect: non-scaling-stroke; stroke-linejoin: round; stroke-linecap: round; }
  figcaption { margin-top: 6px; font-size: var(--fs-body-sm); line-height: 1.3; color: var(--p-soft); }
  .off { margin-top: 14px; }
  .none { margin-top: 16px; }
  @media (max-width: 820px) {
    .shown { flex-direction: column; min-height: 210px; }
    figure { display: none; }
  }
</style>
