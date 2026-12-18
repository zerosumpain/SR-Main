<script lang="ts">
  // Progression: one strand's statements laid across the key stages (or years),
  // a row per sub-strand, so you can read how a concept builds from age 5 to 16.
  import { goto } from '$app/navigation';
  import PageFrame from '$lib/components/sr/PageFrame.svelte';
  import TitleBand from '$lib/components/sr/TitleBand.svelte';
  import SectionHead from '$lib/components/sr/SectionHead.svelte';
  import { filterSearch, ROUTE, type Filters } from '$lib/curriculum/query';
  import ProjectNav from '../components/ProjectNav.svelte';
  import Provenance from '../components/Provenance.svelte';
  import type { PageData } from './$types';

  let { data }: { data: PageData } = $props();

  const f = $derived(data.filters);
  const href = (change: Partial<Filters>, by: 'ks' | 'year' = data.by) => {
    const s = filterSearch(f, change);
    return `${ROUTE}/progression${s}${by === 'year' ? `${s ? '&' : '?'}by=year` : ''}`;
  };
  const exploreSearch = $derived(filterSearch(f));
  const total = $derived(data.rows.reduce((n, r) => n + r.cells.reduce((m, c) => m + c.length, 0), 0));
  const ksName = $derived(new Map(data.keyStages.map((k) => [k.id, k.name])));
</script>

<svelte:head>
  <title>{data.strandName} · {data.subjectName} progression · National Curriculum Explorer — Strange Ramblings</title>
  <meta name="description" content="How {data.strandName} in {data.subjectName} builds across the key stages in the draft national curriculum for England (2028)." />
</svelte:head>

<PageFrame
  type="workbench"
  path="/projects/national-curriculum/progression"
  footer={['strangeramblings.com/projects/national-curriculum/progression', `Dataset release ${data.release.tag}`, data.release.attribution]}
>
  {#snippet head()}
    <TitleBand
      kicker="Progression · {data.subjectName}"
      title={[data.strandName]}
      strap="How this strand builds from {data.by === 'year' ? 'year to year' : 'key stage to key stage'}: a row for each sub-strand, a column for each {data.by === 'year' ? 'year' : 'key stage'}."
    />
    <ProjectNav current="progression" search={exploreSearch} />
  {/snippet}

  {#snippet tools()}
    <section class="band tight" aria-label="Choose a strand"><div class="inner tools" data-sveltekit-noscroll>
      <label class="pick">
        <span class="field-label">Subject</span>
        <select class="text-input select" aria-label="Subject" onchange={(e) => goto(href({ subject: e.currentTarget.value }, 'ks'))}>
          {#each data.subjects as s (s.id)}<option value={s.id} selected={s.id === data.subjectId}>{s.name}</option>{/each}
        </select>
      </label>
      <div class="pick">
        <span class="field-label">Strand</span>
        <div class="chips">
          {#each data.strands as t (t.id)}
            <a class="chip sm" href={href({ strand: t.id })} aria-current={t.id === data.strandId ? 'page' : undefined}>{t.name} <span class="n">{t.count}</span></a>
          {/each}
        </div>
      </div>
      {#if data.byYear}
        <div class="pick">
          <span class="field-label">Columns</span>
          <div class="chips">
            <a class="chip sm" href={href({}, 'ks')} aria-current={data.by === 'ks' ? 'page' : undefined}>Key stages</a>
            <a class="chip sm" href={href({}, 'year')} aria-current={data.by === 'year' ? 'page' : undefined}>Years</a>
          </div>
        </div>
      {/if}
      {#if !data.allStatutory}
      <div class="pick">
        <span class="field-label">Status</span>
        <div class="chips">
          <a class="chip sm" href={href({ statutory: null })} aria-current={!f.statutory ? 'page' : undefined}>Any</a>
          <a class="chip sm" href={href({ statutory: 'statutory' })} aria-current={f.statutory === 'statutory' ? 'page' : undefined}>Statutory</a>
          <a class="chip sm" href={href({ statutory: 'non-statutory' })} aria-current={f.statutory === 'non-statutory' ? 'page' : undefined}>Non-statutory</a>
        </div>
      </div>
      {/if}
    </div></section>
  {/snippet}

  <section class="band" aria-labelledby="grid-title">
    <div class="inner stack">
      <SectionHead kicker="{total} statements" title={['Across the stages']} id="grid-title" strap={data.strandDescription} />
      {#if data.rows.length === 0 || total === 0}
        <div class="empty">
          <p class="kicker">Nothing here</p>
          <p>No statement in this strand matches the filters.</p>
          <a class="cta" href={href({ statutory: null, tier: null, q: '' })}>Clear the filters</a>
        </div>
      {:else}
        <div class="tbl-wrap">
          <table class="tbl prog" style="--prog-cols: {data.columns.length}">
            <thead>
              <tr>
                <th scope="col">Sub-strand</th>
                {#each data.columns as c (c.id)}
                  <th scope="col">{c.label}{#if data.by === 'year'}<span class="dim block">{ksName.get(c.ks)}</span>{/if}</th>
                {/each}
              </tr>
            </thead>
            <tbody>
              {#each data.rows as r (r.id)}
                <tr>
                  <th scope="row">{r.label}</th>
                  {#each r.cells as cell, i (data.columns[i].id)}
                    <td>
                      {#if cell.length}
                        <ul class="cell">
                          {#each cell as st (st.id)}
                            <li class:non={!st.statutory}>
                              <a href="{ROUTE}/statement/{st.id}">{st.text}</a>
                              {#if !st.statutory || st.tier === 'higher'}
                                <span class="flags">{#if !st.statutory}<span class="tag t-watch">Non-statutory</span>{/if}{#if st.tier === 'higher'}<span class="tag accent">Higher</span>{/if}</span>
                              {/if}
                            </li>
                          {/each}
                        </ul>
                      {:else}
                        <span class="dim">—</span>
                      {/if}
                    </td>
                  {/each}
                </tr>
              {/each}
            </tbody>
          </table>
        </div>
        {#if data.unplaced.length}
          <p class="note">
            {data.unplaced.length} statement{data.unplaced.length === 1 ? ' is' : 's are'} given for a key stage but no year, so
            {data.unplaced.length === 1 ? 'it is' : 'they are'} not in this grid. <a class="link" href={href({}, 'ks')}>Lay it out by key stage</a> to see every statement.
          </p>
        {/if}
      {/if}
    </div>
  </section>

  <section class="band tight" aria-label="About the data">
    <div class="inner"><Provenance release={data.release} allStatutory={data.allStatutory} /></div>
  </section>
</PageFrame>

<style>
  .tools {
    display: flex;
    flex-wrap: wrap;
    gap: 12px 24px;
    align-items: start;
  }
  .pick {
    display: grid;
    gap: 6px;
  }
  .chips {
    display: flex;
    flex-wrap: wrap;
    gap: 6px;
  }
  .chips .n {
    opacity: 0.6;
    margin-left: 4px;
  }
  .prog {
    table-layout: fixed;
    min-width: calc(180px + var(--prog-cols) * 240px);
  }
  .prog th:first-child {
    width: 180px;
  }
  .prog td,
  .prog th {
    vertical-align: top;
  }
  /* The ledger's mono suits figures; these cells are sentences. */
  .prog td,
  .prog tbody th {
    font-family: var(--font-body);
    letter-spacing: normal;
    text-transform: none;
    white-space: normal;
  }
  .prog tbody th {
    font-weight: 700;
    color: var(--text-primary);
    font-size: var(--fs-body-sm);
  }
  .cell {
    list-style: none;
    margin: 0;
    padding: 0;
    display: grid;
    gap: 10px;
  }
  .cell a {
    color: var(--text-primary);
    text-decoration: none;
    font-size: var(--fs-body-sm);
    line-height: 1.4;
  }
  .cell a:hover {
    text-decoration: underline;
    text-decoration-color: var(--accent);
  }
  .cell li.non a {
    color: var(--text-muted);
  }
  .flags {
    display: flex;
    gap: 4px;
    margin-top: 4px;
  }
  .block {
    display: block;
    font-weight: 400;
  }
</style>
