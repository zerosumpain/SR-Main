<script lang="ts">
  // The state of the site, as four posters (2026-12-23): every page and service
  // on one street, what he said yes to and where it has got to, what the daily
  // review thought of, and what the month's counting means. No model has a hand
  // in the first or the last. What each one draws is worked out in
  // $lib/site-review/view.
  import LoadErrorCard from '$lib/components/jkai/daydream/hub/LoadErrorCard.svelte';
  import { full } from '$lib/now/maths';
  import { ANSWER_LABEL } from '$lib/site-review/view';
  import Days from './Days.svelte';
  import Line from './Line.svelte';
  import Month from './Month.svelte';
  import Sheet from './Sheet.svelte';
  import Street from './Street.svelte';
  import type { PageData } from './$types';

  let { data }: { data: PageData } = $props();

  const total = $derived(Object.values(data.counts).reduce((a, b) => a + b, 0));
  const ready = $derived(data.queue.items.filter((i) => i.stop === 2).length);
  const waiting = $derived(data.queue.items.filter((i) => i.stop === 0).length);
  const thought = $derived(data.reviews.days.reduce((n, d) => n + d.through + d.rejected, 0));
  const reached = $derived(data.reviews.days.reduce((n, d) => n + d.through, 0));
  const looked = $derived(data.reviews.days.filter((d) => d.looked !== null).length);
  const [newest, older] = $derived([data.reviews.through[0], data.reviews.through.slice(1, 5)]);
  const said = $derived(data.answers ? `You said yes to ${data.answers.yes} and no to ${data.answers.no}.` : '');
</script>

<section class="street" data-ground="petrol" aria-labelledby="street">
  <div class="in">
    <div class="top">
      <p class="hero" aria-hidden="true">{total}</p>
      <div class="words">
        <h2 id="street"><span class="sr-only">{total} </span>places on this site, for the last thirty days.</h2>
        <p>{data.counts.page + data.counts.project} pages and projects, {data.counts.integration} services as lamps and {data.counts.phone} iPhone screens as phone boxes.</p>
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

<Sheet ground="orange" id="yes" title="You said yes">
  {#snippet side()}
    <p>
      {#if ready}{ready === 1 ? 'One is' : `${full(ready)} are`} ready for you to test.{:else if waiting}{waiting === 1 ? 'One is' : `${full(waiting)} are`} waiting. Ask Claude Code to work the site queue.{:else if data.queue.items.length}Nothing needs you here today.{:else}Nothing yet.{/if}
    </p>
    <p class="soft">Claude Code builds each one in the repository it belongs to. A month after it goes live, it is checked against the number it promised.</p>
    <p><a href="/releases/pulls">Test, merge or send back</a></p>
  {/snippet}
  {#if data.queue.error}<LoadErrorCard kicker="The queue did not load" message={data.queue.error} />
  {:else if data.queue.items.length}<Line items={data.queue.items} />
  {:else}<p class="empty-line">Press Build it on a suggestion and it joins the line here.</p>{/if}
</Sheet>

<Sheet ground="cream" id="suggested" title="It suggested">
  {#snippet side()}
    {#if data.reviews.ran}
      <p>{reached === 1 ? 'One idea' : `${full(reached)} ideas`} out of {full(thought)} it thought of in {looked === 1 ? 'one review' : `${full(looked)} reviews`}. {said}</p>
    {:else}<p>The first review has not run yet. It runs each morning from five.</p>{/if}
    <p class="soft">It looks at one page or app a day. A second model tries to reject every idea, and only the best survivor reaches your front page.</p>
  {/snippet}
  {#if data.reviews.error}<LoadErrorCard kicker="The reviews did not load" message={data.reviews.error} />
  {:else if data.reviews.ran}
    <div>
      <Days days={data.reviews.days} />
      <ul class="key"><li><i class="k full"></i>An idea that reached you</li><li><i class="k"></i>One that was rejected</li><li><i class="k floor"></i>A day it looked</li></ul>
    </div>
    {#if newest}
      <div class="ideas sr-grid" data-kind="cols">
        <a class="idea newest" data-ground="petrol" href={newest.href}><span class="page">{newest.page}, {newest.when}</span><strong>{newest.title}</strong>{#if newest.why}<span class="why">{newest.why}</span>{/if}<span>{ANSWER_LABEL(newest.answer)}</span></a>
        {#each older as i (i.title + i.when)}<a class="idea" data-ground="ink" href={i.href}><span class="page">{i.page}, {i.when}</span><strong>{i.title}</strong><span>{ANSWER_LABEL(i.answer)}</span></a>{/each}
      </div>
    {/if}
    <details>
      <summary class="btn">Every review, and why ideas were rejected</summary>
      <ul class="log">
        {#each data.reviews.log as r (r.at)}
          <li>
            <h3>{r.title} <span>{r.when}</span></h3>
            {#if r.error}<p>It could not finish. {r.error}</p>{:else if r.nothing}<p>{r.nothing}</p>{/if}
            {#each r.ideas as i (i.title)}<p><strong>{i.title}.</strong> {i.shown ? 'This one reached you.' : ''} {i.why}</p>{/each}
          </li>
        {/each}
      </ul>
    </details>
  {/if}
</Sheet>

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

<style>
  .street { padding: clamp(28px, 3.4vw, 56px) var(--gutter) clamp(26px, 2.6vw, 40px); }
  .in { container-type: inline-size; max-width: var(--page-max-wide); margin: 0 auto; display: grid; grid-template-columns: minmax(0, 1fr); gap: 18px; }
  .top { display: flex; align-items: flex-end; gap: 16px clamp(24px, 3.4vw, 52px); }
  .hero { flex: none; margin: 0 0 0 -0.04em; font-family: var(--font-display); font-weight: var(--font-display-weight); font-size: clamp(7rem, 19cqi, 17rem); line-height: 0.76; letter-spacing: -0.05em; }
  .words { flex: 1; min-width: 0; display: grid; gap: 8px; }
  .words h2 { margin: 0; font-family: var(--font-display); font-weight: var(--font-display-weight); font-size: var(--fs-title-section); line-height: 1; letter-spacing: var(--tracking-heading); }
  .words p { margin: 0; font-size: var(--fs-body-lg); line-height: 1.4; }
  .words .soft { font-size: var(--fs-body); color: var(--p-soft); }
  .wait { display: flex; align-items: flex-end; min-height: 300px; margin: 0; padding-bottom: 14px; border-bottom: 6px solid var(--c-deep); font-size: var(--fs-body-lg); }
  .empty-line { margin: 0; font-size: var(--fs-body-lg); }
  .key { list-style: none; display: flex; flex-wrap: wrap; gap: 8px 26px; margin: 16px 0 0; padding: 0; font-size: var(--fs-body-sm); }
  .key li { display: flex; align-items: center; gap: 9px; }
  .k { flex: none; box-sizing: border-box; width: 16px; height: 16px; border: 2px solid var(--p-text); }
  .k.full { background: var(--p-mark); border-color: var(--p-mark); }
  .k.floor { height: 6px; background: var(--p-text); }
  .ideas { --cols: 4; gap: clamp(10px, 1vw, 16px); }
  .idea { display: flex; flex-direction: column; gap: 10px; min-height: 168px; padding: clamp(18px, 1.8vw, 28px); text-decoration: none; }
  .idea strong { font-family: var(--font-display); font-weight: var(--font-display-weight); font-size: var(--fs-num-md); line-height: 1.08; letter-spacing: -0.03em; }
  .idea:hover strong { text-decoration: underline; text-decoration-thickness: 3px; text-underline-offset: 0.18em; }
  .idea span:last-child { margin-top: auto; }
  .why { font-size: var(--fs-body-lg); line-height: 1.4; }
  .page { font-size: var(--fs-body-sm); color: var(--p-soft); }
  .newest { grid-column: span 2; }
  .newest:only-child { grid-column: 1 / -1; }
  /* Two rows of small ones beside it, and no hole where a tile is missing. */
  .newest:has(~ .idea:nth-child(4)) { grid-row: span 2; }
  .idea:last-child:nth-child(even) { grid-column: span 2; }
  .newest strong { font-size: var(--fs-title-section); line-height: 0.98; }
  summary { width: fit-content; list-style: none; cursor: pointer; }
  summary::-webkit-details-marker { display: none; }
  .log { list-style: none; margin: 20px 0 0; padding: 0; columns: 2; column-gap: clamp(28px, 4vw, 64px); }
  .log li { break-inside: avoid; padding: 12px 0 14px; border-top: 2px solid var(--p-text); }
  .log h3 { margin: 0; font-family: var(--font-display); font-weight: var(--font-display-weight); font-size: var(--fs-body-lg); }
  .log h3 span { font-family: var(--font-body); font-weight: 400; color: var(--p-soft); }
  .log p { margin: 6px 0 0; line-height: 1.4; }
  @media (max-width: 1000px) { .ideas { --cols: 2; } }
  @media (max-width: 820px) {
    .top { flex-direction: column; align-items: stretch; }
    .hero { font-size: min(11rem, 52cqi); }
    .log { columns: 1; }
  }
  @media (max-width: 760px) { .idea, .newest, .idea:last-child:nth-child(even) { grid-column: auto; min-height: 0; } }
</style>
