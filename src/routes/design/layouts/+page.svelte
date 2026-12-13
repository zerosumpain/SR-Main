<script lang="ts">
  // The grid system's specimen: every stock layout, drawn from the same area
  // maps the pages use ($lib/layout/layouts.ts), a live demo you can switch,
  // the section styles and the content grids. Owner only, like /design (not
  // in the access catalogue, so closed by default).
  import PageFrame from '$lib/components/sr/PageFrame.svelte';
  import CoverBand from '$lib/components/sr/CoverBand.svelte';
  import SectionHead from '$lib/components/sr/SectionHead.svelte';
  import Layout from '$lib/components/sr/Layout.svelte';
  import {
    LAYOUTS,
    LAYOUT_NAMES,
    SECTION_STYLES,
    REGIONS,
    resolveAreas,
    type LayoutName,
    type Region,
    type SectionStyle,
  } from '$lib/layout/layouts';
  import { PAGE_LAYOUTS } from '$lib/layout/page-layouts';

  const ALL = new Set<Region>(REGIONS);
  /** Token tracks drawn to scale for the thumbnails. */
  const SCALE: Record<string, string> = {
    'var(--layout-rail)': '1fr',
    'var(--layout-aside)': '1.35fr',
    'minmax(0, 1fr)': '4fr',
    'minmax(280px, 1fr)': '1.7fr',
    'minmax(0, 2fr)': '3.4fr',
  };
  function thumb(name: LayoutName) {
    const r = resolveAreas(LAYOUTS[name], ALL);
    const cols = r.areas ? r.columns.split(/ (?![^(]*\))/).map((c) => SCALE[c] ?? '1fr').join(' ') : '1fr';
    const areas = r.areas || r.placed.map((p) => `"${p}"`).join(' ');
    return { cols, areas, placed: r.placed };
  }

  let demo = $state<LayoutName>('reader');
  let style = $state<SectionStyle | 'default'>('default');
  let has = $state<Record<Exclude<Region, 'head' | 'main'>, boolean>>({
    tools: true,
    summary: true,
    nav: true,
    aside: true,
  });

  const REAL: { path: string; label: string }[] = [
    { path: '/privacy', label: 'Privacy (a document)' },
    { path: '/tos', label: 'Terms (a document)' },
    { path: '/home/devices', label: 'Devices (two tables)' },
    { path: '/home/echoes', label: 'Echoes (panels)' },
  ];
</script>

<svelte:head><title>Layouts — design system</title></svelte:head>

{#snippet demoTools()}
  <div class="d-tools">
    <span class="pill">All</span><span class="pill">Open</span><span class="pill">Closed</span>
    <span class="d-search">Search…</span>
  </div>
{/snippet}
{#snippet demoSummary()}
  <div class="sr-grid" data-kind="deck">
    {#each [['Open', '12'], ['Closed this week', '31'], ['Waiting', '4'], ['Median age', '2.5d']] as [k, v] (k)}
      <div><p class="d-k">{k}</p><p class="d-v">{v}</p></div>
    {/each}
  </div>
{/snippet}
{#snippet demoNav()}
  <div class="d-box">
    <p class="d-label">nav</p>
    <ol class="d-list">
      {#each ['Overview', 'Evidence', 'Method', 'What next', 'Appendix'] as item (item)}<li>{item}</li>{/each}
    </ol>
  </div>
{/snippet}
{#snippet demoAside()}
  <div class="d-box">
    <p class="d-label">aside</p>
    <p class="d-note">Notes, metadata, related links, an inspector for the picked item.</p>
  </div>
{/snippet}

<PageFrame type="report" path="/design/layouts">
  <Layout layout="stream">
    {#snippet head()}
      <CoverBand
        kicker="Design system · the grid"
        title={['Fifteen layouts.', 'One set of regions.']}
        strap="A page names its parts once — head, tools, summary, nav, main, aside. A layout decides where they sit. Changing a page's layout is one line in page-layouts.ts; the page itself does not change."
      />
    {/snippet}

    <section class="band">
      <div class="inner">
        <SectionHead kicker="A / Catalogue" title={['The stock layouts']} strap="Each drawn from its real area map, every region present. A layout handed a page with fewer regions closes the gaps; one handed a region it has no place for gives it a full-width row." />
        <div class="sr-grid" data-kind="tiles" style="--layout-tile-min: var(--layout-card-min)">
          {#each LAYOUT_NAMES as name (name)}
            {@const t = thumb(name)}
            {@const def = LAYOUTS[name]}
            <article class="lt">
              <button type="button" class="lt-map" style="grid-template-columns: {t.cols}; grid-template-areas: {t.areas}" onclick={() => (demo = name)} aria-label="Show {name} in the live demo">
                {#each t.placed as r (r)}<span class="lt-cell" data-r={r} style="grid-area: {r}">{r}</span>{/each}
              </button>
              <h3 class="lt-name">{name}</h3>
              <p class="lt-intent">{def.intent}</p>
              <p class="lt-meta">
                Flow: {def.flow} · sections: {def.sections}{#if def.sticky.length} · sticky {def.sticky.join(', ')}{/if}{#if def.stackBelow} · one column under {def.stackBelow}px{/if}
              </p>
              <p class="lt-suits">{def.suits.join(' · ')}</p>
            </article>
          {/each}
        </div>
      </div>
    </section>

    <section class="band tint">
      <div class="inner">
        <SectionHead kicker="B / Live" title={['Switch it']} strap="The real component and sheet, with stand-in content. Take regions away to watch a layout close up around what is left." />
        <div class="controls">
          <div class="seg" role="radiogroup" aria-label="Layout">
            {#each LAYOUT_NAMES as name (name)}
              <button type="button" role="radio" aria-checked={demo === name} onclick={() => (demo = name)}>{name}</button>
            {/each}
          </div>
          <div class="seg" role="radiogroup" aria-label="Section style">
            {#each ['default', ...SECTION_STYLES] as s (s)}
              <button type="button" role="radio" aria-checked={style === s} onclick={() => (style = s as SectionStyle | 'default')}>{s}</button>
            {/each}
          </div>
          <div class="checks">
            {#each Object.keys(has) as r (r)}
              <label><input type="checkbox" bind:checked={has[r as keyof typeof has]} /> {r}</label>
            {/each}
          </div>
        </div>
      </div>
    </section>

    <div class="demo-frame">
      {#key `${demo}-${style}`}
        <Layout
          layout={demo}
          sections={style === 'default' ? undefined : style}
          tools={has.tools ? demoTools : undefined}
          summary={has.summary ? demoSummary : undefined}
          nav={has.nav ? demoNav : undefined}
          aside={has.aside ? demoAside : undefined}
        >
          <section class="band">
            <div class="inner">
              <SectionHead level={3} kicker="A / Main" title={['The first section']} strap="A strap that sits beside the title, under it, or in the left column, by section style." />
              <p class="d-p">Main is the sections. In a stream they run full bleed; in the other layouts they sit in their column. In a dashboard they tile.</p>
            </div>
          </section>
          <section class="band">
            <div class="inner">
              <SectionHead level={3} kicker="B / Main" title={['The second section']} strap="Same markup, different grid." />
              <p class="d-p">Nothing on this page knows which layout it is in.</p>
            </div>
          </section>
          <section class="band">
            <div class="inner">
              <SectionHead level={3} kicker="C / Main" title={['A third']} />
              <p class="d-p">Enough sections for tiles, a front page, lanes and a timeline to show.</p>
            </div>
          </section>
          <section class="band">
            <div class="inner">
              <SectionHead level={3} kicker="D / Main" title={['Pictures']} />
              <div class="sr-grid d-media" data-kind="media">
                {#each Array(12) as _, i (i)}<div class="d-thumb" style="--h: {(i * 37) % 360}"></div>{/each}
              </div>
            </div>
          </section>
          <section class="band">
            <div class="inner">
              <SectionHead level={3} kicker="E / Main" title={['A fifth']} />
              <p class="d-p">The last beat.</p>
            </div>
          </section>
        </Layout>
      {/key}
    </div>

    <section class="band">
      <div class="inner">
        <SectionHead kicker="C / On real pages" title={['Try a page in another layout']} strap="Pages on <Layout> take ?layout= and &sections= as a preview. The registry line is what makes it stick." />
        <table class="tbl">
          <thead><tr><th>Page</th><th>Now</th><th>Preview in</th></tr></thead>
          <tbody>
            {#each REAL as r (r.path)}
              <tr>
                <td><a href={r.path}>{r.label}</a></td>
                <td>{PAGE_LAYOUTS[r.path]?.layout ?? 'stream'}</td>
                <td class="try">
                  {#each LAYOUT_NAMES as name (name)}<a href="{r.path}?layout={name}">{name}</a>{/each}
                </td>
              </tr>
            {/each}
          </tbody>
        </table>
      </div>
    </section>

    <section class="band tint">
      <div class="inner">
        <SectionHead kicker="D / Inside a section" title={['Content grids']} strap="Use these instead of a page's own grid-template-columns: one set of proportions, re-tuned from the tokens at the top of sr-layouts.css." />
        <div class="specimens">
          <div>
            <p class="d-label">tiles — as many as fit (--layout-tile-min)</p>
            <div class="sr-grid" data-kind="tiles">{#each Array(5) as _, i (i)}<div class="d-cell">card</div>{/each}</div>
          </div>
          <div>
            <p class="d-label">cols — a fixed count (--cols: 3)</p>
            <div class="sr-grid" data-kind="cols" style="--cols: 3">{#each Array(3) as _, i (i)}<div class="d-cell">column</div>{/each}</div>
          </div>
          <div>
            <p class="d-label">split — lead 3:2 · side 2:3 · even</p>
            <div class="sr-grid" data-kind="split"><div class="d-cell">lead</div><div class="d-cell">beside</div></div>
            <div class="sr-grid" data-kind="split" data-ratio="side"><div class="d-cell">beside</div><div class="d-cell">lead</div></div>
          </div>
          <div>
            <p class="d-label">pairs — label / value</p>
            <div class="sr-grid" data-kind="pairs">
              {#each [['Owner', 'John'], ['Status', 'Open'], ['Updated', '12 Dec 2026']] as [k, v] (k)}<span class="d-k">{k}</span><span>{v}</span>{/each}
            </div>
          </div>
          <div>
            <p class="d-label">deck — ruled key figures</p>
            <div class="sr-grid" data-kind="deck">
              {#each [['Open', '12'], ['Closed', '31'], ['Waiting', '4']] as [k, v] (k)}<div><p class="d-k">{k}</p><p class="d-v">{v}</p></div>{/each}
            </div>
          </div>
        </div>
      </div>
    </section>
  </Layout>
</PageFrame>

<style>
  .lt {
    display: flex;
    flex-direction: column;
    gap: 8px;
    padding: 14px;
    border: 1px solid var(--line-strong);
  }
  .lt-map {
    display: grid;
    gap: 4px;
    height: 150px;
    padding: 6px;
    border: 1px solid var(--line-hair);
    background: var(--bg-section);
    cursor: pointer;
    font: inherit;
  }
  .lt-map:hover {
    border-color: var(--accent);
  }
  .lt-cell {
    display: grid;
    place-items: center;
    min-height: 0;
    font-family: var(--font-mono);
    font-size: var(--fs-label-xs);
    letter-spacing: 0.06em;
    text-transform: uppercase;
    color: var(--text-muted);
    border: 1px solid var(--line-strong);
  }
  .lt-cell[data-r='main'] {
    background: var(--surface-card);
    color: var(--text-primary);
  }
  .lt-cell[data-r='nav'],
  .lt-cell[data-r='aside'] {
    background: var(--accent-tint-04, var(--surface-card));
  }
  .lt-name {
    margin: 4px 0 0;
    font-family: var(--font-display);
    font-size: var(--fs-title-card, 22px);
    text-transform: uppercase;
  }
  .lt-intent {
    margin: 0;
    font-size: var(--fs-body-sm);
    color: var(--text-secondary);
  }
  .lt-meta,
  .lt-suits {
    margin: 0;
    font-family: var(--font-mono);
    font-size: var(--fs-label-xs);
    color: var(--text-muted);
  }
  .controls {
    display: flex;
    flex-wrap: wrap;
    gap: 14px 24px;
    align-items: center;
  }
  .checks {
    display: flex;
    flex-wrap: wrap;
    gap: 14px;
    font-family: var(--font-mono);
    font-size: var(--fs-label-xs);
    text-transform: uppercase;
  }
  .demo-frame {
    border-block: 2px solid var(--accent);
    min-height: 600px;
    overflow: hidden;
  }
  .d-tools {
    display: flex;
    flex-wrap: wrap;
    gap: 8px;
    align-items: center;
    padding: 0 var(--gutter);
  }
  .demo-frame :global(.sr-layout:not([data-bleed]) .d-tools) {
    padding: 0;
  }
  .d-search {
    margin-left: auto;
    padding: 6px 12px;
    border: 1px solid var(--line-strong);
    color: var(--text-muted);
    font-size: var(--fs-body-sm);
  }
  .d-box {
    padding: 14px;
    border: 1px dashed var(--line-strong);
  }
  .d-label,
  .d-k {
    margin: 0 0 8px;
    font-family: var(--font-mono);
    font-size: var(--fs-label-xs);
    letter-spacing: 0.08em;
    text-transform: uppercase;
    color: var(--text-muted);
  }
  .d-v {
    margin: 0;
    font-family: var(--font-display);
    font-size: 28px;
  }
  .d-list {
    margin: 0;
    padding-left: 18px;
    font-size: var(--fs-body-sm);
    line-height: 1.9;
  }
  .d-note,
  .d-p {
    margin: 0;
    color: var(--text-secondary);
  }
  .d-p {
    margin-top: 14px;
  }
  .d-media {
    margin-top: 14px;
  }
  .d-thumb {
    background: color-mix(in oklch, var(--surface-card) 70%, oklch(0.6 0.08 var(--h)));
  }
  .specimens {
    display: grid;
    gap: 28px;
  }
  .d-cell {
    padding: 22px 12px;
    border: 1px solid var(--line-strong);
    background: var(--surface-card);
    font-family: var(--font-mono);
    font-size: var(--fs-label-xs);
    text-transform: uppercase;
    color: var(--text-muted);
    text-align: center;
  }
  .specimens .sr-grid + .sr-grid {
    margin-top: 10px;
  }
  .try {
    display: flex;
    flex-wrap: wrap;
    gap: 4px 12px;
  }
  .try a {
    font-family: var(--font-mono);
    font-size: var(--fs-label-xs);
    color: var(--accent-ink);
  }
</style>
