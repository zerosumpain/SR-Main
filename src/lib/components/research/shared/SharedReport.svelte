<script lang="ts">
  import Cited from '$lib/components/research/run/Cited.svelte';
  import type { PublicReport } from './public-report';

  let { report }: { report: PublicReport } = $props();

  const day = (iso: string) => new Intl.DateTimeFormat('en-GB', { timeZone: 'Europe/London', day: 'numeric', month: 'long', year: 'numeric' }).format(new Date(iso));

  const contents = $derived([
    { id: 'answer', label: 'The answer' },
    ...report.sections.map((s, i) => ({ id: `section-${i}`, label: s.title })),
    ...report.tables.map((t, i) => ({ id: `table-${i}`, label: t.title })),
    ...(report.disputes.length ? [{ id: 'disagree', label: 'Where sources disagree' }] : []),
    ...(report.sources.length ? [{ id: 'sources', label: 'Sources' }] : []),
  ]);

  function openSource(number: number) {
    const entry = document.getElementById(`source-${number}`);
    entry?.focus({ preventScroll: true });
    entry?.scrollIntoView({ block: 'start' });
  }
</script>

<div class="pair sr-grid" data-kind="split" data-ratio="aside">
  <article class="col">
    {#if report.note}<p class="box">{report.note}</p>{/if}

    <section id="answer">
      <h2>The answer</h2>
      {#if report.summary || report.answer}
        {#if report.summary}
          <div class:big={!!report.answer}><Cited text={report.summary} sources={report.sources} onSource={openSource} /></div>
        {/if}
        {#if report.answer}<div class="part"><Cited text={report.answer} sources={report.sources} onSource={openSource} /></div>{/if}
      {:else}
        <p class="box">No answer has been written yet. It will appear here.</p>
      {/if}
    </section>

    {#each report.sections as s, i (s.key)}
      <section id="section-{i}">
        <h2>{s.title}</h2>
        <Cited text={s.markdown} sources={report.sources} onSource={openSource} />
      </section>
    {/each}

    {#each report.tables as table, t (t)}
      <section id="table-{t}">
        <h2>{table.title}</h2>
        <!-- svelte-ignore a11y_no_noninteractive_tabindex -->
        <div class="scroll" tabindex="0" role="region" aria-label={table.title}>
          <table>
            <thead><tr>{#each table.columns as c, i (i)}<th scope="col">{c}</th>{/each}</tr></thead>
            <tbody>
              {#each table.rows as row, r (r)}
                <tr>{#each row as cell, i (i)}<td><Cited inline text={cell} sources={report.sources} onSource={openSource} /></td>{/each}</tr>
              {/each}
            </tbody>
          </table>
        </div>
      </section>
    {/each}

    {#if report.disputes.length}
      <section id="disagree">
        <h2>Where sources disagree</h2>
        <ul class="rows">
          {#each report.disputes as d, i (i)}<li><Cited inline text={d} sources={report.sources} onSource={openSource} /></li>{/each}
        </ul>
      </section>
    {/if}

    {#if report.sources.length}
      <section id="sources">
        <h2>Sources</h2>
        <ol class="rows">
          {#each report.sources as s (s.number)}
            <li id="source-{s.number}" tabindex="-1">
              <span class="num">{s.number}</span>
              <div>
                <a href={s.url} target="_blank" rel="noopener noreferrer nofollow">{s.title}</a>
                {#if s.publisher || s.publishedAt}
                  <p class="from">{[s.publisher, s.publishedAt ? day(s.publishedAt) : null].filter(Boolean).join(', ')}</p>
                {/if}
                {#each s.quotes as q, i (i)}<blockquote>“{q}”</blockquote>{/each}
              </div>
            </li>
          {/each}
        </ol>
      </section>
    {/if}
  </article>

  <aside>
    <nav aria-label="In this report">
      <h2>In this report</h2>
      <ul>
        {#each contents as c (c.id)}<li><a href="#{c.id}">{c.label}</a></li>{/each}
      </ul>
    </nav>
  </aside>
</div>

<style>
  .pair { --split-aside: 280px; gap: 36px; align-items: start; }
  .col, aside { min-width: 0; overflow-wrap: anywhere; }
  section { scroll-margin-top: calc(var(--site-nav-height, 48px) + 16px); }
  section + section { margin-top: 40px; }
  h2 { margin: 0 0 14px; font-family: var(--font-display); font-weight: var(--font-display-weight); font-size: var(--fs-num-md); letter-spacing: -0.04em; line-height: var(--lh-title); }
  p { margin: 0; font-size: var(--fs-body-sm); line-height: 1.5; }
  .big :global(.md) { font-size: var(--fs-body-lg); line-height: 1.45; }
  .part { margin-top: 20px; }
  .box { margin-bottom: 20px; padding: 14px 16px; border: 1px solid var(--line-strong); border-radius: var(--radius-card); }
  ul, ol { margin: 0; padding: 0; list-style: none; }
  .rows > li { padding: 12px 0; border-top: 1px solid var(--line-hair); font-size: var(--fs-body-sm); line-height: 1.5; scroll-margin-top: calc(var(--site-nav-height, 48px) + 16px); }
  ol > li { display: grid; grid-template-columns: 32px minmax(0, 1fr); gap: 12px; }
  .rows > li:focus { outline: 2px solid var(--accent); outline-offset: 2px; }
  .num { font-family: var(--font-mono); font-size: var(--fs-label); color: var(--accent-text); padding-top: 12px; }
  a { display: flex; align-items: center; min-height: 44px; color: var(--text-primary); font-weight: 600; text-underline-offset: 3px; }
  a:focus-visible { outline: 2px solid var(--accent); outline-offset: 2px; }
  .from { color: var(--text-secondary); }
  blockquote { margin: 8px 0 0; padding-left: 12px; border-left: 3px solid var(--line-strong); }
  .scroll { overflow-x: auto; }
  table { width: 100%; border-collapse: collapse; font-size: var(--fs-body-sm); }
  th, td { min-width: 120px; padding: 8px 10px; border: 1px solid var(--line-strong); text-align: left; vertical-align: top; }
  aside { position: sticky; top: calc(var(--site-nav-height, 48px) + 16px); max-height: calc(100dvh - var(--site-nav-height, 48px) - 32px); overflow-y: auto; }
  aside h2 { font-size: var(--fs-body-lg); }
  aside li { border-top: 1px solid var(--line-hair); font-size: var(--fs-body-sm); }
  aside a { font-weight: 400; }
  @media (max-width: 980px) {
    .pair { grid-template-columns: minmax(0, 1fr); }
    /* On a phone the report comes first and needs no list of its parts above it. */
    aside { display: none; }
  }
</style>
