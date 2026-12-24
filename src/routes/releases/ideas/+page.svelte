<script lang="ts">
  // IDEAS: what might be done to the site. First whatever is waiting for his
  // answer, from the daily review, a daydream, the doctor or a chat, each the
  // same row it stays all the way to live. Then what the review looked at, and
  // what the month's counting says. No model has a hand in the street or the
  // month. What each one draws is worked out in $lib/site-review/view.
  import CoverBand from '$lib/components/sr/CoverBand.svelte';
  import PageFrame from '$lib/components/sr/PageFrame.svelte';
  import LoadErrorCard from '$lib/components/jkai/daydream/hub/LoadErrorCard.svelte';
  import Outcome from '$lib/components/releases/hub/Outcome.svelte';
  import Rooms from '$lib/components/releases/hub/Rooms.svelte';
  import WorkRow from '$lib/components/releases/hub/WorkRow.svelte';
  import { useAct } from '$lib/components/releases/hub/use-act.svelte';
  import { full, plural } from '$lib/now/maths';
  import { ANSWER_LABEL } from '$lib/site-review/view';
  import Days from './Days.svelte';
  import Month from './Month.svelte';
  import Sheet from './Sheet.svelte';
  import Street from './Street.svelte';
  import type { PageData } from './$types';

  let { data }: { data: PageData } = $props();
  const doing = useAct();

  const waiting = $derived(data.suggested.work);
  const total = $derived(Object.values(data.places).reduce((a, b) => a + b, 0));
  const thought = $derived(data.reviews.days.reduce((n, d) => n + d.through + d.rejected, 0));
  const reached = $derived(data.reviews.days.reduce((n, d) => n + d.through, 0));
  const looked = $derived(data.reviews.days.filter((d) => d.looked !== null).length);
</script>

<svelte:head>
  <title>Ideas · Shipped</title>
  <meta name="robots" content="noindex" />
</svelte:head>

<PageFrame type="report" path="/releases/ideas" footer={['strangeramblings.com/releases/ideas', 'Owner only']}>
  {#snippet head()}
    <CoverBand
      kicker="Shipped, before that"
      title={['Ideas']}
      strap="What might be done to the site, whoever thought of it. Say yes and it joins the queue."
      deck={[
        { label: 'Waiting', value: data.suggested.error ? '—' : full(waiting.length + data.suggested.more), sub: 'for your answer' },
        { label: 'You said yes', value: data.answers ? full(data.answers.yes) : '—', sub: 'to the review, in 30 days' },
        { label: 'You said no', value: data.answers ? full(data.answers.no) : '—', sub: 'to the review, in 30 days' },
      ]}
    />
  {/snippet}
  {#snippet nav()}<Rooms here="ideas" />{/snippet}

  <section class="band" aria-labelledby="waiting">
    <div class="inner">
      <Outcome outcome={doing.outcome} />
      <div class="top-line"><h2 id="waiting">Your answer <span>{waiting.length}</span></h2>{#if data.suggested.more}<p>{full(data.suggested.more)} more behind these</p>{/if}</div>
      {#if data.suggested.error}<LoadErrorCard kicker="The ideas did not load" message={data.suggested.error} />
      {:else if waiting.length}<ul class="list">{#each waiting as work (work.key)}<WorkRow {work} now={data.now} busy={doing.busy} act={doing.act} />{/each}</ul>
      {:else}<p class="none">No idea is waiting. The daily review looks at one page or app each morning. To ask for something yourself, use <a class="link" href="/releases/work">On the way</a>.</p>{/if}
    </div>
  </section>

  <Sheet ground="cream" id="reviewed" title="It looked">
    {#snippet side()}
      {#if data.reviews.ran}
        <p>{reached === 1 ? 'One idea' : `${full(reached)} ideas`} out of {full(thought)} it thought of in {looked === 1 ? 'one review' : `${full(looked)} reviews`} reached you.</p>
      {:else}<p>The first review has not run yet. It runs each morning from five.</p>{/if}
      <p class="soft">It looks at one page or app a day. A second model tries to reject every idea, and only the best survivor reaches you. One you leave for a fortnight goes away.</p>
    {/snippet}
    {#if data.reviews.error}<LoadErrorCard kicker="The reviews did not load" message={data.reviews.error} />
    {:else if data.reviews.ran}
      <div>
        <Days days={data.reviews.days} />
        <ul class="key"><li><i class="k full"></i>An idea that reached you</li><li><i class="k"></i>One that was rejected</li><li><i class="k floor"></i>A day it looked</li></ul>
      </div>
      <details>
        <summary class="btn">Every review, and why ideas were rejected</summary>
        <ul class="log">
          {#each data.reviews.log as r (r.at)}
            <li>
              <h3>{r.title} <span>{r.when}</span></h3>
              {#if r.error}<p>It could not finish. {r.error}</p>{:else if r.nothing}<p>{r.nothing}</p>{/if}
              {#each r.ideas as i (i.title)}<p><strong>{i.title}.</strong> {i.shown ? `This one reached you. ${ANSWER_LABEL(i.answer)}.` : ''} {i.why}</p>{/each}
            </li>
          {/each}
        </ul>
      </details>
    {/if}
  </Sheet>

  <section class="street" data-ground="petrol" aria-labelledby="street">
    <div class="in">
      <div class="top">
        <p class="hero" aria-hidden="true">{total}</p>
        <div class="words">
          <h2 id="street"><span class="sr-only">{total} </span>places on this site, for the last thirty days.</h2>
          <p>{data.places.page + data.places.project} pages and projects, {data.places.integration} services as lamps and {data.places.phone} iPhone {plural(data.places.phone, 'screen')} as phone boxes.</p>
          {#await data.survey then s}
            {#if s.value?.missing.length}<p>Could not be read just now: {s.value.missing.join(', ')}.</p>{/if}
            {#if s.value?.next}<p class="soft">Next to be reviewed: {s.value.next}.</p>{/if}
          {/await}
        </div>
      </div>
      {#await data.survey}
        <p class="wait" aria-live="polite">Counting visits, changes, requests and failures. It takes a few seconds.</p>
      {:then s}
        {#if s.value}<Street street={s.value.street} />
        {:else}<LoadErrorCard kicker="The count did not finish" message={s.error ?? 'It could not be read.'} />{/if}
      {/await}
    </div>
  </section>

  <Sheet ground="ink" id="month" title="The month">
    {#snippet side()}
      <p>What thirty days of counting says about every page and service.</p>
      <p class="soft">Counted, not judged. Trouble is first, then where you spend your time, then what nobody can see.</p>
    {/snippet}
    {#await data.survey}
      <p class="empty-line">Counting.</p>
    {:then s}
      {#if s.value}<Month found={s.value.found} rows={s.value.rows} asks={s.value.asks} missing={s.value.missing} />
      {:else}<LoadErrorCard kicker="The count did not finish" message={s.error ?? 'It could not be read.'} />{/if}
    {/await}
  </Sheet>
</PageFrame>

<style>
  .top-line { display: flex; flex-wrap: wrap; align-items: end; justify-content: space-between; gap: 12px 20px; padding-bottom: 12px; border-bottom: 4px solid var(--text-primary); }
  .top-line p { margin: 0; font-size: var(--fs-body-sm); color: var(--text-secondary); }
  .top-line h2 { margin: 0; font-family: var(--font-display); font-weight: var(--font-display-weight); font-size: var(--fs-title-section); line-height: 0.98; letter-spacing: var(--tracking-title); text-transform: none; }
  .top-line h2 span { color: var(--text-muted); font-variant-numeric: tabular-nums; }
  .list { margin: 0; padding: 0; list-style: none; }
  .none { margin: 16px 0 0; color: var(--text-secondary); }
  .empty-line { margin: 0; font-size: var(--fs-body-lg); }
  .street { padding: clamp(28px, 3.4vw, 56px) var(--gutter) clamp(26px, 2.6vw, 40px); }
  .in { container-type: inline-size; max-width: var(--page-max-wide); margin: 0 auto; display: grid; grid-template-columns: minmax(0, 1fr); gap: 18px; }
  .top { display: flex; align-items: flex-end; gap: 16px clamp(24px, 3.4vw, 52px); }
  .hero { flex: none; margin: 0 0 0 -0.04em; font-family: var(--font-display); font-weight: var(--font-display-weight); font-size: clamp(7rem, 19cqi, 17rem); line-height: 0.76; letter-spacing: -0.05em; }
  .words { flex: 1; min-width: 0; display: grid; gap: 8px; }
  .words h2 { margin: 0; font-family: var(--font-display); font-weight: var(--font-display-weight); font-size: var(--fs-title-section); line-height: 1; letter-spacing: var(--tracking-heading); }
  .words p { margin: 0; font-size: var(--fs-body-lg); line-height: 1.4; }
  .words .soft { font-size: var(--fs-body); color: var(--p-soft); }
  .wait { display: flex; align-items: flex-end; min-height: 300px; margin: 0; padding-bottom: 14px; border-bottom: 6px solid var(--c-deep); font-size: var(--fs-body-lg); }
  .key { list-style: none; display: flex; flex-wrap: wrap; gap: 8px 26px; margin: 16px 0 0; padding: 0; font-size: var(--fs-body-sm); }
  .key li { display: flex; align-items: center; gap: 9px; }
  .k { flex: none; box-sizing: border-box; width: 16px; height: 16px; border: 2px solid var(--p-text); }
  .k.full { background: var(--p-mark); border-color: var(--p-mark); }
  .k.floor { height: 6px; background: var(--p-text); }
  summary { width: fit-content; list-style: none; cursor: pointer; }
  summary::-webkit-details-marker { display: none; }
  .log { list-style: none; margin: 20px 0 0; padding: 0; columns: 2; column-gap: clamp(28px, 4vw, 64px); }
  .log li { break-inside: avoid; padding: 12px 0 14px; border-top: 2px solid var(--p-text); }
  .log h3 { margin: 0; font-family: var(--font-display); font-weight: var(--font-display-weight); font-size: var(--fs-body-lg); }
  .log h3 span { font-family: var(--font-body); font-weight: 400; color: var(--p-soft); }
  .log p { margin: 6px 0 0; line-height: 1.4; }
  @media (max-width: 820px) {
    .top { flex-direction: column; align-items: stretch; }
    .hero { font-size: min(11rem, 52cqi); }
    .log { columns: 1; }
  }
</style>
