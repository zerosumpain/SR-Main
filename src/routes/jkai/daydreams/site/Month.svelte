<script lang="ts">
  // What the counting found, a tile for each thing it means, and every row of it
  // as a table for whoever wants them all.
  import { full, plural } from '$lib/now/maths';
  import type { Bar, Findings, SurfaceRow } from '$lib/site-review/view';

  let { found, rows, asks, missing }: { found: Findings; rows: SurfaceRow[]; asks: number; missing: string[] } = $props();

  const TOP = 6;
  const sum = (b: Bar[]) => b.reduce((n, x) => n + x.n, 0);
  const lost = (what: string) => missing.includes(what);
  const bars = $derived([
    { id: 'opened', ground: 'olive', n: sum(found.opened), title: 'You opened', words: 'times you opened a page. Most of them were these.', none: lost('visits') ? 'Visits could not be read just now.' : 'You have not opened anything it can count.', list: found.opened, blank: lost('visits') },
    { id: 'asked', ground: 'petrol', n: asks, title: 'You asked for', words: 'requests to Claude Code. This is where they landed.', none: lost('your requests') ? 'Your requests could not be read just now.' : 'You asked for nothing.', list: found.asked, blank: lost('your requests') },
    { id: 'changed', ground: 'pale', n: sum(found.changed), title: 'What changed', words: 'changes went live, most of them here.', none: lost('releases') ? 'Releases could not be read just now.' : 'Nothing was released.', list: found.changed, blank: lost('releases') },
  ]);
  const n = (v: number | null) => (v === null ? '–' : full(v));
</script>

{#snippet place(p: { title: string; href: string | null })}{#if p.href}<a href={p.href} data-sveltekit-reload>{p.title}</a>{:else}{p.title}{/if}{/snippet}

<div class="tiles sr-grid" data-kind="cols">
  <article data-ground="orange" class="wide">
    <h3>Failing</h3>
    <p class="big">{lost('failures') ? '–' : full(found.failing.length)}</p>
    {#if found.failing.length}
      <ul class="fails">
        {#each found.failing as f, i (i)}<li><b>{@render place(f)}</b> {f.what}.</li>{/each}
      </ul>
    {:else}<p>{lost('failures') ? 'Failures could not be read just now.' : 'Nothing failed all month.'}</p>{/if}
  </article>
  {#each bars as b (b.id)}
    <article data-ground={b.ground}>
      <h3>{b.title}</h3>
      <p class="big">{b.blank ? '–' : full(b.n)}</p>
      <p>{b.list.length ? b.words : b.none}</p>
      {#if b.list.length}
        <ul class="bars">
          {#each b.list.slice(0, TOP) as x (x.title)}<li><span>{@render place(x)}</span><b>{full(x.n)}</b><i aria-hidden="true" style="--w: {x.n / b.list[0].n}"></i></li>{/each}
        </ul>
      {/if}
    </article>
  {/each}
  <article data-ground="cream" class="half">
    <h3>Nobody opened</h3>
    <p class="big">{lost('visits') ? '–' : found.unopened.length}</p>
    <p>{lost('visits') ? 'Visits could not be read just now.' : found.unopened.length ? 'counted, and not one visit from you or anybody else.' : 'Every page it can count was opened by somebody.'}</p>
    {#if found.unopened.length}<ul class="names">{#each found.unopened as p (p.title)}<li>{@render place(p)}</li>{/each}</ul>{/if}
  </article>
  {#if !lost('visits')}
    <article data-ground="sky" class="half">
      <h3>Nobody is counting</h3>
      <p class="big">{found.blind.length}</p>
      <p>{found.blind.length ? `${plural(found.blind.length, 'page or app keeps', 'pages and apps keep')} no record of visits, so nobody can say whether ${plural(found.blind.length, 'it is', 'they are')} used.` : 'Every page and app counts its visits.'}</p>
      {#if found.blind.length}<ul class="names">{#each found.blind as p (p.title)}<li>{@render place(p)}</li>{/each}</ul>{/if}
    </article>
  {/if}
</div>

<details>
  <summary class="btn">All {rows.length} as a table</summary>
  <p class="note">A dash means nothing counts it, which is not the same as nought. “Others” includes bots.</p>
  <div class="tbl-wrap">
    <table class="tbl compact">
      <thead><tr><th scope="col">Page or service</th><th scope="col">Built in</th><th scope="col" class="right">You</th><th scope="col" class="right">Others</th><th scope="col" class="right">Changes</th><th scope="col" class="right">You asked</th><th scope="col">Worth knowing</th></tr></thead>
      <tbody>
        {#each rows as r (r.id)}
          <tr><td class="cell-title">{@render place(r)}</td><td>{r.repo}</td><td class="num right">{n(r.mine)}</td><td class="num right">{n(r.others)}</td><td class="num right">{n(r.changes)}</td><td class="num right">{r.asks}</td><td class="cell-wrap">{r.notes.join('. ')}</td></tr>
        {/each}
      </tbody>
    </table>
  </div>
</details>

<style>
  ul { list-style: none; margin: 0; padding: 0; }
  .tiles { --cols: 6; gap: clamp(10px, 1vw, 16px); }
  article { grid-column: span 2; display: flex; flex-direction: column; gap: 10px; min-width: 0; padding: clamp(18px, 1.8vw, 28px); }
  .wide { grid-column: 1 / -1; display: grid; grid-template-columns: auto auto minmax(0, 1fr); align-items: center; gap: 12px clamp(20px, 3vw, 48px); }
  .half { grid-column: span 3; }
  h3 { margin: 0; font-family: var(--font-display); font-weight: var(--font-display-weight); font-size: var(--fs-num-md); line-height: 1; letter-spacing: -0.03em; text-transform: uppercase; }
  .big { margin: 0; font-family: var(--font-display); font-weight: var(--font-display-weight); font-size: var(--fs-num-xl); line-height: 0.86; letter-spacing: -0.05em; }
  p { margin: 0; line-height: 1.4; }
  article :global(a) { color: inherit; text-decoration: none; }
  article :global(a:hover) { text-decoration: underline; text-underline-offset: 0.2em; }
  .fails li { padding: 8px 0; line-height: 1.35; }
  .fails li + li { border-top: 2px solid var(--p-line); }
  .fails b { margin-right: 4px; }
  .bars { margin-top: 6px; display: grid; gap: 12px; }
  .bars li { display: grid; grid-template-columns: minmax(0, 1fr) auto; gap: 4px 12px; }
  .bars i { grid-column: 1 / -1; height: 10px; width: max(4px, calc(var(--w) * 100%)); background: var(--p-mark); }
  .names { display: flex; flex-wrap: wrap; gap: 6px 16px; margin-top: 6px; font-weight: 600; }
  summary { width: fit-content; list-style: none; cursor: pointer; }
  summary::-webkit-details-marker { display: none; }
  .note { margin: 16px 0 10px; color: var(--p-soft); }
  @media (max-width: 1000px) { article, .half { grid-column: span 3; } }
  @media (max-width: 760px) {
    article, .half, .wide { grid-column: 1 / -1; }
    .wide { grid-template-columns: minmax(0, 1fr); }
  }
</style>
