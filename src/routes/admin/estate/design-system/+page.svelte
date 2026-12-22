<script lang="ts">
  // The design-system migration plan, as a working page: the ratchet's
  // numbers, the steps in order, and for each step the next files to take.
  // Stepping down = fix a file, run `node scripts/check-design-system.mjs
  // --update`, commit the lower baseline and report together.
  import PageWrap from '$lib/components/admin/PageWrap.svelte';
  import PageHeader from '$lib/components/admin/PageHeader.svelte';

  let { data } = $props();

  import type { Category } from '$lib/design/report';

  const CATS: { key: Category; label: string; fix: string }[] = [
    { key: 'grid', label: 'Page-local grids', fix: 'Move the page onto a stock layout and use .sr-grid kinds (tiles, cols, split, pairs, deck, media) inside sections.' },
    { key: 'colour', label: 'Colour literals', fix: 'Swap each for its token (docs/design/design-system.md, the literal → token map). Night needs every colour to be a token.' },
    { key: 'font', label: 'Named fonts', fix: 'Use a role token: --font-display, --font-body, --font-mono, --font-serif.' },
    { key: 'radius', label: 'Radii', fix: 'The studio sets corners: --radius-card, --radius-control or --radius-field. 100px (--radius-pill) for pills, 50% for dots.' },
    { key: 'measure', label: 'ch caps', fix: 'Decision 11: drop the cap; narrow the column instead.' },
    { key: 'shadow', label: 'Shadows', fix: 'var(--card-shadow, none) on a card, --elev-pop on a menu, the glow tokens on a live mark; nothing else.' },
  ];

  const pct = (a: number, b: number) => (b ? Math.round((a / b) * 100) : 0);
  const notOnLayout = $derived(data.pages.filter((p) => !p.onLayout));
  const byFrame = $derived(
    Object.entries(
      notOnLayout.reduce<Record<string, string[]>>((acc, p) => {
        (acc[p.frame ?? 'own markup'] ??= []).push(p.route);
        return acc;
      }, {}),
    ).sort((a, b) => b[1].length - a[1].length),
  );
  const unassigned = $derived(data.pages.filter((p) => p.onLayout && !p.layout));
  /** The categories with something left, so the steps number without gaps. */
  const left = $derived(CATS.filter((c) => (data.byCategory[c.key] ?? 0) > 0));
  const topBy = (key: Category, n = 8) =>
    data.files
      .filter((f) => (f[key] ?? 0) > 0)
      .sort((a, b) => (b[key] ?? 0) - (a[key] ?? 0))
      .slice(0, n);
  const asOf = $derived(new Date(data.generatedAt).toLocaleDateString('en-GB', { day: 'numeric', month: 'short', year: 'numeric' }));
</script>

<svelte:head><title>Progress — Admin</title></svelte:head>

<PageWrap>
  {#snippet head()}
    <PageHeader
      title="Progress"
      sub="How far the site is off the design system and the stock layouts, where, and the next files to take. Every number only goes down: the check fails a change that raises one."
    >
      {#snippet actions()}
        <a class="btn" href="/design">See every part</a>
        <a class="btn" href="/admin/estate/design-system/studio">Open the studio</a>
      {/snippet}
    </PageHeader>
  {/snippet}

  {#snippet summary()}
    <div class="sr-grid" data-kind="deck">
      <div><p class="k">Off-system declarations</p><p class="v">{data.total}</p><p class="m">as of {asOf}</p></div>
      <div><p class="k">Page-local grids</p><p class="v">{data.byCategory.grid ?? 0}</p><p class="m">{(data.byCategory.grid ?? 0) ? 'still to move' : 'all moved'}</p></div>
      <div><p class="k">Colour literals</p><p class="v">{data.byCategory.colour ?? 0}</p><p class="m">{(data.byCategory.colour ?? 0) ? 'still to swap' : 'all swapped'}</p></div>
      <div>
        <p class="k">Pages on the grid system</p>
        <p class="v">{data.counts.onLayout}<span class="of">/{data.counts.pages}</span></p>
        <p class="m">{data.counts.assigned} with a layout chosen</p>
      </div>
    </div>
  {/snippet}

  <section class="nm-sec">
    <div class="nm-sec-hd">
      <span class="sr-label-tight">Batches</span>
      <span class="nm-sec-meta">one PR each, in order · {data.batches.filter((b) => b.complete).length}/{data.batches.length} done</span>
    </div>
    <ol class="batches">
      {#each data.batches as b (b.id)}
        <li class:complete={b.complete}>
          <div class="step-hd">
            <span class="n">{b.id}</span><strong>{b.title}</strong>
            {#if b.pages}
              <span class="bar" style="--p: {pct(b.pagesDone, b.pages)}%"></span>
              <span class="meta">{b.pagesDone}/{b.pages} pages</span>
            {:else}
              <span class="meta">{b.left} left in {b.filesLeft} files</span>
            {/if}
            {#if b.complete}<span class="pill tick"><svg viewBox="0 0 12 12" width="10" height="10" aria-hidden="true"><path d="M1.5 6.5 4.5 9.5 10.5 2.5" fill="none" stroke="currentColor" stroke-width="1.8" /></svg> done</span>{/if}
          </div>
          <p>{b.how}</p>
          {#if b.next.length && !b.complete}
            <p class="eg">Next: {b.next.join(' · ')}{b.more ? ` … and ${b.more} more` : ''}</p>
          {/if}
        </li>
      {/each}
    </ol>
  </section>

  <section class="nm-sec">
    <div class="nm-sec-hd"><span class="sr-label-tight">The plan, in order</span><span class="nm-sec-meta">each step makes the next cheaper</span></div>
    <ol class="steps">
      <li>
        <div class="step-hd">
          <span class="n">1</span><strong>Put every page on &lt;Layout&gt;</strong>
          <span class="bar" style="--p: {pct(data.counts.onLayout, data.counts.pages)}%"></span>
          <span class="meta">{data.counts.onLayout}/{data.counts.pages}</span>
        </div>
        <p>Move a frame and all its pages follow at once; the page header goes in <code>head</code>. Biggest groups left:</p>
        <ul class="groups">
          {#each byFrame.slice(0, 6) as [frame, routes] (frame)}
            <li><span class="pill">{frame}</span> {routes.length} pages <span class="eg">{routes.slice(0, 4).join(' · ')}{routes.length > 4 ? ' …' : ''}</span></li>
          {/each}
        </ul>
      </li>
      <li>
        <div class="step-hd">
          <span class="n">2</span><strong>Choose each page's layout</strong>
          <span class="bar" style="--p: {pct(data.counts.assigned, data.counts.onLayout)}%"></span>
          <span class="meta">{data.counts.assigned}/{data.counts.onLayout}</span>
        </div>
        <p>One line each in <code>src/lib/layout/page-layouts.ts</code>; preview first with <code>?layout=</code>. Layouts that need a list or filters (master-detail, gallery, board) also need the page to hand them <code>nav</code> / <code>tools</code>. On the system with no layout chosen yet:</p>
        <p class="eg">{unassigned.slice(0, 14).map((p) => p.route).join(' · ')}{unassigned.length > 14 ? ` … and ${unassigned.length - 14} more` : ''}</p>
      </li>
      {#each left as c, i (c.key)}
        {@const top = topBy(c.key)}
          <li>
            <div class="step-hd">
              <span class="n">{i + 3}</span><strong>{c.label}</strong>
              <span class="meta">{data.byCategory[c.key]} left</span>
            </div>
            <p>{c.fix} Next files:</p>
            <table class="nm-table fixed">
              <colgroup><col /><col style="width: 3.5rem" /></colgroup>
              <tbody>
                {#each top as f (f.file)}
                  <tr><td class="file">{f.file}</td><td class="num">{f[c.key]}</td></tr>
                {/each}
              </tbody>
            </table>
          </li>
      {/each}
    </ol>
  </section>

  <section class="nm-sec">
    <div class="nm-sec-hd"><span class="sr-label-tight">Stepping it down</span></div>
    <ol class="how">
      <li>Take the next file from a step above. <code>node scripts/check-design-system.mjs --files &lt;file&gt;</code> lists every line it counts.</li>
      <li>Fix it, check the page by eye in both themes (and at 390px).</li>
      <li>Run <code>node scripts/check-design-system.mjs --update</code>: it lowers the floor and rewrites this page's numbers. Commit the baseline and <code>src/lib/design/system-report.json</code> with the fix.</li>
      <li>The gate fails any later change that raises a file's count in any category, so the floor holds.</li>
    </ol>
  </section>

  <section class="nm-sec">
    <div class="nm-sec-hd"><span class="sr-label-tight">By area</span></div>
    <div class="nm-table-scroll">
      <table class="nm-table">
        <thead><tr><th>Area</th><th class="num">Total</th>{#each CATS as c (c.key)}<th class="num">{c.key}</th>{/each}</tr></thead>
        <tbody>
          {#each data.byArea.slice(0, 24) as a (a.area)}
            <tr><td>{a.area}</td><td class="num">{a.total}</td>{#each CATS as c (c.key)}<td class="num">{a[c.key] ?? ''}</td>{/each}</tr>
          {/each}
        </tbody>
      </table>
    </div>
  </section>

  <section class="nm-sec">
    <div class="nm-sec-hd"><span class="sr-label-tight">Layouts in use</span><span class="nm-sec-meta"><a href="/design/layouts">specimen</a></span></div>
    <table class="nm-table fixed">
      <colgroup><col style="width: 9rem" /><col style="width: 3rem" /><col /></colgroup>
      <tbody>
        {#each data.layouts as l (l.name)}
          <tr><td class="lname">{l.name}</td><td class="num">{l.pages.length}</td><td class="eg">{l.pages.join(' · ') || l.intent}</td></tr>
        {/each}
      </tbody>
    </table>
  </section>
</PageWrap>

<style>
  .tick { display: inline-flex; align-items: center; gap: 6px; }
  .k,
  .m {
    margin: 0;
    font-family: var(--font-mono);
    font-size: var(--fs-label-xs);
    letter-spacing: 0.08em;
    text-transform: uppercase;
    color: var(--text-muted);
  }
  .v {
    margin: 6px 0;
    font-family: var(--font-display);
    font-size: clamp(26px, 2.6vw, 36px);
    line-height: 1;
  }
  .of {
    color: var(--text-muted);
    font-size: max(0.6em, var(--fs-label-xs));
  }
  .batches > li {
    padding: 14px 0;
    border-bottom: 1px solid var(--line-hair);
  }
  .batches > li:last-child {
    border-bottom: 0;
  }
  .batches p {
    margin: 8px 0 0;
    color: var(--text-secondary);
  }
  .batches .n {
    width: auto;
    padding: 0 6px;
  }
  .steps,
  .batches,
  .how {
    margin: 0;
    padding: 0;
    list-style: none;
  }
  .steps > li {
    padding: 16px 0;
    border-bottom: 1px solid var(--line-hair);
  }
  .steps > li:last-child {
    border-bottom: 0;
  }
  .step-hd {
    display: flex;
    flex-wrap: wrap;
    gap: 12px;
    align-items: center;
  }
  .n {
    display: inline-grid;
    place-items: center;
    width: 26px;
    height: 26px;
    background: var(--chrome-bg);
    color: var(--chrome-ink);
    font-family: var(--font-mono);
    font-size: var(--fs-label-xs);
  }
  .bar {
    flex: 1 1 160px;
    max-width: 320px;
    height: 8px;
    background: linear-gradient(to right, var(--accent) var(--p), var(--line-hair) var(--p));
  }
  .eg,
  .file {
    overflow-wrap: anywhere;
  }
  .meta,
  .eg,
  .file {
    font-family: var(--font-mono);
    font-size: var(--fs-label-xs);
    color: var(--text-muted);
  }
  .steps p {
    margin: 10px 0 8px;
    color: var(--text-secondary);
  }
  .groups {
    margin: 0;
    padding: 0;
    list-style: none;
    display: grid;
    gap: 6px;
  }
  .how li {
    padding: 8px 0;
    color: var(--text-secondary);
    counter-increment: how;
  }
  .how li::before {
    content: counter(how) '. ';
    font-family: var(--font-mono);
    color: var(--accent-ink);
  }
  .num {
    text-align: right;
    font-variant-numeric: tabular-nums;
  }
  /* The admin table grows to its content (min-width: max-content), which a
     fixed layout cannot answer: it came out a million pixels wide. */
  .fixed {
    table-layout: fixed;
    width: 100%;
    min-width: 0;
  }
  .lname {
    font-family: var(--font-mono);
    white-space: nowrap;
  }
</style>
