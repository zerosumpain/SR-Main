<script lang="ts">
  // The design studio's Space: room, density and the page opener, then the
  // gaps, column widths and tile sizes of the page grid. Hovering one of those
  // outlines what it changes. They can also go to the pages of one layout
  // only, and the ones that move nothing on this page are folded away.
  import { onMount } from 'svelte';
  import { GRID_TOKENS, SCALES, TOKEN_GROUPS, defaultAt, defaultLabel, formatSlider, setScaleOn, sliderToken, sliderValue, type GridTokenDef, type ScaleDef } from '$lib/design/controls';
  import type { GridToken, ScaleId } from '$lib/design/model';
  import { LAYOUT_LABELS } from '$lib/design/studio-permanent';
  import Follows from './Follows.svelte';
  import KnobPanel from './KnobPanel.svelte';
  import StudioSlider from './StudioSlider.svelte';
  import { useStudio, type StudioPage } from './studio.svelte';

  let { onpages }: { onpages: (title: string, pages: StudioPage[]) => void } = $props();
  const studio = useStudio();
  const layer = $derived(studio.layer);
  const inherited = $derived(studio.inherited);
  const site = $derived(studio.site);
  const draft = $derived(studio.draft.now);
  const layoutMode = $derived(studio.onlyLayout && site && studio.pageLayout !== null);

  /** The tokens the sliders are changing: the chosen part of the site's, or one layout's. */
  const scoped = $derived(layoutMode ? draft.layoutTokens[studio.pageLayout!] : layer.tokens);
  const own = (c: GridTokenDef): string | undefined => (studio.pageLayout ? (studio.layoutByName[studio.pageLayout]?.tokens as Record<string, string>)?.[c.name] : undefined);
  const valueOf = (c: GridTokenDef) => sliderValue(c, scoped?.[c.name]);
  /** Where the slider sits when this part sets nothing. */
  function fallbackOf(c: GridTokenDef): number {
    if (layoutMode) return sliderValue(c, own(c)) ?? sliderValue(c, draft.tokens[c.name]) ?? defaultAt(c);
    return sliderValue(c, inherited.tokens[c.name]) ?? defaultAt(c);
  }
  function restLabel(c: GridTokenDef): string | undefined {
    if (!site && inherited.tokens[c.name]) return 'Same as the rest of the site';
    if (!layoutMode) return defaultLabel(c);
    return own(c) ? undefined : 'Same as every page';
  }
  function set(c: GridTokenDef, v: number | null) {
    const name: GridToken = c.name;
    const t = v === null ? null : sliderToken(c, v);
    if (!layoutMode) return studio.edit((l) => (t ? (l.tokens[name] = t) : delete l.tokens[name]), false);
    const L = studio.pageLayout!;
    const next = { ...(draft.layoutTokens[L] ?? {}) };
    if (t) next[name] = t;
    else delete next[name];
    if (Object.keys(next).length) draft.layoutTokens[L] = next;
    else delete draft.layoutTokens[L];
  }

  const ROOM = SCALES.filter((d) => d.group === 'Space');
  const pc = (k: number | undefined) => (k === undefined ? null : Math.round(k * 100));
  const setScale = (d: ScaleDef, v: number | null) => studio.edit((l) => setScaleOn(l, d.id as ScaleId, v === null ? null : v / 100, inherited), false);

  // ——— only what changes this page ———

  const KEY = 'sr-design-studio-only-page';
  let only = $state(true);
  onMount(() => {
    try {
      only = localStorage.getItem(KEY) !== 'all';
    } catch {
      /* private mode: stay on */
    }
    return () => (studio.highlight = null);
  });
  function setOnly(on: boolean) {
    only = on;
    try {
      localStorage.setItem(KEY, on ? 'page' : 'all');
    } catch {
      /* not kept */
    }
  }
  /** Until the page has been tried, everything shows; one that is set, or under the pointer, always does. */
  const shows = (c: GridTokenDef) => !only || !studio.moves || studio.moves.has(c.name) || scoped?.[c.name] !== undefined || studio.highlight === c;
  const hidden = $derived(GRID_TOKENS.filter((c) => !shows(c)).length);
</script>

{#if !layoutMode}<KnobPanel section="space" {layer} {inherited} edit={studio.edit} commit={studio.draft.commit} {site} />{/if}

<section class="grid-hd">
  <h3>The page grid</h3>
  <Follows family="space" />
  <p class="help">Hover a slider to see what it changes outlined on the page.</p>
  {#if studio.pageLayout && site}
    <div class="seg" role="group" aria-label="Which pages the sliders change">
      <button type="button" aria-pressed={!layoutMode} onclick={() => (studio.onlyLayout = false)}>Every page</button>
      <button type="button" aria-pressed={layoutMode} onclick={() => (studio.onlyLayout = true)}>Only {LAYOUT_LABELS[studio.pageLayout]} pages</button>
    </div>
    {#if layoutMode}<p class="help">These sliders now change only the pages laid out as <strong>{LAYOUT_LABELS[studio.pageLayout]}</strong>, like this one. Anything left alone follows every page.</p>{/if}
  {/if}
  <p class="help" aria-live="polite">
    {#if !studio.moves}Trying each one on {studio.pageName}…
    {:else if !only}Showing all of them. <button type="button" class="link" onclick={() => setOnly(true)}>Show only what changes this page</button>
    {:else if hidden}{hidden} that {hidden === 1 ? 'does' : 'do'} nothing on {studio.pageName} {hidden === 1 ? 'is' : 'are'} folded away. <button type="button" class="link" onclick={() => setOnly(false)}>Show all</button>
    {:else}Every one of these changes {studio.pageName}.{/if}
  </p>
</section>

{#each TOKEN_GROUPS as g (g)}
  {@const here = GRID_TOKENS.filter((x) => x.group === g && shows(x))}
  {@const room = layoutMode ? [] : ROOM.filter((d) => d.group === g)}
  {#if here.length || room.length}
    <h4>{g}</h4>
    {#each room as d (d.id)}
      <div id="ctl-{d.id}">
        <StudioSlider
          setting={d.id}
          label={d.label}
          help={d.help}
          value={pc(layer.scales[d.id as ScaleId])}
          fallback={pc(inherited.scales[d.id as ScaleId]) ?? 100}
          min={Math.round(d.min * 100)}
          max={Math.round(d.max * 100)}
          step={Math.round(d.step * 100)}
          format={(v) => `${v}%`}
          defaultLabel={!site && inherited.scales[d.id as ScaleId] !== undefined ? 'Same as the rest of the site' : 'As designed'}
          reach={site ? d.reach : studio.targetName}
          onchange={(v) => setScale(d, v)}
          oncommit={studio.draft.commit}
          onhighlight={() => (studio.highlight = null)}
          onshow={() => {}}
        />
      </div>
    {/each}
    {#each here as c (c.name)}
      {@const pages = studio.reach(c)}
      <div id="ctl-{c.name}">
        <StudioSlider
          setting={c.name}
          label={c.label}
          help={c.help}
          value={valueOf(c)}
          fallback={fallbackOf(c)}
          min={c.min}
          max={c.max}
          step={c.step}
          format={(v) => formatSlider(c, v)}
          defaultLabel={restLabel(c)}
          resetLabel={layoutMode ? 'Same as every page' : undefined}
          reach={pages.length}
          onchange={(v) => set(c, v)}
          oncommit={studio.draft.commit}
          onhighlight={(on) => (studio.highlight = on ? c : null)}
          onshow={() => onpages(c.label, pages)}
        >
          {#snippet picture(v)}
            <svg viewBox="0 0 200 44" class="pic" preserveAspectRatio="none">
              {#if c.picture === 'balance' || c.picture === 'heading'}
                {@const w = (v / 100) * 196}
                <rect x="2" y="4" width={w - 3} height="36" class="a" /><rect x={w + 3} y="4" width={196 - w - 1} height="36" class="b" />
              {:else if c.picture === 'rail'}
                {@const w = Math.min(120, v / 3.5)}
                <rect x="2" y="4" width={w} height="36" class="a" /><rect x={w + 6} y="4" width={188 - w} height="36" class="b" />
              {:else if c.picture === 'aside'}
                {@const w = Math.min(130, v / 3.5)}
                <rect x="2" y="4" width={188 - w} height="36" class="b" /><rect x={198 - w} y="4" width={w} height="36" class="a" />
              {:else if c.picture === 'cards' || c.picture === 'panels'}
                {@const n = Math.max(1, Math.min(8, Math.floor(1200 / (v + 14))))}
                {#each Array(n) as _, i (i)}<rect x={2 + i * (196 / n)} y="6" width={196 / n - 4} height="32" class="a" />{/each}
              {:else if c.picture === 'cardgap'}
                {@const w = (196 - (3 * v) / 2) / 4}
                {#each Array(4) as _, i (i)}<rect x={2 + i * (w + v / 2)} y="6" width={w} height="32" class="a" />{/each}
              {:else}
                {@const w = 196 - v / 2.5}
                <rect x="2" y="4" width={w * 0.3} height="36" class="a" /><rect x={2 + w * 0.3 + v / 2.5} y="4" width={w * 0.7} height="36" class="b" />
              {/if}
            </svg>
          {/snippet}
        </StudioSlider>
      </div>
    {/each}
  {/if}
{/each}

<style>
  .grid-hd {
    display: grid;
    justify-items: start;
    gap: 8px;
    padding: 16px;
    border-bottom: 1px solid var(--line-hair);
  }
  h3 {
    margin: 0;
    font-size: var(--fs-body);
    font-weight: 600;
  }
  h4 {
    margin: 0;
    padding: 18px 16px 6px;
    font-size: var(--fs-label);
    font-weight: 600;
    color: var(--text-secondary);
  }
  .help {
    margin: 0;
    font-size: var(--fs-label);
    line-height: 1.45;
    color: var(--text-muted);
  }
  .link {
    padding: 0;
    font: inherit;
    color: var(--accent-text);
    background: none;
    border: 0;
    text-decoration: underline;
    text-underline-offset: 3px;
    cursor: pointer;
  }
  .pic {
    display: block;
    width: 100%;
    height: 30px;
  }
  .a {
    fill: var(--accent-tint-35);
    stroke: var(--accent);
  }
  .b {
    fill: var(--card-bg);
    stroke: var(--line-strong);
  }
</style>
