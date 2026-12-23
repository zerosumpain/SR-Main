<script lang="ts">
  // What people read most in the last four weeks, a pile of paper for each
  // page. Every pile is a link to the page it counts. There may be fewer than
  // six, and one sheet stands for the same number of views in all of them.
  import { eachWords, full, plural } from '$lib/now/maths';
  import { pile, sheetsIn, sheetWorth, type PileData } from '$lib/now/paper';
  import Drawing from './Drawing.svelte';
  import Figure from './Figure.svelte';
  import Key from './Key.svelte';
  import Poster from './Poster.svelte';

  interface Props {
    /** Up to six, most read first; it may well be fewer. */
    top: { label: string; href: string; views: number }[];
    /** The counter is answering, so an empty list means nobody has read anything. */
    answering: boolean;
  }
  let { top, answering }: Props = $props();

  const per = $derived(sheetWorth(top.map((p) => p.views)));
  // The next poster is folded up in a cover: the second pile's, or on a phone the last one's, because that is the row on the screen.
  const [wide, low] = $derived([Math.min(1, top.length - 1), top.length - 1]);
  const goes = (i: number): PileData['goes'] => (i === wide ? (i === low ? 'both' : 'wide') : i === low ? 'small' : undefined);
  const piles = $derived(top.map((p, index) => ({ ...p, data: { sheets: sheetsIn(p.views, per), index, goes: goes(index) } })));
  // The first pile has the only orange cover, and the cut needs to know.
  const cover = $derived({ wide: top.length > 1 ? 'cover' : 'orange', both: top.length > 1 ? 'cover' : 'orange', small: 'low' });
  const most = $derived(Math.max(1, ...piles.map((p) => p.data.sheets)));
</script>

<Poster id="read" ground="cream" label="Most read, 28 days" tall={top.length > 0} quiet={answering ? null : 'A few piles of paper, when I can count them.'}>
  {#snippet key()}
    {#if top.length}<Key colour="mark" w={16} h={11}>{eachWords('sheet of paper', per, 'view', 'views')}</Key>{/if}
  {/snippet}
  <div class="top">
    <h3 class="title">What people actually read</h3>
    {#if top.length}
      <p class="say">{top[0].label} has the tallest pile, not that anyone is competing. Pick a pile to go and read it yourself.</p>
    {/if}
  </div>
  {#if piles.length}
    <!-- Not an <ol>: a cut fades those as words, and the piles are the drawing. -->
    <div role="list" data-cut-part="piles" class="piles" class:odd={piles.length === 5} class:threes={piles.length === 6}>
      {#each piles as p (p.href)}
        <div role="listitem" class="one">
          <a href={p.href}>
            <span class="shelf"><span class="pile" data-cut-from={p.data.goes && cover[p.data.goes]} style="--tall: {p.data.sheets / most}"><Drawing painting={pile} data={p.data} touch /></span></span>
            <Figure value={p.views} />
            <p class="name"><span class="sr-only">{plural(p.views, 'view')}, </span>{p.label}</p>
          </a>
        </div>
      {/each}
    </div>
  {:else}
    <p class="say">Nothing yet this month. The paper is still in its packet.</p>
  {/if}
</Poster>

<style>
  .top { display: flex; flex-wrap: wrap; justify-content: space-between; align-items: flex-end; gap: 16px 60px; }
  .title { flex: 1.7 1 560px; }
  .top .say { flex: 1 1 300px; }
  .piles { flex: 1; display: flex; flex-wrap: wrap; align-items: flex-start; gap: 28px clamp(14px, 2cqi, 34px); margin: 0; padding: 0; }
  .one { flex: 1 1 0; min-width: 0; max-width: 300px; }
  a { display: block; color: inherit; text-decoration: none; font-size: clamp(2.375rem, 4.2cqi, 3.75rem); }
  /* Every shelf is as high as the tallest pile, so the figures under them line up. */
  .shelf { --room: clamp(200px, 29svh, 380px); display: flex; align-items: flex-end; height: calc(84px + var(--room)); margin-bottom: 12px; }
  .pile { flex: 1; min-width: 0; height: calc(84px + var(--room) * var(--tall)); }
  .name { min-height: 2.5em; margin: 4px 0 0; font-size: var(--fs-body-lg); line-height: 1.25; text-decoration: underline; text-decoration-thickness: 1px; text-underline-offset: 0.2em; }
  a:hover .name { text-decoration-thickness: 3px; }
  @media (max-width: 820px) {
    .title { flex-basis: 100%; }
    .piles { align-items: flex-end; gap: 16px 20px; }
    .one { flex: 0 1 calc(50% - 10px); max-width: none; }
    .shelf { --room: 250px; height: auto; }
    .name { min-height: 3.75em; }
    a { font-size: 2.75rem; }
    /* The two tallest side by side, the rest in one row, so the last pile isn't left by itself. */
    .threes .one, .odd .one:nth-child(n + 3) { flex-basis: calc((100% - 28px) / 3); }
    .odd, .threes { column-gap: 14px; }
    .odd .one:nth-child(-n + 2) { flex-basis: calc(50% - 7px); }
    :is(.threes .one, .odd .one:nth-child(n + 3)) a { font-size: 2rem; }
    :is(.threes .one, .odd .one:nth-child(n + 3)) .name { font-size: var(--fs-body-sm); overflow-wrap: anywhere; }
  }
</style>
