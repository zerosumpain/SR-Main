<script lang="ts">
  // Shelves — everything the build used to remember, as a library: one spine for a lesson, or for a
  // few of them once there are more than would fit (lib/paint/library).
  import Figure from '$lib/components/now/Figure.svelte';
  import Key from '$lib/components/now/Key.svelte';
  import { eachWords, tally } from '$lib/now/maths';
  import { library, shelving, stock } from '../../../lib/paint/library';
  import Living from '../Living.svelte';

  let { lessons }: { lessons: number } = $props();
  const books = $derived(tally(lessons, 420));
  const n = $derived(Math.ceil(lessons / books.per));
  // As many shelves as it takes at this width. Before the page wakes up, a guess.
  let width = $state(0);
  const high = $derived(width ? stock(n, width).rows * shelving(width).row : 0);
</script>

<div class="lib">
  <div class="lead"><p class="n"><Figure value={lessons} /></p><p class="say">lessons it held when it was retired.</p></div>
  <div class="shelves" bind:clientWidth={width} style:height={high ? `${high}px` : undefined}><Living painting={library} data={{ n }} says="Shelves of books, and a librarian on a ladder." /></div>
  <Key colour="ink" w={9} h={22}>{eachWords('spine', books.per, 'lesson', 'lessons')}</Key>
</div>

<style>
  .lib { display: grid; gap: 20px; }
  .lead { display: flex; flex-wrap: wrap; align-items: flex-end; gap: 8px 28px; }
  .n { margin: 0; font-size: clamp(5rem, 15cqi, 15rem); line-height: 1; }
  .lead .say { flex: 1 1 260px; padding-bottom: 0.8em; }
  .shelves { min-height: 98px; height: 490px; margin: 0 calc(-1 * var(--gutter)); }
</style>
