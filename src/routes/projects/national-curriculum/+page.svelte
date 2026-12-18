<script lang="ts">
  // The national curriculum explorer: a Workbench (decision D1). Subjects and
  // strands steer from the rail, filters and search sit above the list, and
  // every choice is a link — the URL is the whole state, so any view can be
  // shared, rendered without script, and exported as it stands.
  import { goto } from '$app/navigation';
  import { navigating } from '$app/state';
  import PageFrame from '$lib/components/sr/PageFrame.svelte';
  import TitleBand from '$lib/components/sr/TitleBand.svelte';
  import SectionHead from '$lib/components/sr/SectionHead.svelte';
  import type { StatTile } from '$lib/components/sr/StatDeck.svelte';
  import { filterSearch, hasFilters, ROUTE, type Filters } from '$lib/curriculum/query';
  import ProjectNav from './components/ProjectNav.svelte';
  import StatementItem from './components/StatementItem.svelte';
  import Provenance from './components/Provenance.svelte';
  import type { PageData } from './$types';

  let { data }: { data: PageData } = $props();

  const f = $derived(data.filters);
  const href = (change: Partial<Filters>) => `${ROUTE}${filterSearch(f, change)}`;
  const search = $derived(filterSearch(f));
  const exportHref = (format: 'csv' | 'json') => `${ROUTE}/export${search ? `${search}&` : '?'}format=${format}`;
  const filtered = $derived(hasFilters(f));
  const updating = $derived(navigating.to?.url.pathname === ROUTE);

  // Search as you type, a beat after the last key. The timer is a plain
  // handle, never $state (svelte5-pitfalls §1).
  let timer: ReturnType<typeof setTimeout> | undefined;
  function onQuery(e: Event & { currentTarget: HTMLInputElement }) {
    const q = e.currentTarget.value;
    clearTimeout(timer);
    timer = setTimeout(() => {
      void goto(href({ q: q.trim() }), { replaceState: true, keepFocus: true, noScroll: true });
    }, 250);
  }
  function onSubmit(e: SubmitEvent & { currentTarget: HTMLFormElement }) {
    e.preventDefault();
    clearTimeout(timer);
    const q = String(new FormData(e.currentTarget).get('q') ?? '');
    void goto(href({ q: q.trim() }), { keepFocus: true, noScroll: true });
  }

  const ksName = $derived(new Map(data.keyStages.map((k) => [k.id, k.name])));
  const yearsShown = $derived(data.years.filter((y) => (data.counts.year[y.id] ?? 0) > 0));
  const scopeLabel = $derived(
    [data.subject?.name ?? 'All subjects', data.strandName, f.ks ? ksName.get(f.ks) : null, f.year ? data.years.find((y) => y.id === f.year)?.name : null]
      .filter(Boolean)
      .join(' · '),
  );

  const summary = $derived<StatTile[]>([
    { label: 'Statements', value: data.total.toLocaleString('en-GB'), sub: filtered ? `of ${data.release.counts.statements.toLocaleString('en-GB')} in the draft` : 'content statements in the draft' },
    { label: 'Subjects', value: String(data.release.counts.subjects), sub: `${data.release.counts.strands} strands, ${data.release.counts.subStrands} sub-strands` },
    { label: 'Key stages', value: '1–4', sub: 'Ages 5 to 16' },
    { label: 'Release', value: data.release.version, sub: 'Draft, published 30 Nov 2026', tone: 'lit' },
  ]);
</script>

<svelte:head>
  <title>{data.subject ? `${data.subject.name} · ` : ''}National Curriculum Explorer — Strange Ramblings</title>
  <meta
    name="description"
    content="Explore, filter and search the draft national curriculum for England (2028), statement by statement, from the open dataset published with the Department for Education."
  />
</svelte:head>

<PageFrame
  type="workbench"
  path="/projects/national-curriculum"
  footer={['strangeramblings.com/projects/national-curriculum', `Dataset release ${data.release.tag}`, data.release.attribution]}
>
  {#snippet head()}
    <TitleBand
      kicker="Projects · Draft national curriculum for England, 2028"
      title={['The national curriculum,', 'statement by statement.']}
      strap="Every content statement in the draft curriculum DfE published on 30 November, from the open dataset. Pick a subject, filter by key stage, year or pupil tier, and search across all of it."
      {summary}
    />
  {/snippet}

  {#snippet nav()}
    <nav class="rail" aria-label="Subjects and strands">
      <p class="kicker">Subjects</p>
      <ul class="rail-list">
        <li>
          <a href={href({ subject: null })} aria-current={!f.subject ? 'page' : undefined}>
            <span>All subjects</span>
          </a>
        </li>
        {#each data.subjects as s (s.id)}
          {@const n = data.counts.subject[s.id] ?? 0}
          <li>
            <a href={href({ subject: s.id })} aria-current={f.subject === s.id ? 'page' : undefined} class:none={n === 0}>
              <span>{s.name}</span><span class="rail-n">{n}</span>
            </a>
          </li>
        {/each}
      </ul>
      {#if data.subject && data.strands.length}
        <p class="kicker rail-k2">Strands</p>
        <ul class="rail-list">
          <li><a href={href({ strand: null })} aria-current={!f.strand ? 'page' : undefined}><span>All strands</span></a></li>
          {#each data.strands as t (t.id)}
            <li>
              <a href={href({ strand: t.id })} aria-current={f.strand === t.id ? 'page' : undefined} class:none={t.count === 0}>
                <span>{t.name}</span><span class="rail-n">{t.count}</span>
              </a>
            </li>
          {/each}
        </ul>
      {/if}
    </nav>
  {/snippet}

  {#snippet tools()}
    <ProjectNav current="explore" {search} />
    <div class="tools stack tight" data-sveltekit-noscroll data-sveltekit-keepfocus>
      <form class="find" method="GET" action={ROUTE} role="search" onsubmit={onSubmit}>
        {#each ['subject', 'strand', 'ks', 'year', 'statutory', 'tier'] as const as key (key)}
          {#if f[key]}<input type="hidden" name={key} value={f[key]} />{/if}
        {/each}
        <label class="find-label">
          <span class="field-label">Search</span>
          <input
            class="text-input"
            type="search"
            name="q"
            value={f.q}
            oninput={onQuery}
            placeholder="photosynthesis, fractions, democracy…"
            aria-label="Search statements, sub-statements and examples"
          />
        </label>
      </form>

      <div class="filters">
        <div class="filter">
          <span class="field-label">Key stage</span>
          <div class="chips">
            <a class="chip sm" href={href({ ks: null, year: null })} aria-current={!f.ks && !f.year ? 'page' : undefined}>Any</a>
            {#each data.keyStages as k (k.id)}
              <a class="chip sm" href={href({ ks: k.id })} aria-current={f.ks === k.id ? 'page' : undefined} title="{k.name}, ages {k.ages[0]} to {k.ages[1]}">
                KS{k.id.slice(2)} <span class="n">{data.counts.ks[k.id] ?? 0}</span>
              </a>
            {/each}
          </div>
        </div>

        {#if yearsShown.length}
          <div class="filter">
            <span class="field-label">Year</span>
            <div class="chips">
              {#each yearsShown as y (y.id)}
                <a class="chip sm" href={href({ year: y.id })} aria-current={f.year === y.id ? 'page' : undefined}>
                  Y{y.id.slice(1)} <span class="n">{data.counts.year[y.id]}</span>
                </a>
              {/each}
            </div>
          </div>
        {/if}

        {#if !data.allStatutory}
        <div class="filter">
          <span class="field-label">Status</span>
          <div class="chips">
            <a class="chip sm" href={href({ statutory: null })} aria-current={!f.statutory ? 'page' : undefined}>Any</a>
            <a class="chip sm" href={href({ statutory: 'statutory' })} aria-current={f.statutory === 'statutory' ? 'page' : undefined}>
              Statutory <span class="n">{data.counts.statutory.statutory}</span>
            </a>
            <a class="chip sm" href={href({ statutory: 'non-statutory' })} aria-current={f.statutory === 'non-statutory' ? 'page' : undefined}>
              Non-statutory <span class="n">{data.counts.statutory['non-statutory']}</span>
            </a>
          </div>
        </div>
        {/if}

        <div class="filter">
          <span class="field-label">Pupils</span>
          <div class="chips">
            <a class="chip sm" href={href({ tier: null })} aria-current={!f.tier ? 'page' : undefined}>Any</a>
            <a class="chip sm" href={href({ tier: 'all' })} aria-current={f.tier === 'all' ? 'page' : undefined}>
              All pupils <span class="n">{data.counts.tier.all}</span>
            </a>
            <a class="chip sm" href={href({ tier: 'higher' })} aria-current={f.tier === 'higher' ? 'page' : undefined}>
              Higher-attaining <span class="n">{data.counts.tier.higher}</span>
            </a>
          </div>
        </div>
      </div>

      <div class="actions">
        {#if filtered}<a class="btn sm" href={ROUTE}>Clear all</a>{/if}
        {#if data.subject}<a class="btn sm" href="{ROUTE}/progression{search}">See progression</a>{/if}
        <a class="cta sm" href={exportHref('csv')} download>Download CSV</a>
        <a class="btn sm" href={exportHref('json')} download>JSON</a>
      </div>
    </div>
  {/snippet}

  {#snippet aside()}
    <section class="band tight" aria-label="About the data">
      <div class="inner">
        <Provenance release={data.release} id="about-the-data" allStatutory={data.allStatutory} />
      </div>
    </section>
  {/snippet}

  {#if data.overview}
    <section class="band" aria-labelledby="subjects-title">
      <div class="inner">
        <SectionHead kicker="Start here" title={['Seventeen subjects.']} id="subjects-title"
          strap="Choose a subject to read its statements strand by strand, or search across the whole curriculum." />
        <div class="sr-grid" data-kind="tiles">
          {#each data.overview as s (s.id)}
            <article class="card plain">
              <div class="card-head"><p class="card-kicker">{s.group === s.name ? 'Subject' : s.group}</p></div>
              <a class="card-title" href={href({ subject: s.id })}>{s.name}</a>
              <p class="card-body sm">{s.statements} statements across {s.strands} strand{s.strands === 1 ? '' : 's'}{s.byYear ? ', some given by year' : ''}.</p>
              <div class="card-meta">
                {#each s.ks as k (k)}<span class="pill">KS{k.slice(2)}</span>{/each}
              </div>
            </article>
          {/each}
        </div>
      </div>
    </section>
  {:else}
    {#if data.subject && !f.strand && !f.q}
      <section class="band tight" aria-labelledby="subject-title">
        <div class="inner stack">
          <SectionHead kicker={data.subject.group === data.subject.name ? 'Subject' : data.subject.group} title={[data.subject.name]} id="subject-title" />
          {#if data.subject.rationale}<p class="lede">{data.subject.rationale}</p>{/if}
          {#if data.subject.aims.length}
            <details class="more">
              <summary>Aims <span class="dim">({data.subject.aims.length})</span></summary>
              <ol class="aims">{#each data.subject.aims as aim, i (i)}<li>{aim}</li>{/each}</ol>
            </details>
          {/if}
          {#if data.subject.keyStages.some((k) => k.summary)}
            <details class="more">
              <summary>Each key stage in brief</summary>
              <dl class="ks-brief">
                {#each data.subject.keyStages.filter((k) => k.summary) as k (k.ks)}
                  <div><dt>{ksName.get(k.ks)}</dt><dd>{k.summary}</dd></div>
                {/each}
              </dl>
            </details>
          {/if}
          {#if data.subject.practice}
            <details class="more">
              <summary>{data.subject.practice.name}</summary>
              <p>{data.subject.practice.description}</p>
              {#each data.subject.practice.practices as p (p.name)}
                <p class="kicker">{p.name}</p>
                <ul class="aims">{#each p.statements as s, i (i)}<li><strong>{s.name}</strong>{#if s.description} {s.description}{/if}</li>{/each}</ul>
              {/each}
            </details>
          {/if}
        </div>
      </section>
    {/if}

    <section class="band" aria-labelledby="results-title" aria-busy={updating}>
      <div class="inner">
        <SectionHead kicker={scopeLabel} title={[f.q ? `Matching “${f.q}”` : 'Content statements']} id="results-title" />
        <p class="status" role="status">
          {updating ? 'Updating…' : `${data.total.toLocaleString('en-GB')} statement${data.total === 1 ? '' : 's'}`}{#if data.truncated} · showing the first {data.groups.reduce((n, g) => n + g.statements.length, 0)}{/if}
        </p>

        {#if data.total === 0}
          <div class="empty">
            <p class="kicker">Nothing here</p>
            <p>No statement matches these filters{f.year ? '. Most subjects are given by key stage, not by year' : ''}.</p>
            <a class="cta" href={ROUTE}>Clear the filters</a>
          </div>
        {:else}
          {#each data.groups as g (g.key)}
            <section class="group" aria-label="{g.strand.name}{g.subStrand ? `, ${g.subStrand.name}` : ''}">
              <h3 class="group-title">
                {#if !data.subject && g.subject}<span class="dim">{data.subjects.find((s) => s.id === g.subject)?.name} ·</span>{/if}
                <a class="link" href={href({ subject: data.subject?.id ?? g.subject, strand: g.strand.id })}>{g.strand.name}</a>
                {#if g.subStrand}<span class="dim">›</span> {g.subStrand.name}{/if}
              </h3>
              {#if g.stem}<p class="stem">{g.stem}…</p>{/if}
              <ol class="statements">
                {#each g.statements as st (st.id)}<StatementItem {st} />{/each}
              </ol>
            </section>
          {/each}
          {#if data.truncated}
            <p class="more-row"><a class="btn" href="{ROUTE}{search ? `${search}&` : '?'}all=1">Show all {data.total.toLocaleString('en-GB')}</a></p>
          {/if}
        {/if}
      </div>
    </section>
  {/if}
</PageFrame>

<style>
  .rail {
    display: grid;
    gap: 8px;
  }
  .rail-k2 {
    margin-top: 16px;
  }
  .rail-list {
    list-style: none;
    margin: 0;
    padding: 0;
    display: grid;
  }
  .rail-list a {
    display: flex;
    justify-content: space-between;
    gap: 8px;
    padding: 6px 8px;
    color: var(--text-primary);
    text-decoration: none;
    border-left: 2px solid transparent;
  }
  .rail-list a:hover {
    background: var(--surface-sunken);
  }
  .rail-list a[aria-current='page'] {
    background: var(--text-primary);
    color: var(--bg);
  }
  .rail-list a.none {
    color: var(--text-ghost);
  }
  .rail-n {
    font-family: var(--font-mono);
    font-size: var(--fs-label-xs);
    color: inherit;
    opacity: 0.7;
  }
  .find-label {
    display: grid;
    gap: 6px;
  }
  .filters {
    display: flex;
    flex-wrap: wrap;
    gap: 12px 24px;
  }
  .filter {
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
  .status {
    font-family: var(--font-mono);
    font-size: var(--fs-label);
    color: var(--text-muted);
    margin: 0 0 8px;
  }
  .group {
    margin-top: 28px;
  }
  .group-title {
    font-family: var(--font-body);
    font-size: var(--fs-body-lg);
    font-weight: 700;
    margin: 0;
  }
  .stem {
    margin: 4px 0 6px;
    color: var(--text-muted);
    font-style: italic;
  }
  .statements {
    list-style: none;
    margin: 0;
    padding: 0;
  }
  .more summary {
    cursor: pointer;
    font-family: var(--font-mono);
    font-size: var(--fs-label);
    text-transform: uppercase;
    letter-spacing: 0.06em;
  }
  .aims {
    margin: 8px 0 0;
    padding-left: 1.4em;
    display: grid;
    gap: 6px;
  }
  .ks-brief {
    display: grid;
    gap: 10px;
    margin: 8px 0 0;
  }
  .ks-brief dt {
    font-weight: 700;
  }
  .ks-brief dd {
    margin: 2px 0 0;
  }
  .more-row {
    margin-top: 24px;
  }
</style>
