<script lang="ts">
  // The design studio's Theme tab: whole looks (colours, type and finish in
  // one press), the colour schemes, the paper texture, and which ground a
  // first-time visitor sees. Everything it sets goes to the layer being
  // edited: every page, a section or one page.
  import StudioRange from '$lib/components/admin/studio/StudioRange.svelte';
  import { mergeLayers, type ThemeLayer } from '$lib/design/studio';
  import { LOOKS, PAIRINGS, SCHEMES, fontById, type Look, type Pairing, type Scheme } from '$lib/design/themes';

  interface Props {
    layer: ThemeLayer;
    inherited: ThemeLayer;
    edit: (fn: (l: ThemeLayer) => void, record?: boolean) => void;
    commit: () => void;
    /** Editing every page (not a section or one page). */
    site: boolean;
    mode: 'day' | 'night' | undefined;
    onmode: (m: 'day' | 'night') => void;
  }
  let { layer, inherited, edit, commit, site, mode, onmode }: Props = $props();

  const eff = $derived(mergeLayers(inherited, layer));
  const schemeNow = $derived(eff.scheme ?? (eff.palette.day || eff.palette.night ? null : 'original'));

  function putScheme(l: ThemeLayer, sc: Scheme) {
    if (site && sc.id === 'original') {
      l.palette = {};
      l.accent = {};
      l.second = {};
      delete l.scheme;
      return;
    }
    l.palette = { day: { ...sc.day }, night: { ...sc.night } };
    l.accent = { ...sc.accent };
    l.second = { ...sc.second };
    l.scheme = sc.id;
  }
  function putPairing(l: ThemeLayer, pr: Pairing) {
    const keep = { tracking: l.type.tracking };
    l.type = site && pr.id === 'original' ? {} : { display: pr.display, body: pr.body, mono: pr.mono, weight: pr.weight };
    if (keep.tracking !== undefined) l.type.tracking = keep.tracking;
  }
  function applyLook(look: Look) {
    const sc = SCHEMES.find((s) => s.id === look.scheme)!;
    const pr = PAIRINGS.find((p) => p.id === look.pairing)!;
    edit((l) => {
      putScheme(l, sc);
      putPairing(l, pr);
      if (site && look.grain === 1) delete l.grain;
      else l.grain = look.grain;
      if (site && look.tints === 1) delete l.tints;
      else l.tints = look.tints;
      if (look.highlight) l.highlight = look.highlight;
      else delete l.highlight;
    });
  }
  const lookOn = (look: Look) => {
    const pr = PAIRINGS.find((p) => p.id === look.pairing)!;
    const type = eff.type.display ?? 'inter';
    return schemeNow === look.scheme && type === pr.display && (eff.type.body ?? 'dm-sans') === pr.body && (eff.grain ?? 1) === look.grain;
  };
  const face = (id: string) => fontById(id)?.stack ?? 'inherit';
</script>

<p class="intro">
  A theme changes everything at once: the page colours, the highlight colours, the type and the paper texture.
  Pick one, then fine-tune it on the Colour and Type tabs.
</p>

<section class="colour">
  <h3>Whole looks</h3>
  <p class="help">Colours, type and finish together.</p>
  <div class="cards sr-grid" data-kind="cols" style="--cols: 2">
    {#each LOOKS as look (look.id)}
      {@const sc = SCHEMES.find((s) => s.id === look.scheme)!}
      {@const pr = PAIRINGS.find((p) => p.id === look.pairing)!}
      <button type="button" class="card" class:on={lookOn(look)} aria-pressed={lookOn(look)} onclick={() => applyLook(look)}>
        <span class="mini" style="--g: {sc.night.ground}; --s: {sc.night.surface}; --i: {sc.night.ink}; --c: {sc.night.chrome}; --a: {sc.accent.night}">
          <span class="bar"></span>
          <span class="hl" style="--font-display: {face(pr.display)}; --font-display-weight: {pr.weight}">Aa</span>
          <span class="tx" style="--font-body: {face(pr.body)}">The quick brown fox</span>
          <span class="dot"></span>
        </span>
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
        onclick={() => edit((l) => putScheme(l, sc))}
      >
        <span class="pair sr-grid" data-kind="cols" style="--cols: 2">
          {#each [sc.day, sc.night] as pal, i (i)}
            <span class="mini small" style="--g: {pal.ground}; --s: {pal.surface}; --i: {pal.ink}; --c: {pal.chrome}; --a: {i ? sc.accent.night : sc.accent.day}">
              <span class="bar"></span>
              <span class="ln"></span>
              <span class="dot"></span>
            </span>
          {/each}
        </span>
        <span class="c-name">{sc.name}</span>
      </button>
    {/each}
  </div>
</section>

<section class="colour">
  <h3>Paper texture</h3>
  <StudioRange
    label="Grain"
    help="The faint paper grain over every page. Turn it down for a clean screen look."
    value={layer.grain === undefined ? null : Math.round(layer.grain * 100)}
    fallback={Math.round((inherited.grain ?? 1) * 100)}
    min={0}
    max={100}
    step={5}
    format={(v) => (v === 0 ? 'None' : `${v}%`)}
    onchange={(v) => edit((l) => (v === null ? delete l.grain : (l.grain = v / 100)), false)}
    oncommit={commit}
  />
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
    height: 72px;
    padding: 16px 8px 6px;
    overflow: hidden;
    background: var(--g);
    color: var(--i);
    border: 1px solid var(--line-hair);
  }
  .mini.small {
    height: 40px;
    padding: 12px 5px 4px;
  }
  .bar {
    position: absolute;
    inset: 0 0 auto 0;
    height: 8px;
    background: var(--c);
  }
  .mini.small .bar {
    height: 6px;
  }
  .hl {
    font-family: var(--font-display);
    font-weight: var(--font-display-weight);
    font-size: 22px;
    line-height: 1;
  }
  .tx {
    font-family: var(--font-body);
    font-size: var(--fs-label-xs);
    white-space: nowrap;
    overflow: hidden;
    text-overflow: ellipsis;
    opacity: 0.8;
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
