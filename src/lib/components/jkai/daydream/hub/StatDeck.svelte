<script lang="ts">
  // The tile deck — the shape /health's `SegmentTotals` uses, in both registers.
  //
  // Each tile carries its OWN border with a real gap between them. The
  // tempting alternative (`gap: 1px` over a background, so the gaps read as
  // hairlines) paints every unfilled `auto-fit` track as a solid block the
  // moment the row is not full, which is most of the time on a hub whose decks
  // are three and four tiles wide. That trap is written up in the /health
  // handoff and it is the same one here.
  import type { DeckTile } from './types';

  interface Props {
    tiles: DeckTile[];
    /** On the `#1a1008` bands. Changes every colour, not just the text. */
    dark?: boolean;
    /** The section type: figures (the studio's "Figures"), or small tiles
     *  for a deck that must fit five across. */
    size?: 'figures' | 'chips';
  }

  let { tiles, dark = false, size = 'figures' }: Props = $props();
</script>

<div class="dk" class:dark style="--dk-min: {size === 'chips' ? 'var(--layout-chip-min)' : 'var(--layout-figure-min)'}">
  {#each tiles as t (t.key)}
    <div class="dk-tile" class:lit={t.lit}>
      <p class="dk-label">{t.label}</p>
      <p class="dk-value tone-{t.tone ?? 'steady'}">
        {t.value}{#if t.suffix}<span class="dk-suffix">{t.suffix}</span>{/if}
      </p>
      {#if t.sub}<p class="dk-sub">{t.sub}</p>{/if}
    </div>
  {/each}
</div>

<style>
  .dk {
    display: grid;
    grid-template-columns: repeat(auto-fit, minmax(min(100%, var(--dk-min)), 1fr));
    gap: 12px;
  }

  .dk-tile {
    border: var(--border-w) solid var(--card-line, var(--card-border));
    background: var(--tile-fill, var(--surface-card));
    padding: calc(16px * var(--density));
    border-radius: var(--radius-card);
    box-shadow: var(--card-shadow, none);
    min-width: 0;
  }
  .dk-tile.lit {
    border-color: var(--accent-tint-35);
    background: var(--accent-tint-04);
  }
  .dk.dark .dk-tile {
    border-color: var(--card-line, var(--on-ink-16));
    background: var(--tile-fill-ink, var(--on-ink-05));
  }
  .dk.dark .dk-tile.lit {
    border-color: var(--accent-on-dark-40);
    background: var(--accent-on-dark-09);
  }

  .dk-label {
    font-family: var(--font-mono);
    font-size: var(--fs-label-xs);
    letter-spacing: 0.15em;
    text-transform: uppercase;
    color: var(--text-muted);
    margin: 0 0 10px;
  }
  .dk.dark .dk-label {
    color: var(--on-ink-55);
  }
  .dk-tile.lit .dk-label {
    color: var(--accent-text);
  }
  .dk.dark .dk-tile.lit .dk-label {
    color: var(--accent-on-dark);
  }

  .dk-value {
    font-family: var(--font-display);
    font-size: 32px;
    line-height: 0.9;
    letter-spacing: var(--tracking-display);
    margin: 0;
    overflow-wrap: anywhere;
  }
  .dk-suffix {
    font-size: 17px;
    color: var(--text-muted);
    margin-left: 2px;
  }
  .dk.dark .dk-suffix {
    color: var(--on-ink-70);
  }

  /* Paper tones. */
  .dk-value.tone-good {
    color: var(--good);
  }
  .dk-value.tone-action {
    color: var(--accent-text);
  }
  .dk-value.tone-urgent {
    color: var(--error);
  }
  .dk-value.tone-watch {
    color: var(--warn);
  }
  .dk-value.tone-steady {
    color: var(--text-primary);
  }
  .dk-value.tone-quiet {
    color: var(--text-muted);
  }

  /* On dark the olive and the orange both move — the paper values go muddy on
     #1a1008, which is exactly the deviation the /health handoff records. */
  .dk.dark .dk-value.tone-good {
    color: var(--good-on-dark);
  }
  .dk.dark .dk-value.tone-action {
    color: var(--accent-on-dark);
  }
  .dk.dark .dk-value.tone-urgent {
    color: color-mix(in srgb, var(--error) 55%, var(--chrome-ink));
  }
  .dk.dark .dk-value.tone-watch {
    color: color-mix(in srgb, var(--warn) 65%, var(--chrome-ink));
  }
  .dk.dark .dk-value.tone-steady {
    color: var(--chrome-ink);
  }
  .dk.dark .dk-value.tone-quiet {
    color: var(--on-ink-70);
  }

  .dk-sub {
    font-size: var(--fs-label);
    line-height: 1.45;
    color: var(--text-muted);
    text-wrap: pretty;
    margin: 10px 0 0;
  }
  .dk.dark .dk-sub {
    color: var(--on-ink-55);
  }
</style>
