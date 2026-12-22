<script lang="ts">
  // The design system's specimen: every primitive the system ships, rendered
  // live from the same components and sheet the pages use, so a decision is
  // checked here by eye before any page moves. Toggle the theme in the bar —
  // everything below must hold in both grounds.
  //
  // Owner only: it is not in the access catalogue, and uncatalogued routes are
  // closed by default ($lib/access/catalogue).
  import PageFrame from '$lib/components/sr/PageFrame.svelte';
  import CoverBand from '$lib/components/sr/CoverBand.svelte';
  import TitleBand from '$lib/components/sr/TitleBand.svelte';
  import SectionHead from '$lib/components/sr/SectionHead.svelte';
  import StatDeck from '$lib/components/sr/StatDeck.svelte';

  const COLOURS: [string, string][] = [
    ['--bg', 'Page ground'],
    ['--bg-section', 'Tinted band'],
    ['--surface-card', 'Card'],
    ['--surface-elevated', 'Raised'],
    ['--chrome-bg', 'Ink band'],
    ['--text-primary', 'Ink / text'],
    ['--text-secondary', 'Secondary'],
    ['--text-muted', 'Muted'],
    ['--accent', 'Accent: now, live, lit'],
    ['--accent-on-dark', 'Accent on ink'],
    ['--accent-ink', 'Petrol: links, 2nd series'],
    ['--good', 'Going the right way'],
    ['--warn', 'Warn'],
    ['--error', 'Error'],
    ['--trend-down', 'Trend down'],
  ];

  const TYPE: { role: string; cls: string; sample: string; spec: string }[] = [
    { role: 'Hero title', cls: 't-hero', sample: 'State of play', spec: 'display 800 · --fs-title-hero · upper' },
    { role: 'Section title', cls: 't-section', sample: 'Eight analytics', spec: 'display 800 · --fs-title-section · upper' },
    { role: 'Figure', cls: 't-figure', sample: '93.4', spec: 'display 800 · --fs-figure · tabular' },
    { role: 'Kicker', cls: 't-kicker', sample: 'C / Forecast · 90 days', spec: 'mono 500 · --fs-label-xs · --tracking-kicker' },
    { role: 'Label', cls: 't-label', sample: 'Resting HR', spec: 'mono · --fs-label-xs · --tracking-label' },
    { role: 'Strap', cls: 't-strap', sample: 'Every panel below states the window it needs.', spec: 'body · --fs-body-sm · fills its column' },
    { role: 'Body', cls: 't-body', sample: 'Reading copy sits in Atkinson Hyperlegible at 17px with a 1.55 line height.', spec: 'body · --fs-body' },
    { role: 'Identifier', cls: 't-brand', sample: 'strangeramblings.com/design', spec: 'brand mono 500 · lower' },
  ];

  const DECISIONS: [string, string][] = [
    ['D1', 'Every page is a Report (cover → lettered sections) or a Workbench (title band → cards).'],
    ['D2', 'Lettered kickers on Reports only.'],
    ['D3', 'Corners, card style and line width come from the design studio. As designed: square, flat and thin. Pills are the one fixed 100px.'],
    ['D4', 'Selected = ink fill. Accent means now / live / primary signal.'],
    ['D5', 'One main button per view; everything else a ghost. As designed it is filled ink; only the studio changes that.'],
    ['D6', 'Reports have no cards (bands and hairlines); Workbenches use the one card.'],
    ['D7', 'Night by default, one toggle; a page takes it once it has moved onto the system.'],
    ['D8', 'Dialects may restyle content, never chrome.'],
    ['D9', 'Six faces, one job each; pages name roles, never faces.'],
    ['D10', 'The landing page is a wall of posters in a flat palette of its own: one figure each, and the drawing is the count.'],
  ];

  let seg = $state<'day' | 'week' | 'month'>('week');
  let chip = $state(true);
  let jump = $state('cards');
</script>

<svelte:head><title>Design system · Strange Ramblings</title></svelte:head>

<PageFrame
  type="report"
  path="/design"
  themed
  footer={['strangeramblings.com/design', 'Tokens: SR-Infra design/tokens.json · Vocabulary: src/lib/styles/sr-system.css', 'Owner only']}
>
  {#snippet head()}
    <CoverBand
      kicker="Design system · specimen"
      title={['One grammar,', 'every page']}
      strap="The /health pages, turned into parts. Everything on this page is rendered by the same components and sheet the site uses. Flip the theme in the bar: it all has to hold on both grounds."
      live="Rendering live"
      deck={[
        { label: 'Page types', value: '2', sub: 'Report · Workbench' },
        { label: 'Faces', value: '6', sub: 'one job each' },
        { label: 'Corners', value: '3', sub: 'cards, buttons, boxes', tone: 'good' },
        { label: 'Shadows', value: '2', sub: 'a card’s, and the live glow', tone: 'lit' },
      ]}
    />
  {/snippet}

  <section class="band" id="decisions">
    <div class="inner">
      <SectionHead kicker="A / The decisions" title={['What was', 'agreed']} strap="The decision log from the extraction, 12 December 2026. Each rule below is one of these, applied." />
      <div class="tbl-wrap">
        <table class="tbl">
          <thead><tr><th>No.</th><th>Rule</th></tr></thead>
          <tbody>
            {#each DECISIONS as [n, rule] (n)}
              <tr><td class="nowrap">{n}</td><td class="cell-lead">{rule}</td></tr>
            {/each}
          </tbody>
        </table>
      </div>
    </div>
  </section>

  <section class="band tint" id="colour">
    <div class="inner">
      <SectionHead kicker="B / Colour" title={['Paper, ink,', 'one loud colour']} strap="No greys and no blue. Every neutral is an alpha of ink or cream. A paper token never sits on an ink band; it uses its on-dark partner." />
      <div class="swatches sr-grid" data-kind="tiles">
        {#each COLOURS as [token, role] (token)}
          <div class="swatch">
            <span class="chip-colour" style="background: var({token})"></span>
            <code>{token}</code>
            <span>{role}</span>
          </div>
        {/each}
      </div>
    </div>
  </section>

  <section class="band" id="type">
    <div class="inner">
      <SectionHead kicker="C / Type" title={['Three voices', 'and a mark']} strap="Headlines in Inter ExtraBold, labels in mono, reading copy in Atkinson Hyperlegible, which was drawn so that no two letters can be mixed up. Nothing under 12px." />
      <div class="type-rows">
        {#each TYPE as t (t.role)}
          <div class="type-row">
            <span class="type-role">{t.role}</span>
            <span class={t.cls}>{t.sample}</span>
            <span class="type-spec">{t.spec}</span>
          </div>
        {/each}
      </div>
    </div>
  </section>

  <section class="band ink" id="ink">
    <div class="inner">
      <SectionHead dark kicker="D / The ink band" title={['Chrome and', 'thin bands']} strap="Ink is always full-bleed: the page hangs from it. A tall slab of solid ink reads as intensity, not as editorial." />
      <StatDeck
        dark
        tiles={[
          { label: 'Recovery', value: '93', unit: '%', sub: '↑36 vs 7d', tone: 'good' },
          { label: 'Resting HR', value: '53', unit: 'bpm', sub: '−1 on 54' },
          { label: 'Sleep', value: '6.2', unit: 'h', sub: '30d mean 6.4', tone: 'down' },
          { label: 'Readiness', value: '91', sub: 'Peak · the lit tile', tone: 'lit' },
        ]}
      />
      <div class="actions spaced">
        <button class="cta" type="button">Commit</button>
        <button class="btn" type="button">Ghost on ink</button>
      </div>
    </div>
  </section>

  <section class="band" id="deck">
    <div class="inner">
      <SectionHead kicker="E / Stat deck on paper" title={['The state', 'of play']} strap="Auto-fit tiles, each with its own border. Never a 1px-gap hairline grid: unfilled tracks paint as stray rules." />
      <StatDeck
        tiles={[
          { label: 'Watching', value: '7', sub: 'live items' },
          { label: 'Matches', value: '3', sub: 'meet every ask', tone: 'good' },
          { label: 'Spend', value: '£1,240', sub: '+12% on last month', tone: 'down' },
          { label: 'Next check', value: '14:05', sub: 'the lit tile', tone: 'lit' },
          { label: 'Linked tile', value: '→', sub: 'whole tile is the link', href: '#deck' },
        ]}
      />
    </div>
  </section>

  <section class="band tint" id="controls">
    <div class="inner">
      <SectionHead kicker="F / Controls" title={['Ghosts, and', 'one ink button']} strap="One filled ink button per view, for the committing action. Selected states fill with ink. Accent is a hover, never a fill." />
      <div class="stack">
        <div class="actions">
          <button class="cta" type="button">Add to the list</button>
          <button class="btn" type="button">Check now</button>
          <button class="btn sm" type="button">Small</button>
          <button class="btn danger" type="button">Delete</button>
          <button class="btn" type="button" disabled>Disabled</button>
        </div>
        <div class="actions">
          <button class="chip" type="button" aria-pressed={chip} onclick={() => (chip = !chip)}>Chip: {chip ? 'on' : 'off'}</button>
          <button class="chip" type="button" aria-pressed="false">Chip</button>
          <div class="seg" role="group" aria-label="Window">
            {#each ['day', 'week', 'month'] as const as w (w)}
              <button type="button" aria-pressed={seg === w} onclick={() => (seg = w)}>{w}</button>
            {/each}
          </div>
        </div>
        <div class="actions">
          <label class="field-label" for="spec-input">A field</label>
        </div>
        <div class="actions">
          <input id="spec-input" class="text-input" placeholder="16px, so iOS never zooms" />
          <select class="text-input select" aria-label="A select"><option>a select</option></select>
        </div>
        <p class="note">A note: mono, 12px, muted. <span class="link">A link</span> is accent.</p>
        <p class="note warn">A warning note.</p>
        <p class="note good">A good note.</p>
        <div class="actions">
          <span class="pill">Pill</span>
          <span class="pill t-action">Action</span>
          <span class="pill t-good">Good</span>
          <span class="pill t-watch">Watch</span>
          <span class="pill t-urgent">Urgent</span>
          <span class="pill t-steady">Steady</span>
          <span class="pill t-quiet">Quiet</span>
          <span class="tag">Tag</span>
          <span class="tag t-action">Tag action</span>
          <span class="mark">A category mark</span>
        </div>
      </div>
    </div>
  </section>

  <section class="band" id="table">
    <div class="inner">
      <SectionHead kicker="G / The ledger" title={['Tables are', 'ledgers']} strap="Words in the reading face, heads and figures in mono, no zebra stripes. A 2px rule under the head, hairlines between rows, numbers right-aligned and tabular." />
      <div class="tbl-wrap">
        <table class="tbl">
          <thead><tr><th>Verdict</th><th class="right">Price</th><th>Listing</th><th>Why</th></tr></thead>
          <tbody>
            <tr><td><span class="pill t-good">Match</span></td><td class="right num">£549.00</td><td class="cell-wrap"><span class="cell-lead">55in OLED, 2025 panel</span><br /><small class="dim">example.test · seen Fri 12 Dec</small></td><td>meets every ask</td></tr>
            <tr><td><span class="pill t-watch">Check</span></td><td class="right num">£589.99</td><td class="cell-wrap"><span class="cell-lead">55in QLED</span><br /><small class="dim">example.test</small></td><td>size unstated</td></tr>
            <tr class="dim"><td><span class="pill t-quiet">No</span></td><td class="right num">£799.00</td><td class="cell-wrap">65in, over budget</td><td>✕ over £600</td></tr>
          </tbody>
        </table>
      </div>
    </div>
  </section>

  <section class="band tint" id="workbench">
    <div class="inner">
      <SectionHead kicker="H / The workbench" title={['A tool opens', 'differently']} strap="A Workbench starts under a slim ink title band, carries a jump row, and lays its panels out as cards. Shown here inset; on a real page it spans the width." />
    </div>
  </section>
  <TitleBand
    kicker="House · Wish list"
    title={['Things to buy,', 'watched for you']}
    strap="The workbench title band: kicker, title, one line of standfirst, and the tool's state on the right."
    summary={[
      { label: 'Watching', value: '7' },
      { label: 'Matches', value: '3', sub: 'meet every ask' },
      { label: 'Settled', value: '2', sub: 'bought or dropped' },
    ]}
  />
  <nav class="jump" aria-label="Views">
    <div class="inner">
      {#each [['cards', 'Cards'], ['grid', 'Grid'], ['empty', 'Empty state']] as [id, label] (id)}
        <button type="button" class:on={jump === id} aria-pressed={jump === id} onclick={() => (jump = id)}>{label}</button>
      {/each}
    </div>
  </nav>
  <section class="band flush-top workbench-body" id="cards">
    <div class="inner">
      {#if jump === 'cards'}
        <div class="grid">
          {#each [['t-urgent', 'Urgent'], ['t-action', 'Action'], ['t-watch', 'Watch'], ['t-good', 'Good'], ['t-steady', 'Steady'], ['t-quiet', 'Quiet']] as [tone, label] (tone)}
            <article class="card {tone}">
              <p class="card-kicker">{label} · the tone is priority</p>
              <h3 class="card-title as-text">A card is a unit of reading</h3>
              <p class="card-body sm">One fill a step off the page, a hairline, and a tone edge. Its corners, line and shadow are the studio’s.</p>
              <div class="card-actions"><button class="btn sm" type="button">Act</button></div>
            </article>
          {/each}
        </div>
      {:else if jump === 'grid'}
        <div class="grid12">
          <article class="card plain span-8"><p class="card-kicker">span 8</p><p class="card-figure">8 / 12</p></article>
          <article class="card plain span-4"><p class="card-kicker">span 4</p><p class="card-figure sm">4 / 12</p></article>
          <article class="card plain span-6"><p class="card-kicker">span 6</p></article>
          <article class="card plain span-6"><p class="card-kicker">span 6</p></article>
        </div>
      {:else}
        <div class="empty">
          <p class="kicker">Nothing here yet</p>
          <p>An empty state says what would fill it and how, in one sentence.</p>
          <button class="cta" type="button">Add the first one</button>
        </div>
      {/if}
    </div>
  </section>
</PageFrame>

<style>
  .swatches {
    display: grid;
    --layout-tile-min: var(--layout-figure-min);
    gap: var(--tile-gap);
  }
  .swatch {
    display: grid;
    grid-template-columns: 44px 1fr;
    grid-template-rows: auto auto;
    column-gap: 12px;
    align-items: center;
    padding: 10px;
    border: 1px solid var(--card-border);
    background: var(--bg);
  }
  .chip-colour {
    grid-row: 1 / 3;
    width: 44px;
    height: 44px;
    border: 1px solid var(--line-strong);
  }
  .swatch code {
    font-family: var(--font-code);
    font-size: var(--fs-label-xs);
    color: var(--text-primary);
  }
  .swatch span:last-child {
    font-size: var(--fs-label-xs);
    font-family: var(--font-mono);
    color: var(--text-muted);
  }
  .type-rows {
    display: flex;
    flex-direction: column;
  }
  .type-row {
    display: grid;
    grid-template-columns: 140px minmax(0, 1fr) 260px;
    align-items: baseline;
    gap: 20px;
    padding: 18px 0;
    border-bottom: 1px solid var(--line-hair);
  }
  @media (max-width: 800px) {
    .type-row {
      grid-template-columns: minmax(0, 1fr);
      gap: 6px;
    }
  }
  .type-role,
  .type-spec {
    font-family: var(--font-mono);
    font-size: var(--fs-label-xs);
    letter-spacing: var(--tracking-label);
    text-transform: uppercase;
    color: var(--text-muted);
  }
  .type-spec {
    letter-spacing: var(--tracking-note);
    text-transform: none;
  }
  .t-hero,
  .t-section,
  .t-figure {
    font-family: var(--font-display);
    font-weight: var(--font-display-weight);
    letter-spacing: var(--tracking-display);
    text-transform: uppercase;
    line-height: var(--lh-display);
    overflow-wrap: anywhere;
  }
  .t-hero {
    font-size: var(--fs-title-hero);
    line-height: var(--lh-display-hero);
  }
  .t-section {
    font-size: var(--fs-title-section);
  }
  .t-figure {
    font-size: var(--fs-figure);
    font-variant-numeric: tabular-nums;
  }
  .t-kicker,
  .t-label {
    font-family: var(--font-mono);
    font-size: var(--fs-label-xs);
    text-transform: uppercase;
  }
  .t-kicker {
    font-weight: 500;
    letter-spacing: var(--tracking-kicker);
    color: var(--text-secondary);
  }
  .t-label {
    letter-spacing: var(--tracking-label);
    color: var(--text-muted);
  }
  .t-strap {
    font-size: var(--fs-body-sm);
    line-height: var(--lh-strap);
    color: var(--text-secondary);

  }
  .t-body {
    font-size: var(--fs-body);
    line-height: var(--lh-body);
  }
  .t-brand {
    font-family: var(--font-brand);
    font-weight: 500;
    letter-spacing: -0.01em;
  }
  .spaced {
    margin-top: var(--panel-gap);
  }
  .workbench-body {
    padding-top: var(--sp-24);
  }
</style>
