<script lang="ts">
  // The design studio's Check: how much of the page in the preview follows the
  // studio, family by family, with what does not outlined on the page; and the
  // same figure for every page there is.
  import { onDestroy } from 'svelte';
  import { FAMILIES, sayFamily, share, totalOf, type Counts, type FamilyId } from '$lib/design/score';
  import { LAYOUT_LABELS } from '$lib/design/studio-permanent';
  import type { LayoutName } from '$lib/layout/layouts';
  import { act } from './actions';
  import { useStudio } from './studio.svelte';
  import { surveyPages } from './survey';
  import type { Tickets } from './tickets';
  import { when } from './when';

  let { tickets }: { tickets: Tickets } = $props();
  const studio = useStudio();

  let shown = $state<FamilyId | null>(null);
  function outline(id: FamilyId) {
    shown = shown === id ? null : id;
    studio.marked = shown && studio.score ? studio.score.missed[shown] : [];
  }
  // The page's score was cleared (another page, another width): so is the outline.
  $effect(() => {
    if (!studio.score) shown = null;
  });

  // ——— every page ———

  type Sort = 'low' | 'name' | 'typed';
  let sort = $state<Sort>('low');
  let running = $state(false);
  let done = $state(0);
  let todo = $state(0);
  /** The pages that would not open, by name. */
  let missed = $state.raw<string[]>([]);
  let stop = false;
  onDestroy(() => {
    stop = true;
    studio.marked = [];
  });

  const rows = $derived.by(() => {
    const all = studio.data.pages.map((p) => {
      const s = studio.data.scores[p.route];
      return { ...p, total: s ? totalOf(s.counts) : null, at: s?.at, arranged: LAYOUT_LABELS[studio.layoutOf(p) as LayoutName] };
    });
    const by: Record<Sort, (a: (typeof all)[number], b: (typeof all)[number]) => number> = {
      low: (a, b) => (a.total ?? 101) - (b.total ?? 101) || b.typed - a.typed || a.name.localeCompare(b.name),
      name: (a, b) => a.name.localeCompare(b.name),
      typed: (a, b) => b.typed - a.typed || a.name.localeCompare(b.name),
    };
    return all.sort(by[sort]);
  });
  const measured = $derived(rows.filter((r) => r.total !== null));
  const average = $derived(measured.length ? Math.round(measured.reduce((n, r) => n + r.total!, 0) / measured.length) : null);
  const oldest = $derived(measured.map((r) => r.at!).sort()[0]);

  async function keep(batch: Record<string, { at: string; counts: Counts }>) {
    studio.data = { ...studio.data, scores: { ...studio.data.scores, ...batch } };
    const r = await act('scores', { scores: JSON.stringify(batch) });
    if (!r.ok) studio.say(r.error, true);
  }
  async function measureAll() {
    running = true;
    stop = false;
    done = 0;
    missed = [];
    todo = studio.data.picker.length;
    let batch: Record<string, { at: string; counts: Counts }> = {};
    await surveyPages(studio.data.picker, tickets, {
      stopped: () => stop,
      page: (route, counts) => {
        done++;
        if (counts) batch[route] = { at: new Date().toISOString(), counts };
        else missed = [...missed, studio.pageByRoute.get(route)?.name ?? route];
        if (Object.keys(batch).length >= 10) {
          void keep(batch);
          batch = {};
        }
      },
    });
    if (Object.keys(batch).length) await keep(batch);
    running = false;
  }
</script>

<section>
  <h3>{studio.pageName}</h3>
  {#if studio.score}
    {@const s = studio.score}
    <p class="total"><b>{s.total ?? 0}</b><span>of 100 follows the studio</span></p>
    <ul class="fams">
      {#each FAMILIES as f (f.id)}
        {@const c = s.counts[f.id]}
        {@const pc = share(c)}
        <li>
          <div class="hd"><strong>{f.label}</strong><span>{pc === null ? 'none here' : `${pc}%`}</span></div>
          {#if pc !== null}<div class="track" aria-hidden="true"><span style="width: {pc}%"></span></div>{/if}
          {#if c[1] > c[0]}
            <p>{sayFamily(f.id, c)} <button type="button" class="link" aria-pressed={shown === f.id} onclick={() => outline(f.id)}>{shown === f.id ? 'Stop outlining' : 'Outline'}</button></p>
          {/if}
        </li>
      {/each}
    </ul>
  {:else}
    <p class="help" role="status">Measuring {studio.pageName}…</p>
  {/if}
</section>

<section>
  <h3>Every page</h3>
  <p class="help">
    {#if average !== null}On average {average} of 100, over the {measured.length} measured of {rows.length} pages. The oldest figure is from {when(oldest)}.
    {:else}No page has been measured yet. “Set by hand” counts the parts of each page’s code that go around the design system.{/if}
  </p>
  <div class="act">
    {#if running}
      <button type="button" class="btn" onclick={() => (stop = true)}>Stop</button>
      <span class="help" role="status">{done} of {todo} pages{missed.length ? `, ${missed.length} would not open` : ''}</span>
    {:else}
      <button type="button" class="btn" onclick={measureAll}>Measure every page</button>
      <span class="help">{done ? `${done - missed.length} measured${missed.length ? `, ${missed.length} would not open` : ''}.` : 'Takes a few minutes. Keep this section open.'}</span>
    {/if}
  </div>
  {#if missed.length}<p class="help">Would not open: {missed.join(', ')}. {missed.length === 1 ? 'Its figure is' : 'Their figures are'} from an earlier time, if there is one.</p>{/if}
  <label class="sort">Order
    <select bind:value={sort}>
      <option value="low">Lowest first</option>
      <option value="typed">Most set by hand</option>
      <option value="name">By name</option>
    </select>
  </label>
  <table>
    <thead><tr><th scope="col">Page</th><th scope="col">Layout</th><th scope="col" class="n">By hand</th><th scope="col" class="n">Score</th></tr></thead>
    <tbody>
      {#each rows as r (r.route)}
        <tr class:here={r.route === studio.current?.route}>
          <td><button type="button" class="link" disabled={!studio.pathFor(r.route)} title={r.route} onclick={() => studio.show(r.route)}>{r.name}</button></td>
          <td>{r.onLayout ? r.arranged : 'Its own'}</td>
          <td class="n">{r.typed || '0'}</td>
          <td class="n">{r.total ?? '–'}</td>
        </tr>
      {/each}
    </tbody>
  </table>
</section>

<style>
  section {
    display: grid;
    gap: 10px;
    padding: 16px;
    border-bottom: 1px solid var(--line-hair);
  }
  h3,
  p {
    margin: 0;
  }
  h3 {
    font-size: var(--fs-body);
    font-weight: 600;
  }
  .help,
  .fams p {
    font-size: var(--fs-label);
    line-height: 1.45;
    color: var(--text-muted);
  }
  .total {
    display: flex;
    align-items: baseline;
    gap: 10px;
    font-size: var(--fs-label);
    color: var(--text-secondary);
  }
  .total b {
    font-family: var(--font-display);
    font-weight: var(--font-display-weight);
    font-size: var(--fs-figure);
    line-height: 1;
    color: var(--text-primary);
  }
  .fams {
    display: grid;
    gap: 12px;
    margin: 0;
    padding: 0;
    list-style: none;
  }
  .fams li {
    display: grid;
    gap: 5px;
  }
  .hd {
    display: flex;
    justify-content: space-between;
    font-size: var(--fs-label);
  }
  .track {
    height: 6px;
    background: var(--line-hair);
  }
  .track span {
    display: block;
    height: 100%;
    background: var(--text-primary);
  }
  .act {
    display: flex;
    align-items: center;
    gap: 12px;
  }
  .act .btn {
    flex: none;
  }
  .sort {
    display: flex;
    align-items: center;
    gap: 8px;
    font-size: var(--fs-label);
    color: var(--text-muted);
  }
  select {
    padding: 4px 6px;
    font: inherit;
    color: var(--text-primary);
    background: var(--bg);
    border: 1px solid var(--line-strong);
    border-radius: 0;
  }
  table {
    width: 100%;
    font-size: var(--fs-label);
    border-collapse: collapse;
  }
  th {
    padding: 4px 8px 4px 0;
    font-weight: 600;
    text-align: left;
    color: var(--text-muted);
    border-bottom: 1px solid var(--line-strong);
  }
  td {
    padding: 6px 8px 6px 0;
    border-bottom: 1px solid var(--line-hair);
  }
  .n {
    padding-right: 0;
    padding-left: 8px;
    text-align: right;
    font-variant-numeric: tabular-nums;
  }
  .here td {
    background: var(--accent-tint-08);
  }
  .link {
    padding: 0;
    font: inherit;
    text-align: left;
    color: var(--accent-text);
    background: none;
    border: 0;
    text-decoration: underline;
    text-underline-offset: 3px;
    cursor: pointer;
  }
  .link:disabled {
    color: inherit;
    text-decoration: none;
    cursor: default;
  }
</style>
