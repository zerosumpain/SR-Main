<script lang="ts">
  // The design studio's Posters: the colour the page in the preview opens in,
  // the three families of paint every poster is made from, and the whole site
  // as a wall of small posters, to see every part's colour at once and go to it.
  // Nothing here can make a poster hard to read: a colour gives a paint its hue
  // and no more ($lib/design/paints).
  import { SECTION_GROUND, groundSource, type GroundChoices } from '$lib/design/grounds';
  import { mergeLayers } from '$lib/design/model';
  import { GREY, GROUND_LIST, groundNameIn, hueOf, leadPaint, mixPaint, plainBand, postersOf } from '$lib/design/paint-mix';
  import { PAINT_FAMILIES, PAINT_FAMILY_IDS, PAINT_STRENGTH, RECIPES, type MixedPaint, type PaintFamily } from '$lib/design/paints';
  import { FAMILY_WORDS, settingById } from '$lib/design/settings';
  import type { Ground } from '$lib/design/themes';
  import type { Ground as PosterGround } from '$lib/now/palette';
  import MiniPoster from './MiniPoster.svelte';
  import OwnNote from './OwnNote.svelte';
  import StudioRange from './StudioRange.svelte';
  import Swatches from './Swatches.svelte';
  import type { PanelProps } from './panel';
  import { useStudio, type Target } from './studio.svelte';

  let { layer, inherited, edit, commit, site, dark }: PanelProps & { /** Is the page in the preview dark? */ dark: boolean } = $props();
  const studio = useStudio();
  const theme = $derived<Ground>(dark ? 'night' : 'day');
  const eff = $derived(mergeLayers(inherited, layer));
  const posters = $derived(postersOf(eff, theme));
  const plain = $derived(plainBand(eff, theme));
  const name = (g: PosterGround) => groundNameIn(eff, g);
  const rolesOf = (g: PosterGround) => (g === 'ink' ? plain : posters.grounds[g]);

  // ——— the page in the preview ———

  /** What kind of page it is: one that opens in a colour, a wall of posters, or neither. */
  const kind = $derived.by(() => {
    void studio.painted;
    const d = studio.doc;
    if (d?.querySelector('[data-opener]')) return 'opener';
    return d?.querySelector('.posters, .poster') ? 'wall' : 'plain';
  });
  const source = $derived(groundSource(studio.path, studio.draft.now, studio.routeId));
  const now = $derived<PosterGround>(source.ground ?? 'ink');
  /** Where a colour picked here goes. For every page that would paint the site one colour, so it goes to the part this page is in. */
  const goes = $derived<Target>(studio.target ?? (source.at && source.at !== studio.path ? { route: source.at, exact: source.own } : { route: studio.path, exact: studio.path === '/' }));
  const own = $derived(studio.scopeAt(goes)?.ground);
  /** The design without what is set just there, to know what it would go back to. */
  const without = (at: Target): GroundChoices => ({ ground: studio.draft.now.ground, scopes: studio.draft.now.scopes.filter((s) => !(s.route === at.route && s.exact === at.exact)) });
  const given = $derived<PosterGround>(groundSource(goes.route, without(goes)).ground ?? 'ink');

  // ——— the paints ———

  const PICKS: Record<PaintFamily, { hue: string; name: string }[]> = {
    warm: [
      { hue: '#e8863a', name: 'Orange (the original)' },
      { hue: '#e0a21a', name: 'Mustard' },
      { hue: '#e0503a', name: 'Vermilion' },
      { hue: '#e0457a', name: 'Rose' },
      { hue: '#b065e0', name: 'Violet' },
      { hue: '#4f8ff0', name: 'Cornflower' },
      { hue: '#2fae8a', name: 'Jade' },
    ],
    cool: [
      { hue: '#0e5b66', name: 'Petrol (the original)' },
      { hue: '#0f6b4f', name: 'Bottle green' },
      { hue: '#1d5c8f', name: 'Prussian blue' },
      { hue: '#3a4fa0', name: 'Indigo' },
      { hue: '#4d45a0', name: 'Blue violet' },
    ],
    green: [
      { hue: '#55663a', name: 'Olive (the original)' },
      { hue: '#7a6420', name: 'Ochre' },
      { hue: '#8a5030', name: 'Brick' },
      { hue: '#2f7040', name: 'Fern' },
      { hue: '#256b6b', name: 'Teal' },
      { hue: '#6a4a80', name: 'Plum' },
    ],
  };
  const madeOf = (f: PaintFamily) => (Object.keys(RECIPES) as MixedPaint[]).filter((p) => RECIPES[p].family === f);
  const setting = (f: PaintFamily) => settingById(`paint.${f}`)!;
  /** Each pick as the poster it makes, which is also what is kept. */
  const swatches = (f: PaintFamily) => PICKS[f].map((p) => ({ hex: mixPaint(PAINT_FAMILIES[f].lead, p.hue), name: p.name }));
  let grey = $state<PaintFamily | null>(null);
  function pick(f: PaintFamily, hex: string) {
    grey = hueOf(hex).chroma < GREY ? f : null;
    if (grey) return;
    const kept = mixPaint(PAINT_FAMILIES[f].lead, hex);
    edit((l) => {
      if (kept === inherited.paints[f]) delete l.paints[f];
      else l.paints[f] = kept;
    });
  }
  /** Two families so close that a wall of them reads as one colour. */
  const twins = $derived.by(() => {
    const at = PAINT_FAMILY_IDS.map((f) => ({ f, hue: hueOf(leadPaint(eff, f, theme)).hue }));
    for (const a of at)
      for (const b of at) {
        const d = Math.abs(a.hue - b.hue);
        if (a.f < b.f && Math.min(d, 360 - d) < 24) return [a.f, b.f] as const;
      }
    return null;
  });

  // ——— the whole site ———

  const wall = $derived.by(() => {
    const s = studio.draft.now;
    const at = [...new Set([...Object.keys(SECTION_GROUND).filter((r) => studio.pathFor(r)), ...s.scopes.filter((x) => x.ground).map((x) => x.route)])];
    return at.map((route) => {
      const g = groundSource(route, s).ground ?? 'ink';
      return { route, ground: g, name: studio.shortName(route), changed: g !== (SECTION_GROUND[route] ?? groundSource(route).ground ?? 'ink') };
    });
  });
</script>

<section id="ctl-ground">
  <h3>This page opens in</h3>
  {#if kind === 'opener'}
    <p class="help"><strong>{studio.scopeName(goes)}</strong> changes. {#if !goes.exact}A page under it with a colour of its own keeps it.{/if}</p>
    <div class="tiles sr-grid" data-kind="cols" style="--cols: 3" role="radiogroup" aria-label="The colour {studio.scopeName(goes)} opens in">
      {#each GROUND_LIST as g (g.id)}
        <button type="button" class="tile" role="radio" aria-checked={now === g.id} class:on={now === g.id} onclick={() => studio.openIn(goes, g.id === given ? undefined : g.id)}>
          <MiniPoster roles={rolesOf(g.id)} word={studio.shortName(goes.route)} />
          <span class="name">{name(g.id)}</span>
        </button>
      {/each}
    </div>
    {#if own}<button type="button" class="link" onclick={() => studio.openIn(goes, undefined)}>Back to {name(given).toLowerCase()}</button>{/if}
    {#if now === 'cream' || now === 'ink'}<p class="help">{now === 'cream' ? 'The turned page is dark on light pages and light on dark ones.' : 'Ink is the plain dark band, in the top bar’s colour.'}</p>{/if}
    {#if !site}<OwnNote ids={['ground']} />{/if}
  {:else if kind === 'wall'}
    <p class="help">{studio.pageName} is a wall of posters. Which colour each one stands on goes with its drawing, so it is not set here. The paints below repaint them all.</p>
  {:else}
    <p class="help">{studio.pageName} has no opening band to colour.</p>
  {/if}
</section>

<section>
  <h3>Paints</h3>
  <p class="help">Every poster, opener and tile is made from three families. Pick a hue: how light it is stays fixed, so the words on it stay easy to read.</p>
  {#each PAINT_FAMILY_IDS as f (f)}
    <div class="family" id="ctl-paint-{f}">
      <h4>{FAMILY_WORDS[f].label}</h4>
      <span class="pots" title={FAMILY_WORDS[f].makes}>{#each madeOf(f) as p (p)}<i style="background: {posters.paints[p]}"></i>{/each}</span>
      <p class="help">{FAMILY_WORDS[f].makes}. {#if !eff.paints[f]}Now following {FAMILY_WORDS[f].follows}.{/if}</p>
      <Swatches label={FAMILY_WORDS[f].label} colours={swatches(f)} value={eff.paints[f] ?? ''} onpick={(h) => pick(f, h)} />
      {#if grey === f}<p class="help" role="alert">A grey has no hue to paint with. Pick a colour with some in it.</p>{/if}
      {#if layer.paints[f]}<button type="button" class="link" onclick={() => edit((l) => setting(f).write(l, undefined))}>{site ? `Follow ${FAMILY_WORDS[f].follows}` : 'Same as the rest of the site'}</button>{/if}
      <OwnNote ids={[`paint.${f}`]} />
    </div>
  {/each}
  {#if twins}<p class="warn">{FAMILY_WORDS[twins[0]].label} and {FAMILY_WORDS[twins[1]].label.toLowerCase()} are nearly the same colour now, so parts of the site will look alike.</p>{/if}
  <div id="ctl-paint-strength">
    <StudioRange
      setting="paint.strength"
      label="Strength of the paints"
      value={layer.paints.strength === undefined ? null : Math.round(layer.paints.strength * 100)}
      fallback={Math.round((inherited.paints.strength ?? 1) * 100)}
      min={PAINT_STRENGTH.min * 100}
      max={PAINT_STRENGTH.max * 100}
      step={5}
      format={(v) => (v === 100 ? 'As designed' : `${v}%`)}
      onchange={(v) => edit((l) => (v === null ? delete l.paints.strength : (l.paints.strength = v / 100)), false)}
      oncommit={commit}
    />
  </div>
</section>

<section>
  <h3>The whole site</h3>
  <p class="help">What each part opens in. Pick one to go to it and change it. Health, Drive, Workflows and jkai are apps of their own: they take the paints from here, and keep their own opening colour.</p>
  <div class="tiles sr-grid" data-kind="cols" style="--cols: 3">
    {#each wall as w (w.route)}
      <button type="button" class="tile" aria-current={source.at === w.route ? 'true' : undefined} disabled={!studio.pathFor(w.route)} title="{w.route}, {name(w.ground).toLowerCase()}" onclick={() => studio.goToPart(w.route)}>
        <MiniPoster roles={rolesOf(w.ground)} word={w.name} tall />
        {#if w.changed}<span class="name">Changed</span>{/if}
      </button>
    {/each}
  </div>
</section>

<style>
  section {
    display: grid;
    gap: 10px;
    padding: 16px;
    border-bottom: 1px solid var(--line-hair);
  }
  h3,
  h4 {
    margin: 0;
    font-size: var(--fs-body);
    font-weight: 600;
  }
  h4 {
    font-size: var(--fs-label);
  }
  .help,
  .warn {
    margin: 0;
    font-size: var(--fs-label);
    line-height: 1.45;
    color: var(--text-muted);
  }
  .warn {
    color: var(--warn);
  }
  .tiles {
    gap: 8px;
  }
  /* Doubled class: admin's pressed-button styles must not repaint these. */
  .tile.tile {
    display: grid;
    align-content: start;
    gap: 4px;
    min-width: 0;
    padding: 0;
    font: inherit;
    text-align: left;
    color: inherit;
    background: none;
    border: 0;
    border-radius: 0;
    cursor: pointer;
  }
  .tile.tile:disabled {
    cursor: default;
  }
  .tile.on :global(.mp),
  .tile[aria-current] :global(.mp) {
    outline: 2px solid var(--text-primary);
    outline-offset: 2px;
  }
  .name {
    font-size: var(--fs-label-xs);
  }
  .family {
    display: grid;
    grid-template-columns: minmax(0, 1fr) auto;
    align-items: center;
    gap: 6px 12px;
    padding: 10px 0;
    border-top: 1px solid var(--line-hair);
  }
  .family > :global(:not(h4, .pots)) {
    grid-column: 1 / -1;
  }
  .pots {
    display: flex;
  }
  .pots i {
    width: 22px;
    height: 16px;
  }
  .link {
    justify-self: start;
    padding: 0;
    font: inherit;
    font-size: var(--fs-label);
    color: var(--accent-text);
    background: none;
    border: 0;
    text-decoration: underline;
    text-underline-offset: 3px;
    cursor: pointer;
  }
</style>
