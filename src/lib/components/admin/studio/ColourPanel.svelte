<script lang="ts">
  // The design studio's Colour tab: the highlight colour and the second
  // colour for dark and light pages (swatches, a sample and a readability
  // verdict), the highlighter for selected and marked text, how strong the
  // colour washes are, and each page colour fine-tuned by hand. Everything
  // goes to the layer being edited: every page, a section or one page.
  import Swatches from '$lib/components/admin/studio/Swatches.svelte';
  import StudioRange from '$lib/components/admin/studio/StudioRange.svelte';
  import { contrast, mergeLayers, type ThemeLayer } from '$lib/design/studio';
  import { HIGHLIGHTERS, STOCK_ACCENT, STOCK_PALETTE, STOCK_SECOND, type Ground, type PaletteKey } from '$lib/design/themes';

  interface Props {
    layer: ThemeLayer;
    inherited: ThemeLayer;
    edit: (fn: (l: ThemeLayer) => void, record?: boolean) => void;
    commit: () => void;
    /** Editing every page (not a section or one page). */
    site: boolean;
  }
  let { layer, inherited, edit, commit, site }: Props = $props();

  const DAY = [
    { hex: '#c4570a', name: 'Burnt orange (the original)' },
    { hex: '#b3361f', name: 'Brick' },
    { hex: '#b0243f', name: 'Crimson' },
    { hex: '#8a2d6b', name: 'Plum' },
    { hex: '#5b3fa6', name: 'Violet' },
    { hex: '#2f4aa8', name: 'Indigo' },
    { hex: '#0e5b66', name: 'Petrol (the original second colour)' },
    { hex: '#0f7a6b', name: 'Teal' },
    { hex: '#2d7a3a', name: 'Forest' },
    { hex: '#6b6a12', name: 'Olive' },
    { hex: '#a26a00', name: 'Ochre' },
    { hex: '#1a1008', name: 'Ink' },
  ];
  const NIGHT = [
    { hex: '#e07b2a', name: 'Ember orange (the original)' },
    { hex: '#ff8a3d', name: 'Tangerine' },
    { hex: '#ff6b5b', name: 'Coral' },
    { hex: '#ff5fa2', name: 'Hot pink' },
    { hex: '#e055ff', name: 'Magenta' },
    { hex: '#a78bfa', name: 'Lavender' },
    { hex: '#5cb8ff', name: 'Sky' },
    { hex: '#3fa3b0', name: 'Lagoon (the original second colour)' },
    { hex: '#2ee6e6', name: 'Cyan' },
    { hex: '#3ee6a0', name: 'Mint' },
    { hex: '#b6f03c', name: 'Lime' },
    { hex: '#ffd23f', name: 'Sunshine' },
    { hex: '#f2e6c9', name: 'Cream' },
  ];

  const eff = $derived(mergeLayers(inherited, layer));
  const ground = (t: Ground) => eff.palette[t]?.ground ?? STOCK_PALETTE[t].ground;
  const pal = (t: Ground, k: PaletteKey) => eff.palette[t]?.[k] ?? STOCK_PALETTE[t][k];
  const STOCK = { accent: STOCK_ACCENT, second: STOCK_SECOND } as const;
  const colourOf = (which: 'accent' | 'second', t: Ground) => eff[which][t] ?? STOCK[which][t];

  /** Set one of the two colours; picking what would show anyway clears it. */
  function pick(which: 'accent' | 'second', t: Ground, hex: string) {
    edit((l) => {
      if (hex === (inherited[which][t] ?? STOCK[which][t])) delete l[which][t];
      else l[which][t] = hex;
    });
  }
  function readability(hex: string, t: Ground): { word: string; ok: 'good' | 'fair' | 'poor'; ratio: number } {
    const c = contrast(hex, ground(t));
    if (c >= 4.5) return { word: 'Easy to read, even as small text', ok: 'good', ratio: c };
    if (c >= 3) return { word: 'Fine for buttons and headings; small text may be faint', ok: 'fair', ratio: c };
    return { word: 'Hard to read on this background', ok: 'poor', ratio: c };
  }

  const PAL_ROWS: { k: PaletteKey; label: string }[] = [
    { k: 'ground', label: 'Page' },
    { k: 'surface', label: 'Cards and panels' },
    { k: 'ink', label: 'Text and lines' },
    { k: 'chrome', label: 'Top bar' },
    { k: 'chromeInk', label: 'Top bar text' },
  ];
  function setPal(t: Ground, k: PaletteKey, hex: string | null, record = true) {
    edit((l) => {
      const next = { ...(l.palette[t] ?? {}) };
      if (hex === null) delete next[k];
      else next[k] = hex;
      if (Object.keys(next).length) l.palette[t] = next;
      else delete l.palette[t];
      // Hand-tuned: no longer exactly the scheme it started from.
      delete l.scheme;
    }, record);
  }
  const textRatio = (t: Ground) => contrast(pal(t, 'ink'), pal(t, 'ground'));
  const barRatio = (t: Ground) => contrast(pal(t, 'chromeInk'), pal(t, 'chrome'));
</script>

<p class="intro">
  The highlight colour is used for links, buttons, labels and marks; the second colour for information, "fact" chips and second chart lines.
</p>

{#each [['accent', 'Highlight colour'], ['second', 'Second colour']] as const as [which, heading] (which)}
  {#each [['night', 'on dark pages', 'The pop of colour on dark backgrounds: the night theme, jkai and dark bands.'], ['day', 'on light pages', 'The same on the paper-coloured pages.']] as const as [t, title, sub] (t)}
    {@const hex = colourOf(which, t)}
    {@const r = readability(hex, t)}
    <section class="colour">
      <h3>{heading} {title}</h3>
      {#if which === 'accent'}<p class="help">{sub}</p>{/if}
      <Swatches label="{heading} {title}" colours={t === 'night' ? NIGHT : DAY} value={hex} onpick={(h) => pick(which, t, h)} />
      {#if which === 'accent'}
        <div class="sample" style="--pick: {hex}; background: {ground(t)}; color: {pal(t, 'ink')}">
          <span class="s-kicker">Kicker label</span>
          <span class="s-title">A headline</span>
          <span class="s-text">Body text with <u>a link in it</u>.</span>
          <span class="s-row"><span class="s-btn" style="color: {ground(t)}">Button</span><span class="s-tag">Tag</span></span>
        </div>
      {/if}
      <p class="read {r.ok}">
        <svg viewBox="0 0 16 16" aria-hidden="true">{#if r.ok === 'poor'}<path d="M8 2 15 14H1Z M8 6v4 M8 12v.5" />{:else}<path d="m3 8 3 3 7-7" />{/if}</svg>
        {r.word} ({r.ratio}:1)
      </p>
      {#if layer[which][t]}<button type="button" class="link" onclick={() => edit((l) => delete l[which][t])}>{site ? 'Back to the original' : 'Same as the rest of the site'}</button>{/if}
    </section>
  {/each}
{/each}

<section class="colour">
  <h3>Highlighter</h3>
  <p class="help">The colour behind text you select, and behind marked words. Unset, it is a wash of the highlight colour.</p>
  <Swatches label="Highlighter" colours={HIGHLIGHTERS} value={eff.highlight ?? ''} onpick={(h) => edit((l) => (l.highlight = h))} />
  <p class="hl-sample">Some text with <mark style={eff.highlight ? `background: color-mix(in srgb, ${eff.highlight} 45%, transparent)` : 'background: var(--accent-tint-25)'}>a marked phrase</mark> in it.</p>
  {#if layer.highlight}<button type="button" class="link" onclick={() => edit((l) => delete l.highlight)}>{site ? 'Use the highlight colour' : 'Same as the rest of the site'}</button>{/if}
</section>

<section class="colour">
  <h3>Colour washes</h3>
  <StudioRange
    label="Wash strength"
    help="How strongly picked rows, hovered cards, tags and chart areas are tinted with the highlight colours."
    value={layer.tints === undefined ? null : Math.round(layer.tints * 100)}
    fallback={Math.round((inherited.tints ?? 1) * 100)}
    min={40}
    max={200}
    step={10}
    format={(v) => (v === 100 ? 'As designed' : `${v}%`)}
    onchange={(v) => edit((l) => (v === null ? delete l.tints : (l.tints = v / 100)), false)}
    oncommit={commit}
  />
</section>

<section class="colour">
  <h3>Page colours, by hand</h3>
  <p class="help">Each colour the page is painted from. Lines, muted text and shades are mixed from these, so a few changes go a long way. The Theme tab has ready-made sets.</p>
  {#each [['night', 'Dark'], ['day', 'Light']] as const as [t, label] (t)}
    <p class="m">{label} · text {textRatio(t)}:1 · top bar {barRatio(t)}:1</p>
    <div class="pal sr-grid" data-kind="cols" style="--cols: 2">
      {#each PAL_ROWS as row (row.k)}
        <label class="pal-row">
          <input
            type="color"
            value={pal(t, row.k)}
            oninput={(e) => setPal(t, row.k, e.currentTarget.value.toLowerCase(), false)}
            onchange={commit}
          />
          <span>{row.label}</span>
          {#if layer.palette[t]?.[row.k]}
            <button type="button" class="link" onclick={() => setPal(t, row.k, null)}>reset</button>
          {/if}
        </label>
      {/each}
    </div>
    {#if textRatio(t) < 4.5}<p class="read poor">Text is hard to read on this page colour ({textRatio(t)}:1; aim for 4.5 or more).</p>{/if}
  {/each}
</section>

<style>
  .intro {
    margin: 0;
    padding: 14px 16px;
    font-size: var(--fs-label);
    line-height: 1.5;
    color: var(--text-muted);
    border-bottom: 1px solid var(--line-hair);
  }
  .colour {
    padding: 16px;
    border-bottom: 1px solid var(--line-hair);
  }
  h3 {
    margin: 0 0 4px;
    font-size: var(--fs-body);
  }
  .help {
    margin: 0 0 12px;
    font-size: var(--fs-label);
    color: var(--text-muted);
    line-height: 1.45;
  }
  .m {
    font-family: var(--font-mono);
    font-size: var(--fs-label-xs);
    color: var(--text-muted);
    margin: 10px 0 6px;
  }
  .link {
    font: inherit;
    font-size: var(--fs-label);
    background: none;
    border: 0;
    padding: 0;
    color: var(--accent);
    cursor: pointer;
    text-decoration: underline;
    text-underline-offset: 3px;
  }
  .read svg {
    width: 16px;
    height: 16px;
    flex: none;
  }
  svg path {
    fill: none;
    stroke: currentColor;
    stroke-width: 1.6;
  }
  .sample {
    display: grid;
    gap: 6px;
    margin-top: 14px;
    padding: 16px;
    border: 1px solid var(--line-strong);
  }
  .s-kicker {
    font-family: var(--font-mono);
    font-size: var(--fs-label-xs);
    letter-spacing: 0.1em;
    text-transform: uppercase;
    color: var(--pick);
  }
  .s-title {
    font-family: var(--font-display);
    font-size: var(--fs-h3, 22px);
    text-transform: uppercase;
  }
  .s-text u {
    color: var(--pick);
    text-underline-offset: 3px;
  }
  .s-row {
    display: flex;
    gap: 10px;
    align-items: center;
  }
  .s-btn {
    padding: 6px 12px;
    background: var(--pick);
    color: var(--bg);
    font-size: var(--fs-label);
    font-weight: 600;
  }
  .s-tag {
    padding: 2px 10px;
    border: 1px solid var(--pick);
    border-radius: 100px;
    color: var(--pick);
    font-size: var(--fs-label-xs);
  }
  .read {
    display: flex;
    align-items: center;
    gap: 8px;
    margin: 10px 0 6px;
    font-size: var(--fs-label);
  }
  .read.good {
    color: var(--success);
  }
  .read.fair {
    color: var(--warn);
  }
  .read.poor {
    color: var(--error);
  }
  .pal {
    gap: 6px 12px;
  }
  .pal-row {
    display: flex;
    align-items: center;
    gap: 8px;
    font-size: var(--fs-label);
  }
  .pal-row input {
    width: 34px;
    height: 28px;
    padding: 0;
    border: 1px solid var(--line-strong);
    border-radius: 2px;
    background: none;
    cursor: pointer;
  }
  .hl-sample {
    margin: 12px 0 6px;
    font-size: var(--fs-body);
  }
  .hl-sample mark {
    color: inherit;
    padding: 0 2px;
  }
</style>
