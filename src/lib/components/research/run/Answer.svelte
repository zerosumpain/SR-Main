<script lang="ts">
  // The answer first: two or three sentences, then the whole of it, what is
  // disputed, what is still open and the findings it rests on.
  import { tick } from 'svelte';
  import { goto } from '$app/navigation';
  import AskJkaiPanel from '$lib/components/research/AskJkaiPanel.svelte';
  import Cited from './Cited.svelte';
  import { dated, duration, numbersOf, standingCounts, standingLabel } from '$lib/research/words/run';
  import { lookInto, send } from './send';
  import type { ViewProps } from './view';

  let { run, owner, go, refresh, openSource, page, live }: ViewProps = $props();

  const report = $derived(run.report);
  const going = $derived(run.status === 'working' || run.status === 'draft');
  /** A quick run's answer arrives word by word before it is stored. */
  const streamed = $derived(run.engine === 'classic' && going ? (live?.summary ?? '') : '');
  const summary = $derived(streamed || report?.summary || '');
  const body = $derived(streamed || report?.answer === report?.summary ? '' : (report?.answer ?? ''));
  const cite = $derived(run.sources);

  const findings = $derived(run.findings.filter((f) => !f.isCounter));
  const shown = $derived(findings.filter((f) => !f.dismissed));
  const dismissed = $derived(findings.filter((f) => f.dismissed));
  const byId = $derived(new Map(run.findings.map((f) => [f.id, f])));
  const sure = $derived(standingCounts(run.findings));
  const most = $derived(Math.max(1, ...sure.map((s) => s.n)));
  const timeline = $derived(dated(run.findings));
  const open = $derived([...(report?.openQuestions ?? []), ...(page?.older.hypotheses ?? [])]);
  const top = $derived(run.connections.slice(0, 3));

  let listed = $state(10);
  const listedFindings = $derived(shown.slice(0, listed));

  // A link from "What's new" may point past the ones shown.
  export function reveal(anchor: string) {
    const i = shown.findIndex((f) => `f-${f.id}` === anchor);
    if (i >= listed) listed = i + 1;
  }

  let busy = $state('');
  let failed = $state<{ key: string; text: string } | null>(null);
  let added = $state<{ key: string; text: string } | null>(null);

  async function follow(key: string, question: string) {
    busy = key;
    failed = added = null;
    const sent = await lookInto(run, question);
    if (!sent.ok) failed = { key, text: sent.error };
    else if (sent.href) await goto(sent.href);
    else {
      added = { key, text: sent.said ?? '' };
      await refresh();
    }
    busy = '';
  }

  let found = $state<HTMLElement | null>(null);
  async function setFinding(id: string, action: 'dismiss' | 'restore') {
    const at = listedFindings.findIndex((f) => f.id === id);
    busy = id;
    failed = null;
    const sent = await send(`/api/research/${run.id}/facts/${id}`, 'PATCH', { action });
    if (sent.ok) await refresh();
    else failed = { key: id, text: sent.error };
    busy = '';
    if (!sent.ok) return;
    // Its row has gone from under the reader: on to the next one, or to where this one now is.
    if (action === 'restore') reveal(`f-${id}`);
    await tick();
    const next = listedFindings[Math.min(at, listedFindings.length - 1)];
    const target =
      action === 'restore' ? document.getElementById(`f-${id}`)
      : next ? document.querySelector<HTMLElement>(`#f-${CSS.escape(next.id)} .foot button`)
      : found?.querySelector<HTMLElement>('summary');
    target?.focus();
  }

  const eventDay = (iso: string) => new Date(iso).toLocaleDateString('en-GB', { timeZone: 'UTC', day: 'numeric', month: 'long', year: 'numeric' });
  const KIND: Record<string, string> = { research: 'Research', trip: 'Trip', blog: 'Blog post', project: 'Project', news: 'Saved story', file: 'File in Drive', page: 'Page' };
  const askContext = $derived({
    sessionId: run.id,
    topic: run.topic,
    topEntities: page?.topEntities ?? [],
    report: {
      knowledge_gaps: (report?.openQuestions ?? []).map((gap) => ({ gap })),
      hypotheses: (page?.older.hypotheses ?? []).map((hypothesis) => ({ hypothesis })),
      contradictions_map: [...(page?.older.contradictions ?? []), ...(report?.disputes ?? []).map((d) => d.headline)].map((tension) => ({ tension })),
      suggested_followups: (page?.older.followups ?? []).map((question) => ({ question })),
    },
  });
</script>

{#snippet marks(numbers: number[])}<Cited inline text={numbers.map((n) => `[${n}]`).join('')} sources={cite} onSource={openSource} />{/snippet}
{#snippet cites(f: Parameters<typeof numbersOf>[0])}
  {@const n = numbersOf(f)}
  {#if n.backing.length}{@render marks(n.backing)}{/if}
  {#if n.against.length}<span class="against">Against: {@render marks(n.against)}</span>{/if}
{/snippet}

<h2 tabindex="-1">Answer</h2>
<div class="pair sr-grid" data-kind="split" data-ratio="aside">
  <div class="col">
    {#if run.parent}<p class="quiet from">Follows on from <a href="/research/{run.parent.id}">{run.parent.topic}</a></p>{/if}
    {#if run.error}<p class="box" class:bad={run.status === 'failed'}>{run.error}</p>{/if}
    {#if run.engine === 'classic' && going}
      <p class="quiet" role="status">
        Working on it{live?.sources ? `, ${live.sources} pages found` : ''}.
        {#if page?.budgetMs}It takes up to {duration(page.budgetMs)}.{/if}
      </p>
    {/if}
    {#if run.depth === 'instant' && run.engine === 'classic' && !going}
      <p class="box">
        {#if !page?.grounded}Answered from what the model already knew, with no search. Check any date, figure or web address in it.
        {:else if run.counts.sources}It searched the web while answering. The pages it read are under Sources.
        {:else}It was allowed to search but cited nothing, so treat this as unchecked.{/if}
      </p>
    {/if}

    {#if summary}
      <div class:big={!!body}><Cited text={summary} sources={cite} onSource={openSource} /></div>
      {#if body}<div class="part"><Cited text={body} sources={cite} onSource={openSource} /></div>{/if}
    {:else}
      <div class="empty">
        {#if going}<p>The answer is written after the reading. Pages and findings show here as they arrive.</p>
        {:else if run.status === 'paused'}<p>Paused before an answer was written. Resume it to carry on.</p>
        {:else}<p>No answer was written for this run.</p>{/if}
        <button type="button" class="btn" onclick={() => go('sources')}>See the pages it has found</button>
      </div>
    {/if}

    {#each report?.sections ?? [] as s (s.key)}
      {#if s.markdown}
        <section>
          <h3>{s.title}</h3>
          <Cited text={s.markdown} sources={cite} onSource={openSource} />
        </section>
      {/if}
    {/each}

    {#each report?.tables ?? [] as table, t (t)}
      <section>
        <h3>{table.title}</h3>
        <!-- svelte-ignore a11y_no_noninteractive_tabindex -->
        <div class="scroll" tabindex="0" role="region" aria-label={table.title}>
          <table>
            <thead><tr>{#each table.columns as c, i (i)}<th scope="col">{c}</th>{/each}</tr></thead>
            <tbody>
              {#each table.rows as row, r (r)}
                <tr>{#each row as cell, i (i)}<td><Cited inline text={cell} sources={cite} onSource={openSource} /></td>{/each}</tr>
              {/each}
            </tbody>
          </table>
        </div>
      </section>
    {/each}

    {#if report?.disputes.length || page?.older.contradictions.length}
      <section>
        <h3>Where sources disagree</h3>
        <ul class="rows">
          {#each report?.disputes ?? [] as d, i (i)}
            <li>
              <strong>{d.headline}</strong>
              <ul>
                {#each d.factIds.map((id) => byId.get(id)).filter((f) => !!f) as f (f.id)}
                  <li>{f.content} {@render cites(f)}</li>
                {/each}
              </ul>
            </li>
          {/each}
          {#each page?.older.contradictions ?? [] as c, i (i)}<li>{c}</li>{/each}
        </ul>
      </section>
    {/if}

    {#if report?.wouldChange.length}
      <section>
        <h3>What would change the answer</h3>
        <ul class="rows">{#each report.wouldChange as w, i (i)}<li><Cited inline text={w} sources={cite} onSource={openSource} /></li>{/each}</ul>
      </section>
    {/if}

    {#if open.length && !going}
      <section>
        <h3>Still open</h3>
        <ul class="rows">
          {#each open as q, i (i)}
            <li class="ask">
              <Cited inline text={q} sources={cite} onSource={openSource} />
              {#if page?.canWrite}
                <button type="button" class="btn" disabled={!!busy} onclick={() => follow(`q${i}`, q)}>{busy === `q${i}` ? 'Sending' : 'Look into this'}<span class="sr-only">: {q}</span></button>
              {/if}
              {#if added?.key === `q${i}`}<span class="quiet" role="status">{added.text}</span>{/if}
              {#if failed?.key === `q${i}`}<span class="err" role="alert">{failed.text}</span>{/if}
            </li>
          {/each}
        </ul>
      </section>
    {/if}

    {#if timeline.length > 1}
      <section>
        <h3>What happened when</h3>
        <ul class="rows">
          {#each timeline as f (f.id)}<li><span class="when">{eventDay(f.eventDate!)}</span><span>{f.content} {@render cites(f)}</span></li>{/each}
        </ul>
      </section>
    {/if}

    {#if findings.length}
      <section bind:this={found}>
        <h3>Findings</h3>
        <ul class="rows">
          {#each listedFindings as f (f.id)}
            <li id="f-{f.id}" tabindex="-1">
              <span>{f.content} {@render cites(f)}</span>
              <span class="foot">
                {#if standingLabel(f.standing)}<span class="tagline" class:warn={f.standing === 'disputed' || f.standing === 'contradicted'}>{standingLabel(f.standing)}</span>{/if}
                {#if page?.canWrite}<button type="button" class="link" disabled={!!busy} onclick={() => setFinding(f.id, 'dismiss')}>Dismiss<span class="sr-only">: {f.content}</span></button>{/if}
              </span>
              {#if failed?.key === f.id}<span class="err" role="alert">{failed.text}</span>{/if}
            </li>
          {/each}
        </ul>
        {#if shown.length > listed}<button type="button" class="btn" onclick={() => (listed += 20)}>Show {Math.min(20, shown.length - listed)} more</button>{/if}
        {#if dismissed.length}
          <details>
            <summary>Dismissed ({dismissed.length})</summary>
            <ul class="rows">
              {#each dismissed as f (f.id)}
                <li>
                  <span>{f.content}</span>
                  {#if page?.canWrite}<button type="button" class="link" disabled={!!busy} onclick={() => setFinding(f.id, 'restore')}>Bring back<span class="sr-only">: {f.content}</span></button>{/if}
                  {#if failed?.key === f.id}<span class="err" role="alert">{failed.text}</span>{/if}
                </li>
              {/each}
            </ul>
          </details>
        {/if}
      </section>
    {/if}
  </div>

  <aside>
    <div class="card">
      <h3>How sure</h3>
      {#if sure.length}
        <ul class="bars">
          {#each sure as s (s.id)}
            <li><span>{s.label}</span><span class="num">{s.n}</span><i aria-hidden="true" style:width="{(s.n / most) * 100}%"></i></li>
          {/each}
        </ul>
      {:else}
        <p class="quiet">{going ? 'Counted once findings are compared.' : 'This run did not compare its sources finding by finding.'}</p>
      {/if}
      {#if report?.cited && report.cited.sentences}<p class="quiet">{report.cited.cited} of the {report.cited.sentences} facts the answer states name a source.</p>{/if}
    </div>
    <div class="card">
      <h3>Connected to</h3>
      {#if top.length}
        <ul class="tied">
          {#each top as c (c.id)}
            <li>
              <span class="when">{KIND[c.toKind] ?? 'Page'}</span>
              {#if c.href}<a href={c.href} data-sveltekit-reload={c.toKind === 'research' ? undefined : true}>{c.title}</a>{:else}<strong>{c.title}</strong>{/if}
              <span class="quiet">{c.reason}</span>
            </li>
          {/each}
        </ul>
      {:else}
        <p class="quiet">Other research and pages of yours that tie to this show here.</p>
      {/if}
      <button type="button" class="btn" onclick={() => go('connections')}>See all connections</button>
    </div>
    {#if owner && page?.ownRun && !going}<AskJkaiPanel context={askContext} />{/if}
  </aside>
</div>

<style>
  h2 { margin: 0 0 16px; font-family: var(--font-display); font-weight: var(--font-display-weight); font-size: var(--fs-title-section); letter-spacing: var(--tracking-heading); line-height: var(--lh-title); }
  h2:focus { outline: none; }
  h3 { margin: 0 0 10px; font-family: var(--font-display); font-weight: var(--font-display-weight); font-size: var(--fs-num-md); letter-spacing: -0.04em; }
  .pair { --split-aside: 300px; gap: 32px; align-items: start; }
  .col, aside { min-width: 0; }
  p { margin: 0 0 12px; font-size: var(--fs-body-sm); line-height: 1.5; }
  .big :global(.md) { font-size: var(--fs-body-lg); line-height: 1.45; }
  .part { margin-top: 20px; }
  section { margin-top: 32px; }
  ul { margin: 0; padding: 0; list-style: none; }
  .rows > li { display: flex; flex-direction: column; align-items: flex-start; gap: 4px; padding: 10px 0; border-top: 1px solid var(--line-hair); font-size: var(--fs-body-sm); line-height: 1.5; scroll-margin-top: calc(var(--site-nav-height, 48px) + 20px); }
  .rows > li:focus { outline: 2px solid var(--accent); outline-offset: 2px; }
  .rows ul li { padding: 4px 0 0 12px; border-left: 2px solid var(--line-strong); margin-top: 6px; }
  .foot { display: flex; flex-wrap: wrap; align-items: center; gap: 4px 16px; }
  .tagline { font-family: var(--font-mono); font-size: var(--fs-label-xs); color: var(--text-secondary); }
  .tagline.warn { color: var(--accent-text); }
  .when { font-family: var(--font-mono); font-size: var(--fs-label-xs); color: var(--text-secondary); }
  .quiet { color: var(--text-secondary); }
  .against { white-space: nowrap; font-size: var(--fs-label); color: var(--text-secondary); }
  .box { padding: 12px 16px; border: 1px solid var(--line-strong); border-radius: var(--radius-card); }
  .bad, .err { color: var(--error); }
  .empty { padding: 20px; border: 1px dashed var(--line-strong); border-radius: var(--radius-card); }
  .scroll { overflow-x: auto; }
  table { width: 100%; border-collapse: collapse; font-size: var(--fs-body-sm); }
  th, td { min-width: 120px; padding: 8px 10px; border: 1px solid var(--line-strong); text-align: left; vertical-align: top; }
  .from a { display: inline-flex; align-items: center; min-height: 44px; color: var(--text-primary); text-decoration: underline; text-underline-offset: 3px; }
  .btn { min-height: 44px; }
  .link { min-height: 44px; min-width: 44px; padding: 0; border: 0; background: none; color: var(--text-primary); font: inherit; font-size: var(--fs-body-sm); text-decoration: underline; text-underline-offset: 3px; cursor: pointer; }
  .link:focus-visible, summary:focus-visible, a:focus-visible { outline: 2px solid var(--accent); outline-offset: 2px; }
  summary { min-height: 44px; display: flex; align-items: center; cursor: pointer; font-size: var(--fs-body-sm); }
  aside { display: grid; gap: var(--tile-gap); align-content: start; }
  .card { padding: 16px; border: 1px solid var(--line-strong); border-radius: var(--radius-card); }
  .card > :last-child { margin-bottom: 0; }
  .bars li { display: grid; grid-template-columns: minmax(0, 1fr) auto; gap: 2px 10px; padding: 6px 0; font-size: var(--fs-body-sm); }
  .bars i { grid-column: 1 / -1; height: 8px; min-width: 8px; background: var(--text-primary); }
  .num { font-family: var(--font-mono); font-size: var(--fs-label); }
  .tied li { display: grid; gap: 2px; padding: 8px 0; border-top: 1px solid var(--line-hair); font-size: var(--fs-body-sm); overflow-wrap: anywhere; }
  .tied a { display: flex; align-items: center; min-height: 44px; font-weight: 600; color: var(--text-primary); }
  .tied { margin-bottom: 12px; }
  .sr-only { position: absolute; width: 1px; height: 1px; overflow: hidden; clip-path: inset(50%); white-space: nowrap; }
  @media (max-width: 1100px) {
    .pair { grid-template-columns: minmax(0, 1fr); }
  }
</style>
