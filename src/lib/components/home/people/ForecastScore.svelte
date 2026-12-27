<script lang="ts">
  /** How often the forecast has been right: the last four weeks replayed each night, from only what it knew at each moment. */
  import type { Scorecard } from '$lib/home/presence/forecast-eval';
  import { cap, dayLabel } from './format';

  let { card, names }: { card: Scorecard | null; names: Record<string, string> } = $props();
  const pct = (n: number | null | undefined) => (n == null ? '—' : `${Math.round(n * 100)}%`);
  const nameOf = (s: string) => names[s] ?? cap(s);
</script>

{#if card}
  <p class="strap">{dayLabel(`${card.from}T12:00:00Z`)} to {dayLabel(`${card.to}T12:00:00Z`)}, learning from the 28 days before each moment. Scored {dayLabel(card.generatedAt)}.</p>
  <dl class="facts sr-grid" data-kind="tiles" data-fit>
    <div><dt>Next move right</dt><dd>{pct(card.next.precision)}</dd><small>{card.next.hits} of {card.next.predictions} said 30 min ahead</small></div>
    <div><dt>Journeys foreseen</dt><dd>{pct(card.next.recall)}</dd><small>{card.next.foreseen} of {card.next.eligible} trips from a known place</small></div>
    <div><dt>Where-next top pick</dt><dd>{pct(card.odds?.top1)}</dd><small>top two {pct(card.odds?.top2)} · offered before {card.odds?.offered ?? 0} trips</small></div>
    <div><dt>Live arrival window</dt><dd>{pct(card.eta.window)}</dd><small>{card.eta.rightPlace} right-place estimates; {card.eta.wrongPlace} wrong place</small></div>
    <div><dt>Journey-time band</dt><dd>{pct(card.duration.band)}</dd><small>held the next trip; promised 80%{card.duration.band != null && card.duration.band < 0.7 ? ', so narrower than it should be' : ''}</small></div>
    <div><dt>Journey time, typical miss</dt><dd>{card.duration.medianError ?? '—'} min</dd><small>mean {card.duration.mae ?? '—'} min over {card.duration.estimated} trips</small></div>
    <div><dt>“Four in five arrive by”</dt><dd>{pct(card.duration.p80)}</dd><small>of trips made it; 80% is honest</small></div>
    <div><dt>“Hasn’t left” alerts</dt><dd>{card.overdue.fired}</dd><small>{card.overdue.late} went late · {card.overdue.skipped} never went</small></div>
  </dl>
  {#if card.overdue.recent.length}
    <h3>Recent “hasn’t left” alerts</h3>
    <ul class="rows">
      {#each card.overdue.recent.slice(-6).reverse() as o (o.date + o.subject + o.to)}
        <li><span>{dayLabel(`${o.date}T12:00:00Z`)} · {nameOf(o.subject)} → {o.to}</span><span class="tag" data-tone={o.outcome === 'late' ? 'good' : 'watch'}>{o.outcome === 'late' ? 'went late' : 'never went'}</span></li>
      {/each}
    </ul>
    <p class="strap">A day nobody went is often a day off the diary did not say. Enter it under the diary and the forecast stops expecting the run.</p>
  {/if}
{:else}
  <p class="strap">Not scored yet. The scorecard is built at 2am.</p>
{/if}

<style>
  .strap {
    margin: 0 0 14px;
    font-size: var(--fs-body-sm);
    color: var(--text-muted);
  }
  h3 {
    margin: 18px 0 6px;
    font: 600 var(--fs-label) var(--font-mono);
    text-transform: uppercase;
    letter-spacing: 0.08em;
  }
  .facts {
    display: grid;
    --layout-tile-min: var(--layout-figure-min);
    gap: 12px 18px;
    margin: 0;
  }
  dt {
    font: var(--fs-label-xs) var(--font-mono);
    color: var(--text-muted);
    text-transform: uppercase;
    letter-spacing: 0.06em;
  }
  dd {
    margin: 2px 0;
    font: var(--fs-body-lg) var(--font-display);
  }
  small {
    display: block;
    font-size: var(--fs-label);
    color: var(--text-muted);
  }
  .rows {
    list-style: none;
    margin: 0 0 14px;
    padding: 0;
    border-top: 1px solid var(--line);
  }
  .rows li {
    display: flex;
    flex-wrap: wrap;
    justify-content: space-between;
    gap: 4px 12px;
    padding: 8px 0;
    border-bottom: 1px solid var(--line);
    font-size: var(--fs-body-sm);
  }
  .tag {
    font: 600 var(--fs-label-xs) var(--font-mono);
    text-transform: uppercase;
    letter-spacing: 0.06em;
    color: var(--warn);
  }
  .tag[data-tone='good'] {
    color: var(--success);
  }
</style>
