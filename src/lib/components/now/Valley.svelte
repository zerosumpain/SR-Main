<script lang="ts">
  // The small made-up world where an AI does the thinking. Only rendered while
  // the valley has a day to give: the page says nothing at all while it is
  // quiet, not even that it is.
  import { eachWords, full, plural, tally } from '$lib/now/maths';
  import { HUTS, LANTERNS, RAYS, RIDGES, valley as painting } from '$lib/now/valley';
  import Drawing from './Drawing.svelte';
  import Fact from './Fact.svelte';
  import Figure from './Figure.svelte';
  import Key from './Key.svelte';
  import Poster from './Poster.svelte';

  let { valley }: { valley: { day: number; generation: number | null; invented: number | null; places: number | null } } = $props();
  /** ", a ridge each", or nothing once a ridge has to stand for several. */
  const each = (n: number | null, cap: number, what: string) => (n && n > 1 && tally(n, cap).per === 1 ? `, a ${what} each` : '');
</script>

<Poster id="valley" ground="olive" label="Meanwhile, in the valley">
  {#snippet key()}<Key colour="mark" w={3} h={16}>{eachWords('ray', tally(valley.day, RAYS).per, 'day', 'days')}</Key>{/snippet}
  <div class="valley">
    <div class="land" data-cut-from data-cut-to><Drawing {painting} data={{ ...valley }} /></div>
    <div class="top">
      <div class="day"><Figure value={valley.day} hero /></div>
      <p class="say">{plural(valley.day, 'day')}, by their calendar, in a small made-up world where an AI does the thinking for the two people in it. Nobody tells them what to do, me included.</p>
    </div>
    <div class="facts">
      {#if valley.generation !== null}<Fact value={valley.generation}>{plural(valley.generation, 'generation')}{each(valley.generation, RIDGES, 'ridge')}</Fact>{/if}
      {#if valley.invented !== null}<Fact value={valley.invented}>{plural(valley.invented, 'thing')} invented by them, not me<span class="wide">{each(valley.invented, LANTERNS, 'lantern')}</span></Fact>{/if}
      {#if valley.places !== null}<Fact value={valley.places}>{plural(valley.places, 'place')} found<span class="wide">{each(valley.places, HUTS, 'hut')}</span></Fact>{/if}
    </div>
  </div>
</Poster>

<style>
  .valley { flex: 1; display: flex; flex-direction: column; justify-content: space-between; gap: 40px; min-height: 700px; }
  .land { position: absolute; inset: 0; }
  .top, .facts { position: relative; display: flex; justify-content: space-between; }
  .top { --hero-fit: 50cqi; --hero-max: 18rem; align-items: flex-start; gap: 20px 60px; }
  .top .say { width: 32cqi; padding-top: 1cqi; }
  .facts { gap: 20px 40px; }
  .facts > :global(.fact) { flex: 0 1 16rem; }
  @media (max-width: 820px) {
    .valley { min-height: 960px; }
    .top { --hero-fit: calc(100cqi - 2 * var(--pad)); --hero-max: 13rem; flex-direction: column; }
    .top .say { width: auto; padding: 0; }
    .facts { gap: 14px; }
    .facts > :global(.fact) { flex: 1 1 0; }
    .wide { display: none; }
  }
</style>
