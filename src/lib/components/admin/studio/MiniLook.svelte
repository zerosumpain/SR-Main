<script lang="ts">
  // A design in miniature, drawn from its own values as a page of the site is
  // now: the top bar, an opener in one of its poster colours with a title in
  // its headline face, words on its page in its text face, and its other paints.
  import type { ThemeLayer } from '$lib/design/model';
  import { postersOf } from '$lib/design/paint-mix';
  import { STOCK_FONTS, STOCK_PALETTE, fontById } from '$lib/design/themes';

  interface Props {
    /** The whole design: everything it does not set is the original's. */
    layer: ThemeLayer;
    text?: string;
  }
  let { layer, text = 'The quick brown fox' }: Props = $props();
  const face = (id: string) => fontById(id)?.stack ?? 'inherit';
  const pal = $derived({ ...STOCK_PALETTE.night, ...layer.palette.night });
  const { paints, grounds } = $derived(postersOf(layer, 'night'));
  const corners = $derived(Math.min(10, Number(layer.knobs.corners ?? 0) * 0.7));
</script>

<span
  class="mini"
  style="--g: {pal.ground}; --i: {pal.ink}; --c: {pal.chrome}; --pg: {grounds.orange.ground}; --pt: {grounds.orange.text}; --radius-card: {corners}px; --font-display: {face(layer.type.display ?? STOCK_FONTS.display)}; --font-display-weight: {layer.type.weight ?? 800}; --font-body: {face(layer.type.body ?? STOCK_FONTS.body)}; --case-title: {layer.knobs.titleCase === 'written' ? 'none' : 'uppercase'}"
  aria-hidden="true"
>
  <span class="bar"></span>
  <span class="hl">Aa</span>
  {#if text}<span class="tx">{text}</span>{/if}
  <span class="pots">{#each [paints.petrol, paints.pale, paints.olive] as p, i (i)}<i style="background: {p}"></i>{/each}</span>
</span>

<style>
  .mini {
    display: grid;
    align-content: start;
    width: 100%;
    min-height: 56px;
    box-sizing: border-box;
    overflow: hidden;
    background: var(--g);
    color: var(--i);
    border: 1px solid var(--line-hair);
    border-radius: var(--radius-card);
  }
  .bar {
    height: 7px;
    background: var(--c);
  }
  .hl {
    padding: 7px 8px 6px;
    font-family: var(--font-display);
    font-weight: var(--font-display-weight);
    font-size: 22px;
    line-height: 0.92;
    letter-spacing: -0.045em;
    text-transform: var(--case-title);
    color: var(--pt);
    background: var(--pg);
  }
  .tx {
    padding: 5px 8px 0;
    font-family: var(--font-body);
    font-size: var(--fs-label-xs);
    white-space: nowrap;
    overflow: hidden;
    text-overflow: ellipsis;
    opacity: 0.8;
  }
  .pots {
    display: flex;
    gap: 3px;
    padding: 6px 8px 7px;
  }
  .pots i {
    width: 10px;
    height: 10px;
  }
</style>
