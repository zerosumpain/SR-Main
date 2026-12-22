<script lang="ts">
  // The studio's one row: which page, where changes go, how it is shown, and
  // undo, search and publish. Where there is no room for all of it, the width,
  // the zoom and Compare move into More; undo and Publish never leave.
  import Icon from './Icon.svelte';
  import PagePicker from './PagePicker.svelte';
  import Pop from './Pop.svelte';
  import PublishMenu from './PublishMenu.svelte';
  import ScopeMenu from './ScopeMenu.svelte';
  import { DEVICES, WIDTH, useStudio } from './studio.svelte';

  let { dark }: { dark: boolean } = $props();
  const studio = useStudio();

  const ZOOMS = [0.5, 0.75, 1];
  const grounds = [
    { id: 'night', label: 'Dark' },
    { id: 'day', label: 'Light' },
  ] as const;
  const groundOn = (g: 'night' | 'day') => studio.view !== 'both' && (studio.ground === g || (studio.ground === 'page' && dark === (g === 'night')));
  function setGround(g: 'night' | 'day') {
    if (studio.view === 'both') studio.view = 'one';
    studio.ground = g;
  }
  function setDevice(w: number) {
    if (studio.view === 'widths') studio.view = 'one';
    studio.width = w;
  }
  function typeWidth(v: string) {
    const n = Math.round(Number(v));
    if (Number.isFinite(n) && n > 0) setDevice(Math.max(WIDTH.min, Math.min(WIDTH.max, n)));
  }
  const compares = [
    { view: 'designs', label: 'Two designs', sub: 'Your draft beside the site, the original or a saved version.' },
    { view: 'widths', label: 'Three screens', sub: 'Computer, tablet and phone together.' },
    { view: 'both', label: 'Dark and light', sub: 'The same page on both grounds.' },
  ] as const;
  const KEYS = [
    ['Undo', 'Ctrl Z'],
    ['Redo', 'Shift Ctrl Z'],
    ['Find anything', '/'],
    ['See the site as it is now', 'hold B'],
    ['Follow a link while picking', 'Ctrl click'],
    ['What holds it, what is inside', 'Up, Down'],
    ['Let go of a part', 'Esc'],
    ['Pick the page’s title', 'P'],
    ['Go to the open section', 'S'],
  ];
</script>

{#snippet widths()}
  <div class="group" role="group" aria-label="Width of the page">
    {#each DEVICES as d (d.id)}
      {@const on = studio.view !== 'widths' && studio.width === d.w}
      <button type="button" class="ic" aria-pressed={on} aria-label={d.label} title="{d.label}, {d.w} wide" onclick={() => setDevice(d.w)}><Icon name={d.id} /></button>
    {/each}
    <input class="w" type="number" min={WIDTH.min} max={WIDTH.max} value={studio.width} aria-label="Width in pixels" onchange={(e) => { typeWidth(e.currentTarget.value); e.currentTarget.value = String(studio.width); }} />
  </div>
{/snippet}
{#snippet zoom()}
  <select class="zoom" aria-label="Zoom" value={String(studio.zoom)} onchange={(e) => (studio.zoom = e.currentTarget.value === 'fit' ? 'fit' : Number(e.currentTarget.value))}>
    <option value="fit">Fit {Math.round(studio.shownAt * 100)}%</option>
    {#each ZOOMS as z (z)}<option value={String(z)}>{z * 100}%</option>{/each}
  </select>
{/snippet}
{#snippet compare(close: () => void)}
  {#each compares as c (c.view)}
    <button type="button" class="opt" aria-pressed={studio.view === c.view} onclick={() => { studio.view = studio.view === c.view ? 'one' : c.view; close(); }}>
      <strong>{c.label}</strong><span>{c.sub}</span>
    </button>
  {/each}
  {#if studio.view !== 'one'}<button type="button" class="opt" onclick={() => { studio.view = 'one'; close(); }}><strong>Back to one page</strong></button>{/if}
{/snippet}

<div class="bar" role="toolbar" aria-label="Studio">
  <PagePicker
    entries={studio.data.picker}
    route={studio.current?.route ?? null}
    path={studio.path}
    name={studio.pageName}
    notListed={studio.data.notListed}
    onpick={(e) => (studio.path = e.path)}
  />
  <ScopeMenu />

  <div class="roomy">{@render widths()}</div>
  <div class="roomy">{@render zoom()}</div>

  <div class="seg" role="group" aria-label="Dark or light">
    {#each grounds as g (g.id)}<button type="button" aria-pressed={groundOn(g.id)} onclick={() => setGround(g.id)}>{g.label}</button>{/each}
    <button type="button" class="both" aria-pressed={studio.view === 'both'} onclick={() => (studio.view = studio.view === 'both' ? 'one' : 'both')}>Both</button>
  </div>

  <div class="roomy">
    <Pop label="Compare" width={300}>
      {#snippet button()}Compare{/snippet}
      {#snippet children(close)}<div class="menu">{@render compare(close)}</div>{/snippet}
    </Pop>
  </div>

  <span class="gap"></span>

  <button type="button" class="ic wide" aria-pressed={studio.picking} aria-label="Click to pick a part" title={studio.picking ? 'Clicking picks a part of the page. Press to use the page instead.' : 'Clicking uses the page. Press to pick parts of it.'} onclick={() => { studio.picking = !studio.picking; if (!studio.picking) studio.picked = null; }}><Icon name="pick" /></button>
  <button type="button" class="ic" disabled={!studio.draft.canUndo} aria-label="Undo" title="Undo (Ctrl Z)" onclick={studio.draft.undo}><Icon name="undo" /></button>
  <button type="button" class="ic" disabled={!studio.draft.canRedo} aria-label="Redo" title="Redo (Shift Ctrl Z)" onclick={studio.draft.redo}><Icon name="redo" /></button>
  <button type="button" class="ic wide" aria-label="Find anything" title="Find anything (/)" onclick={() => (studio.finding = true)}><Icon name="search" /></button>
  <div class="wide">
    <Pop label="More" align="right" width={340}>
      {#snippet button()}<Icon name="more" />{/snippet}
      {#snippet children(close)}
        <div class="menu tight">
          <div class="sizes">{@render widths()}{@render zoom()}</div>
          {@render compare(close)}
        </div>
        <div class="menu">
          <a class="opt" href="/admin/estate/design-system"><strong>Progress</strong><span>How far the site is on the design system.</span></a>
          <a class="opt" href="/design"><strong>Every part</strong><span>Each button, card and chart, on one page.</span></a>
          <a class="opt" href="/design/layouts"><strong>Every layout</strong><span>The ways a page can be arranged.</span></a>
        </div>
        <dl>
          {#each KEYS as [what, key] (what)}<dt>{what}</dt><dd>{key}</dd>{/each}
        </dl>
      {/snippet}
    </Pop>
  </div>
  <PublishMenu />
</div>

<style>
  .bar {
    display: flex;
    align-items: center;
    gap: 8px;
    padding: 7px 12px;
    background: var(--surface-card);
    border-bottom: 1px solid var(--line-strong);
  }
  .bar :global(:is(.btn, .cta).st-btn),
  .bar .seg button {
    height: 32px;
    padding: 0 11px;
  }
  .bar .seg {
    flex: none;
    flex-wrap: nowrap;
    height: 32px;
    box-sizing: border-box;
  }
  .bar .seg button {
    height: 100%;
  }
  .gap {
    flex: 1 1 0;
  }
  .group {
    display: flex;
    flex: none;
    align-items: center;
  }
  .ic {
    display: grid;
    flex: none;
    place-items: center;
    width: 32px;
    height: 32px;
    padding: 0;
    color: var(--text-secondary);
    background: none;
    border: 0;
    border-radius: var(--radius-control);
    cursor: pointer;
  }
  .ic:hover:not(:disabled, [aria-pressed='true']) {
    color: var(--accent-text);
  }
  .ic[aria-pressed='true'] {
    color: var(--bg);
    background: var(--text-primary);
  }
  .ic:disabled {
    opacity: 0.35;
    cursor: default;
  }
  .w,
  .zoom {
    flex: none;
    height: 32px;
    box-sizing: border-box;
    font-family: var(--font-mono);
    font-size: var(--fs-label);
    color: inherit;
    background: transparent;
    border: 1px solid var(--line-strong);
    border-radius: var(--radius-control);
  }
  .w {
    width: 52px;
    margin-left: 4px;
    padding: 0 6px;
    text-align: center;
    appearance: textfield;
  }
  .w::-webkit-inner-spin-button {
    display: none;
  }
  .zoom {
    padding: 0 4px;
  }
  .zoom option {
    background: var(--bg);
  }
  .menu {
    display: grid;
    padding: 6px;
  }
  .opt {
    display: grid;
    gap: 1px;
    padding: 8px 10px;
    font: inherit;
    font-size: var(--fs-body-sm);
    text-align: left;
    text-decoration: none;
    color: inherit;
    background: none;
    border: 0;
    cursor: pointer;
  }
  .opt span {
    font-size: var(--fs-label);
    color: var(--text-muted);
  }
  .opt:hover {
    background: var(--accent-tint-08);
  }
  .opt[aria-pressed='true'],
  .opt[aria-pressed='true'] span {
    color: var(--bg);
    background: var(--text-primary);
  }
  dl {
    display: flex;
    flex-wrap: wrap;
    margin: 0;
    padding: 10px 16px 14px;
    font-size: var(--fs-label);
    line-height: 1.8;
    border-top: 1px solid var(--line-hair);
  }
  dt {
    width: 65%;
    color: var(--text-secondary);
  }
  dd {
    width: 35%;
    margin: 0;
    text-align: right;
    white-space: nowrap;
    font-family: var(--font-mono);
  }
  .bar :global(.pp) {
    min-width: 170px;
  }
  .tight {
    display: none;
    border-bottom: 1px solid var(--line-hair);
  }
  .sizes {
    display: flex;
    align-items: center;
    gap: 10px;
    padding: 6px 10px;
  }
  /* Measured with a long scope name and a two figure count, not the empty bar. */
  @media (max-width: 1339px) {
    .roomy {
      display: none;
    }
    .tight {
      display: grid;
    }
  }
  /* "Dark and light" in More does the same as Both. */
  @media (max-width: 1099px) {
    .bar {
      gap: 5px;
    }
    .bar .seg .both {
      display: none;
    }
    .bar :global(.pp) {
      min-width: 150px;
    }
  }
  @media (max-width: 899px) {
    .wide {
      display: none;
    }
    .gap {
      display: none;
    }
    /* The page and where changes go on a row of their own, or there is no room to read them. */
    .bar {
      position: relative;
      flex-wrap: wrap;
    }
    .bar :global(.pp) {
      flex: 1 1 calc(100% - 170px);
      min-width: 0;
      max-width: none;
    }
    .bar > :global(.pop:last-child) {
      margin-left: auto;
    }
  }
  @media (max-width: 899px), (pointer: coarse) {
    .ic {
      width: 44px;
      height: 44px;
    }
    .bar :global(:is(.btn, .cta).st-btn),
    .bar :global(.pp-button),
    .bar .seg button {
      height: 44px;
    }
    .bar :global(:is(.btn, .cta).st-btn) {
      align-items: center;
    }
    .bar .seg {
      height: auto;
    }
  }
</style>
