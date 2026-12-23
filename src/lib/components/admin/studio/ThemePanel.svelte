<script lang="ts">
  // The design studio's Looks: whole looks (colours, type and finish in one
  // press), the colour schemes, and which ground a first-time visitor sees.
  // Everything it sets goes to the part of the site being changed: every page,
  // a section or one page.
  import type { Snippet } from 'svelte';
  import MiniLook from '$lib/components/admin/studio/MiniLook.svelte';
  import type { PanelProps } from '$lib/components/admin/studio/panel';
  import { knobNow, lookKnobs } from '$lib/design/controls';
  import type { KnobId } from '$lib/design/knobs';
  import { putLook, putScheme } from '$lib/design/looks';
  import { emptyLayer, mergeLayers, type ThemeLayer } from '$lib/design/model';
  import { postersOf } from '$lib/design/paint-mix';
  import { LOOKS, PAIRINGS, SCHEMES, STOCK_FONTS, type Look, type Scheme } from '$lib/design/themes';

  interface Props extends PanelProps {
    mode: 'day' | 'night' | undefined;
    onmode: (m: 'day' | 'night') => void;
    /** The owner's own versions, above the ready-made looks. */
    versions?: Snippet;
  }
  let { layer, inherited, edit, site, mode, onmode, versions }: Props = $props();

  const eff = $derived(mergeLayers(inherited, layer));
  const schemeNow = $derived(eff.scheme ?? (eff.palette.day || eff.palette.night ? null : 'original'));

  /** What putting a look, or a scheme, on would give: the paints set by hand stay. */
  function wearing(look: Look): ThemeLayer {
    const l = { ...emptyLayer(), paints: eff.paints };
    putLook(l, look, false, {});
    return l;
  }
  const pots = (sc: Scheme): string[] => {
    const l = { ...emptyLayer(), paints: eff.paints };
    putScheme(l, sc, false);
    const { paints } = postersOf(l, 'night');
    return [paints.orange, paints.petrol, paints.pale];
  };

  const lookOn = (look: Look) => {
    const pr = PAIRINGS.find((p) => p.id === look.pairing)!;
    const type = eff.type.display ?? 'inter';
    return schemeNow === look.scheme && type === pr.display && (eff.type.body ?? STOCK_FONTS.body) === pr.body && (eff.grain ?? 1) === look.grain && Object.entries(lookKnobs(look)).every(([id, v]) => knobNow(id as KnobId, eff.knobs) === v);
  };
</script>

{@render versions?.()}

<section class="colour">
  <h3>Whole looks</h3>
  <p class="help">Colours, posters, type, shape and texture in one press. Pick one, then fine-tune it in the other sections. How big text is, and how it reads, stay as you set them.</p>
  <div class="cards sr-grid" data-kind="cols" style="--cols: 2">
    {#each LOOKS as look (look.id)}
      <button type="button" class="card" class:on={lookOn(look)} aria-pressed={lookOn(look)} onclick={() => edit((l) => putLook(l, look, site, inherited.knobs))}>
        <MiniLook layer={wearing(look)} />
        <span class="c-name">{look.name}</span>
        <span class="c-sub">{look.blurb}</span>
      </button>
    {/each}
  </div>
</section>

<section class="colour">
  <h3>Colour schemes</h3>
  <p class="help">The page, its cards, its text and the top bar, in both light and dark, with highlight colours that suit them.</p>
  <div class="cards sr-grid" data-kind="cols" style="--cols: 3">
    {#each SCHEMES as sc (sc.id)}
      <button
        type="button"
        class="card"
        class:on={schemeNow === sc.id}
        aria-pressed={schemeNow === sc.id}
        title={sc.blurb}
        onclick={() => edit((l) => putScheme(l, sc, site))}
      >
        <span class="pair sr-grid" data-kind="cols" style="--cols: 2">
          {#each [sc.day, sc.night] as pal, i (i)}
            <span class="mini" style="--g: {pal.ground}; --s: {pal.surface}; --i: {pal.ink}; --c: {pal.chrome}; --a: {i ? sc.accent.night : sc.accent.day}">
              <span class="bar"></span>
              <span class="ln"></span>
              <span class="dot"></span>
            </span>
          {/each}
        </span>
        <span class="pots">{#each pots(sc) as p, i (i)}<i style="background: {p}"></i>{/each}</span>
        <span class="c-name">{sc.name}</span>
      </button>
    {/each}
  </div>
</section>

{#if site}
  <section class="colour">
    <h3>First visit</h3>
    <p class="help">What a visitor sees before they choose light or dark with the switch in the top bar. Their own choice always wins.</p>
    <div class="seg" role="group" aria-label="First visit">
      <button type="button" class:on={(mode ?? 'night') === 'night'} aria-pressed={(mode ?? 'night') === 'night'} onclick={() => onmode('night')}>Dark</button>
      <button type="button" class:on={mode === 'day'} aria-pressed={mode === 'day'} onclick={() => onmode('day')}>Light</button>
    </div>
  </section>
{/if}

<style>
  .colour {
    padding: 16px;
    border-bottom: 1px solid var(--line-hair);
  }
  h3 {
    font-weight: 600;
    margin: 0 0 4px;
    font-size: var(--fs-body);
  }
  .help {
    margin: 0 0 12px;
    font-size: var(--fs-label);
    color: var(--text-muted);
    line-height: 1.45;
  }
  /* The posters the scheme's colours paint. */
  .pots {
    display: flex;
    height: 14px;
  }
  .pots i {
    flex: 1;
  }
  .cards {
    gap: 10px;
  }
  /* Doubled class: admin's global pressed-button styles must not repaint a card. */
  .card.card {
    display: grid;
    gap: 6px;
    align-content: start;
    justify-items: start;
    padding: 8px;
    border: 2px solid var(--line-hair);
    border-radius: 2px;
    background: transparent;
    color: inherit;
    font: inherit;
    text-align: left;
    cursor: pointer;
  }
  .card.card:hover {
    border-color: var(--line-strong);
  }
  .card.card.on {
    border-color: var(--accent);
    background: var(--accent-tint-08);
  }
  .c-name {
    font-size: var(--fs-label);
    font-weight: 600;
  }
  .c-sub {
    font-size: var(--fs-label-xs);
    color: var(--text-muted);
    line-height: 1.4;
  }
  .pair {
    gap: 3px;
    width: 100%;
  }
  .mini {
    position: relative;
    display: grid;
    align-content: start;
    gap: 4px;
    width: 100%;
    height: 40px;
    padding: 12px 5px 4px;
    overflow: hidden;
    background: var(--g);
    color: var(--i);
    border: 1px solid var(--line-hair);
  }
  .bar {
    position: absolute;
    inset: 0 0 auto 0;
    height: 6px;
    background: var(--c);
  }
  .ln {
    display: block;
    height: 10px;
    background: var(--s);
    border: 1px solid color-mix(in srgb, var(--i) 18%, transparent);
  }
  .dot {
    position: absolute;
    right: 6px;
    bottom: 6px;
    width: 10px;
    height: 10px;
    border-radius: 100px;
    background: var(--a);
  }
  .seg {
    display: inline-flex;
  }
  .seg button {
    font: inherit;
    font-size: var(--fs-label);
    padding: 8px 14px;
    margin-left: -1px;
    border: 1px solid var(--line-strong);
    border-radius: 0;
    background: transparent;
    color: inherit;
    cursor: pointer;
  }
  .seg button.on {
    background: var(--text-primary);
    color: var(--bg);
    border-color: var(--text-primary);
  }
</style>
