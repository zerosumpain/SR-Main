<script lang="ts">
  /**
   * The ways to do the trip, side by side, each a poster: what it is, what
   * each day holds (numbered as the Line numbers them), what it leaves out,
   * and one press to take it. Taking one closes the others.
   */
  import type { Proposal } from '$lib/trips/decisions';
  import type { DecisionDesk } from '$lib/trips/decisions-desk.svelte';
  import { clock, listText } from '$lib/trips/decisions-view';
  import type { Ground } from '$lib/now/palette';
  import { dayLine } from '../line/trip-line';

  let { plans, desk, previewId, onPreview }: { plans: Proposal[]; desk: DecisionDesk; previewId: string | null; onPreview: (p: Proposal | null) => void } = $props();

  const GROUNDS: Ground[] = ['petrol', 'olive', 'pale'];
  /** The day as solved where it came with the plan, else the server's own line. */
  const lineOf = (p: Proposal, date: string, line: string) => {
    const day = p.preview.find((d) => d.date === date);
    return day && day.stops.some((s) => s.kind === 'wish') ? dayLine(day) : line;
  };
  /** When the earliest of its days reaches its first place: the time itself, not a verdict on it. */
  const firstStop = (p: Proposal) => {
    const at = p.preview.flatMap((d) => d.stops.find((s) => s.kind === 'wish')?.arriveMin ?? []);
    return at.length ? clock(Math.min(...at)) : null;
  };
  const say = (p: Proposal) =>
    [
      p.tradeoffs.walkKmPerDay !== null ? `About ${p.tradeoffs.walkKmPerDay} km on foot a day` : null,
      firstStop(p) ? `first place at ${firstStop(p)} at the earliest` : null,
      p.tradeoffs.toBook ? `${p.tradeoffs.toBook} to book` : null,
    ].filter(Boolean).join(', ');
</script>

<section id="pg-shapes" aria-labelledby="plans-h">
  <h2 id="plans-h">{plans.length === 1 ? 'A plan to start from' : 'Which is most like you?'}</h2>
  <ul class="plans sr-grid" data-kind="tiles" data-fit>
    {#each plans as p, i (p.id)}
      <li data-ground={GROUNDS[i % GROUNDS.length]} aria-labelledby="plan-{p.id}">
        <h3 id="plan-{p.id}">{p.shape?.headline || p.title}</h3>
        <p>{p.why}</p>
        <ol>
          {#each p.shape?.days ?? [] as d, n (d.date)}<li><span class="n" aria-hidden="true">{n + 1}</span><span><span class="dx-vh">Day {n + 1}: </span>{lineOf(p, d.date, d.line)}</span></li>{/each}
        </ol>
        <p class="small">{say(p)}.{#if p.shape?.leavesOut.length}{' '}Leaves out {listText(p.shape.leavesOut)}.{/if}</p>
        {#if desk.stale[p.id]}<p class="small" role="status">Your trip changed since, so this has been checked again.</p>{/if}
        {#if desk.problem?.where === `p:${p.id}`}<p role="alert"><strong>{desk.problem.text}</strong></p>{/if}
        <div class="acts">
          <button class="btn" type="button" disabled={!!desk.busy} onclick={() => void desk.accept(p).then((ok) => ok && onPreview(null))}>{desk.busy === `p:${p.id}` ? 'Setting it up…' : 'Use this plan'}</button>
          <button class="btn" type="button" aria-pressed={previewId === p.id} onclick={() => onPreview(previewId === p.id ? null : p)}>Map</button>
          <button class="link" type="button" disabled={!!desk.busy} onclick={() => desk.reject(p, 'not-for-us')}>Not for us</button>
        </div>
      </li>
    {/each}
  </ul>
</section>

<style>
  section {
    margin: 0 0 var(--tile-gap);
    scroll-margin-top: calc(var(--site-nav-height, 48px) + 16px);
  }
  h2 {
    margin: 10px 0 14px;
    font-family: var(--font-display);
    font-weight: var(--font-display-weight);
    font-size: var(--fs-display-xs);
    letter-spacing: var(--tracking-display);
  }
  ul,
  ol {
    margin: 0;
    padding: 0;
    list-style: none;
  }
  .plans {
    gap: var(--tile-gap);
  }
  .plans > li {
    display: flex;
    flex-direction: column;
    gap: 14px;
    min-width: 0;
    padding: 22px;
    border-radius: var(--radius-card);
  }
  h3 {
    margin: 0;
    font-family: var(--font-display);
    font-weight: var(--font-display-weight);
    font-size: var(--fs-display-sm);
    line-height: 1.05;
    letter-spacing: var(--tracking-display);
  }
  p {
    margin: 0;
    font-size: var(--fs-body-sm);
    line-height: 1.5;
  }
  ol li {
    display: flex;
    gap: 14px;
    padding: 9px 0;
    border-top: 1px solid var(--p-line);
    font-size: var(--fs-body-sm);
    line-height: 1.4;
  }
  .n {
    flex: none;
    width: 1em;
    font-family: var(--font-display);
    font-weight: var(--font-display-weight);
    font-size: var(--fs-display-xs);
    line-height: 1;
    color: var(--p-mark);
  }
  .small {
    font-size: var(--fs-label);
    color: var(--p-soft);
  }
  .acts {
    display: flex;
    flex-wrap: wrap;
    align-items: center;
    gap: 8px 14px;
    margin-top: auto;
  }
  .link {
    padding: 0;
    border: 0;
    background: none;
    color: inherit;
    font: inherit;
    font-size: var(--fs-label);
    text-decoration: underline;
    text-underline-offset: 3px;
    cursor: pointer;
  }
  .link:focus-visible {
    outline: 2px solid var(--p-text);
    outline-offset: 2px;
  }
</style>
