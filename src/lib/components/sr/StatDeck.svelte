<script module lang="ts">
  export interface StatTile {
    label: string;
    value: string;
    unit?: string | null;
    /** The line under the figure — a delta, a window, a source. */
    sub?: string | null;
    /** `good` / `down` colour the sub line; `lit` marks the one tile that is "now". */
    tone?: 'good' | 'down' | 'lit' | null;
    href?: string | null;
  }
</script>

<script lang="ts">
  // The stat deck: the tiles that answer "what is the state of play?" under a
  // cover or title band. One component for both registers — on ink (a cover)
  // and on paper (inside a band) — because a deck appears in both on one page.
  //
  // Grid: auto-fit tracks at the figures size (the studio's "Figures"), or the
  // small-tiles size for a deck squeezed beside a title; the tile gap. NEVER a 1px-gap
  // hairline grid over auto-fit: unfilled tracks paint as stray rules (the
  // handoff's own trap note). Each tile carries its own border instead.

  // On a coloured band a figure is set as big as its own tile will hold on one line.
  import { emVar, wordEms } from '$lib/design/word-width';

  let { tiles, dark = false, size = 'figures' }: { tiles: StatTile[]; dark?: boolean; size?: 'figures' | 'chips' } = $props();
</script>

<dl class="deck" class:dark class:chips={size === 'chips'} style="--min: {size === 'chips' ? 'var(--layout-chip-min)' : 'var(--layout-figure-min)'}">
  {#each tiles as t (t.label)}
    <div class="tile" class:lit={t.tone === 'lit'} class:linked={!!t.href} style="--em: {emVar(wordEms(t.value) + (t.unit?.length ?? 0) * 0.3)}">
      <!-- A <dl> may only hold div/dt/dd, so a linked tile is a div whose
           label is the link, stretched over the whole tile. -->
      <dt>{#if t.href}<a class="tile-link" href={t.href}>{t.label}</a>{:else}{t.label}{/if}</dt>
      <dd class="fig">{t.value}{#if t.unit}<span class="unit">{t.unit}</span>{/if}</dd>
      {#if t.sub}<dd class="sub" class:good={t.tone === 'good'} class:down={t.tone === 'down'}>{t.sub}</dd>{/if}
    </div>
  {/each}
</dl>

<style>
  .deck {
    display: grid;
    grid-template-columns: repeat(auto-fit, minmax(min(var(--min), 100%), 1fr));
    gap: var(--tile-gap);
    margin: 0;
  }
  .tile {
    display: flex;
    flex-direction: column;
    gap: 8px;
    min-width: 0;
    padding: calc(var(--tile-pad-paper) * var(--density));
    background: var(--tile-fill, var(--bg));
    border: var(--border-w) solid var(--card-line, var(--card-border));
    border-radius: var(--radius-card);
    box-shadow: var(--card-shadow, none);
    transition: border-color var(--t-border) var(--ease-out);
  }
  .tile.linked {
    position: relative;
  }
  .tile-link {
    color: inherit;
    text-decoration: none;
  }
  .tile-link::after {
    content: '';
    position: absolute;
    inset: 0;
  }
  .tile-link:focus-visible {
    outline: none;
  }
  .tile.linked:has(.tile-link:focus-visible) {
    outline: var(--focus-w) solid var(--accent);
    outline-offset: 2px;
  }
  .tile.linked:hover {
    border-color: var(--accent);
  }
  .dark .tile {
    padding: calc(var(--tile-pad) * var(--density));
    background: var(--tile-fill-ink, var(--on-ink-05));
    border-color: var(--card-line, var(--on-ink-16));
  }
  .dark .tile.linked:hover {
    border-color: var(--accent-on-dark);
  }
  /* On a coloured band, as the front page sets a figure: big and bare, under a heavy rule. */
  :global([data-ground]) .dark .tile,
  :global([data-ground]) .dark .tile.lit {
    padding: 12px 0 0;
    background: var(--tile-fill-ink, none);
    border: 0;
    border-top: 4px solid var(--p-text);
    border-radius: 0;
    box-shadow: none;
  }
  :global([data-ground]) .dark .tile.linked:hover {
    border-top-color: var(--p-mark);
  }
  :global([data-ground]) .dark .tile {
    container-type: inline-size;
  }
  :global([data-ground]) .dark .fig {
    font-size: clamp(1.25rem, 97cqi / var(--em), var(--fs-poster-figure));
  }
  :global([data-ground]) .dark.chips .fig {
    font-size: clamp(1.125rem, 97cqi / var(--em), var(--fs-figure));
  }
  .tile.lit {
    border-color: var(--accent-tint-35);
    background: var(--accent-tint-04);
  }
  .dark .tile.lit {
    background: var(--accent-on-dark-09);
    border-color: var(--accent-on-dark-40);
  }
  dt {
    font-family: var(--font-mono);
    font-size: var(--fs-label-xs);
    letter-spacing: var(--tracking-label);
    text-transform: var(--case-label);
    color: var(--text-muted);
  }
  .dark dt {
    color: var(--on-ink-70);
  }
  dd {
    margin: 0;
  }
  .fig {
    font-family: var(--font-display);
    font-weight: var(--font-display-weight);
    font-size: var(--fs-figure);
    line-height: var(--lh-figure);
    letter-spacing: var(--tracking-title);
    font-variant-numeric: tabular-nums;
    overflow-wrap: anywhere;
  }
  .dark .fig {
    color: var(--chrome-ink);
  }
  .lit .fig {
    color: var(--accent-text);
  }
  .dark .lit .fig {
    color: var(--accent-on-dark);
  }
  .unit {
    font-family: var(--font-mono);
    font-size: var(--fs-label-xs);
    font-weight: 400;
    letter-spacing: 0;
    margin-left: 4px;
    color: var(--text-muted);
  }
  .dark .unit {
    color: var(--on-ink-55);
  }
  .sub {
    font-size: var(--fs-label);
    line-height: 1.4;
    color: var(--text-secondary);
  }
  .dark .sub {
    color: var(--on-ink-80);
  }
  .sub.good {
    color: var(--good);
  }
  .dark .sub.good {
    color: var(--good-on-dark);
  }
  .sub.down {
    color: var(--trend-down);
  }
  .dark .sub.down {
    color: var(--accent-on-dark);
  }
</style>
