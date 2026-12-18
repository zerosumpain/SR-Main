<script lang="ts">
  // One content statement: the statement read as the programme of study reads
  // it (stem + connector + text), its sub-statements, examples and guidance,
  // and — beside it — where it sits, its status and how to cite it.
  import PageFrame from '$lib/components/sr/PageFrame.svelte';
  import TitleBand from '$lib/components/sr/TitleBand.svelte';
  import SectionHead from '$lib/components/sr/SectionHead.svelte';
  import { filterSearch, EMPTY_FILTERS, ROUTE } from '$lib/curriculum/query';
  import ProjectNav from '../../components/ProjectNav.svelte';
  import Provenance from '../../components/Provenance.svelte';
  import type { PageData } from './$types';

  let { data }: { data: PageData } = $props();

  const st = $derived(data.statement);
  const subject = $derived(data.subjectList[0]);
  const explore = (change: Partial<typeof EMPTY_FILTERS>) => `${ROUTE}${filterSearch({ ...EMPTY_FILTERS, subject: subject?.id ?? null }, change)}`;
  const ksName = $derived(new Map(data.keyStages.map((k) => [k.id, k.name])));
  const yearName = $derived(new Map(data.years.map((y) => [y.id, y.name])));
  const LANG = { fr: 'French', es: 'Spanish', de: 'German' } as const;
  const TYPE_LABEL = { phoneme: 'Phoneme', word_list: 'Word list' } as const;

  const citation = $derived(
    `“${st.text}”. ${data.subjectList.map((s) => s.name).join(', ')}, ${data.strand.name}${data.subStrand ? `, ${data.subStrand.name}` : ''}. ` +
      `Draft national curriculum in England (2028), dataset release ${data.release.version}. ${data.uri}. ${data.release.attribution}`,
  );

  let copied = $state(false);
  async function copyCitation() {
    await navigator.clipboard.writeText(citation);
    copied = true;
    setTimeout(() => (copied = false), 2000);
  }

  const short = (t: string) => (t.length > 80 ? `${t.slice(0, 78)}…` : t);
</script>

<svelte:head>
  <title>{short(st.text)} · National Curriculum Explorer — Strange Ramblings</title>
  <meta name="description" content="{data.subjectList.map((s) => s.name).join(', ')} · {data.strand.name}: {short(st.text)}" />
</svelte:head>

<PageFrame
  type="workbench"
  path="/projects/national-curriculum/statement"
  footer={['strangeramblings.com/projects/national-curriculum', `Dataset release ${data.release.tag}`, data.release.attribution]}
>
  {#snippet head()}
    <TitleBand
      kicker="{data.subjectList.map((s) => s.name).join(' · ')} · {data.strand.name}"
      title={[data.subStrand?.name ?? data.strand.name]}
      strap="Content statement {data.position.at} of {data.position.of} in this {data.subStrand ? 'sub-strand' : 'strand'}, {st.ks.map((k) => ksName.get(k)).join(', ')}."
    />
  {/snippet}

  {#snippet aside()}
    <div class="side stack">
      <div class="stack tight">
        <p class="kicker">Where it sits</p>
        <dl class="facts">
          <div>
            <dt>Subject</dt>
            <dd>{#each data.subjectList as s, i (s.id)}{#if i > 0}, {/if}<a class="link" href="{ROUTE}{filterSearch({ ...EMPTY_FILTERS, subject: s.id })}">{s.name}</a>{/each}</dd>
          </div>
          <div><dt>Strand</dt><dd><a class="link" href={explore({ strand: data.strand.id })}>{data.strand.name}</a></dd></div>
          {#if data.subStrand}<div><dt>Sub-strand</dt><dd>{data.subStrand.name}</dd></div>{/if}
          <div>
            <dt>Key stage</dt>
            <dd>{#each st.ks as k, i (k)}{#if i > 0}, {/if}<a class="link" href={explore({ ks: k })}>{ksName.get(k)}</a>{/each}</dd>
          </div>
          {#if st.years?.length}
            <div>
              <dt>Year</dt>
              <dd>{#each st.years as y, i (y)}{#if i > 0}, {/if}<a class="link" href={explore({ year: y })}>{yearName.get(y)}</a>{/each}</dd>
            </div>
          {/if}
          <div><dt>Status</dt><dd>{data.status.name}<span class="dim block">{data.status.description}</span></dd></div>
          <div><dt>Pupils</dt><dd>{data.tier.name}</dd></div>
          {#if st.type}<div><dt>Type</dt><dd>{TYPE_LABEL[st.type]}</dd></div>{/if}
        </dl>
        <a class="btn sm" href="{ROUTE}/progression{filterSearch({ ...EMPTY_FILTERS, subject: subject?.id ?? null, strand: data.strand.id })}">See this strand’s progression</a>
      </div>

      <div class="stack tight">
        <p class="kicker">Cite it</p>
        <p class="cite">{citation}</p>
        <p class="dim id">{data.uri}</p>
        <div class="actions"><button class="btn sm" type="button" onclick={copyCitation}>{copied ? 'Copied' : 'Copy citation'}</button></div>
      </div>

      <Provenance release={data.release} allStatutory={data.allStatutory} />
    </div>
  {/snippet}

<ProjectNav current="statement" search={filterSearch({ ...EMPTY_FILTERS, subject: subject?.id ?? null })} />

  <section class="band" aria-labelledby="statement-title">
    <div class="inner stack">
      <SectionHead kicker="Content statement" title={['The statement']} id="statement-title" />
      <p class="statement">
        {#if data.stem}<span class="stem">{data.stem}</span>{/if}
        {#if st.connector}<span class="conn">{st.connector}</span>{/if}
        <span class="text">{st.text}</span>
      </p>
      <div class="meta">
        {#each st.ks as k (k)}<span class="pill">{ksName.get(k)}</span>{/each}
        {#each st.years ?? [] as y (y)}<span class="pill t-quiet">{yearName.get(y)}</span>{/each}
        {#if !data.statutory}<span class="tag t-watch">Non-statutory</span>{/if}
        {#if st.tier === 'higher'}<span class="tag accent">Higher-attaining pupils</span>{/if}
      </div>

      {#if st.graphemes}
        <dl class="facts">
          {#each Object.entries(st.graphemes) as [lang, g] (lang)}
            <div><dt>{LANG[lang as keyof typeof LANG]} graphemes</dt><dd>{g}</dd></div>
          {/each}
        </dl>
      {/if}

      {#if st.subs?.length}
        <div class="stack tight">
          <p class="kicker">Sub-statements · {st.subs.length}</p>
          <ol class="subs">
            {#each st.subs as sub, i (i)}
              <li>
                <p>
                  {#if sub.connector}<span class="conn">{sub.connector}</span>{/if}{sub.text}
                  {#if sub.tier === 'higher'}<span class="tag accent">Higher-attaining</span>{/if}
                  {#if sub.status && sub.status.startsWith('non')}<span class="tag t-watch">Non-statutory</span>{/if}
                </p>
                {#if sub.translations}
                  <p class="dim">{Object.entries(sub.translations).map(([l, t]) => `${LANG[l as keyof typeof LANG]}: ${t}`).join(' · ')}</p>
                {/if}
                {#each sub.examples ?? [] as ex, j (j)}<p class="ex"><span class="field-label">Example</span> {ex.text}</p>{/each}
                {#each sub.guidance ?? [] as gd, j (j)}<p class="gd"><span class="field-label">Guidance</span> {gd}</p>{/each}
              </li>
            {/each}
          </ol>
        </div>
      {/if}

      {#if st.examples?.length}
        <div class="stack tight">
          <p class="kicker">Examples · {st.examples.length}</p>
          {#each st.examples as ex, i (i)}<p class="ex">{ex.text}{#if ex.lang} <span class="dim">({LANG[ex.lang]})</span>{/if}</p>{/each}
        </div>
      {/if}

      {#if st.guidance?.length}
        <div class="stack tight">
          <p class="kicker">Supporting guidance · {st.guidance.length}</p>
          {#each st.guidance as gd, i (i)}<p class="gd">{gd}</p>{/each}
        </div>
      {/if}

      {#if data.selection}
        <div class="stack tight">
          <p class="kicker">{data.selection.name}</p>
          <p class="gd">{data.selection.description}</p>
        </div>
      {/if}

      {#if data.subStrand?.description || data.strand.description}
        <div class="stack tight">
          <p class="kicker">About the {data.subStrand?.description ? 'sub-strand' : 'strand'}</p>
          <p>{data.subStrand?.description ?? data.strand.description}</p>
        </div>
      {/if}

      <nav class="pager" aria-label="Neighbouring statements">
        {#if data.prev}<a class="btn" href="{ROUTE}/statement/{data.prev.id}" rel="prev">← {short(data.prev.text)}</a>{:else}<span></span>{/if}
        {#if data.next}<a class="btn" href="{ROUTE}/statement/{data.next.id}" rel="next">{short(data.next.text)} →</a>{/if}
      </nav>
    </div>
  </section>
</PageFrame>

<style>
  .statement {
    font-family: var(--font-body);
    font-size: var(--fs-body-lg);
    line-height: 1.45;
    margin: 0;
  }
  .statement .stem {
    color: var(--text-muted);
  }
  .statement .stem::after {
    content: ' … ';
  }
  .conn {
    font-family: var(--font-mono);
    font-size: var(--fs-label);
    color: var(--text-muted);
    margin-right: 6px;
  }
  .statement .text {
    font-weight: 600;
  }
  .meta {
    display: flex;
    flex-wrap: wrap;
    gap: 6px;
  }
  .subs {
    margin: 0;
    padding-left: 1.4em;
    display: grid;
    gap: 10px;
  }
  .subs p {
    margin: 0;
  }
  .ex,
  .gd {
    margin: 4px 0 0;
    padding-left: 12px;
    border-left: 2px solid var(--line);
    white-space: pre-line;
  }
  .ex .field-label,
  .gd .field-label {
    margin-right: 6px;
  }
  .facts {
    display: grid;
    gap: 8px;
    margin: 0;
  }
  .facts dt {
    font-family: var(--font-mono);
    font-size: var(--fs-label-xs);
    text-transform: uppercase;
    letter-spacing: 0.06em;
    color: var(--text-muted);
  }
  .facts dd {
    margin: 2px 0 0;
  }
  .block {
    display: block;
    font-size: var(--fs-body-sm);
  }
  .cite {
    margin: 0;
    font-size: var(--fs-body-sm);
  }
  .id {
    font-family: var(--font-mono);
    font-size: var(--fs-label-xs);
    overflow-wrap: anywhere;
    margin: 0;
  }
  .pager {
    display: flex;
    justify-content: space-between;
    flex-wrap: wrap;
    gap: 12px;
    margin-top: 16px;
  }
</style>
