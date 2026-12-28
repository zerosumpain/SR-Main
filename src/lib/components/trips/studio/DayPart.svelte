<script lang="ts">
  /**
   * One part of a day: what is planned, in order, with the walk between; and,
   * when there is room, three ideas for it right there. Everything you can do
   * to a stop is behind its one Change button. Suggestions asked for here
   * (a swap, more ideas) come back here.
   */
  import { listText, type ProposalGroupView } from '$lib/trips/decisions-view';
  import type { Proposal } from '$lib/trips/decisions';
  import type { DecisionDesk } from '$lib/trips/decisions-desk.svelte';
  import type { DayStage, PlaceImage, TravelMode, Wish } from '$lib/trips/model';
  import type { StageItem } from '$lib/trips/stages';
  import type { OpenIdeas } from '$lib/trips/suggest';
  import { dayLabel } from '$lib/trips/changes';
  import ProposalGroup from '../decisions/ProposalGroup.svelte';
  import IdeaTray from '../IdeaTray.svelte';
  import IdeaPick from './IdeaPick.svelte';
  import PickFrom from './PickFrom.svelte';

  let {
    stage,
    date,
    items,
    open = null,
    groups,
    wishes,
    photos,
    dates,
    desk,
    busy,
    base,
    highlight,
    marked,
    live = {},
    gone = false,
    empty = false,
    previewId,
    onPreview,
    onPatch,
    onAdded,
  }: {
    stage: DayStage;
    date: string;
    items: StageItem[];
    open?: OpenIdeas | null;
    groups: ProposalGroupView[];
    wishes: Wish[];
    photos: Record<string, PlaceImage>;
    dates: string[];
    desk: DecisionDesk;
    busy: boolean;
    base: string;
    highlight: Set<string>;
    marked: Set<string>;
    live?: Record<string, number | null>;
    gone?: boolean;
    /** Nothing in the whole day yet: meals are timed round what is. */
    empty?: boolean;
    previewId: string | null;
    onPreview: (p: Proposal | null) => void;
    onPatch: (w: Wish, patch: Record<string, unknown>, done?: string) => void;
    onAdded: () => Promise<void>;
  } = $props();

  const NAME: Record<DayStage, string> = { morning: 'Morning', lunch: 'Lunch', afternoon: 'Afternoon', evening: 'Evening' };
  const EMPTY: Record<DayStage, string> = { morning: 'Nothing yet this morning.', lunch: 'Nowhere chosen yet.', afternoon: 'The afternoon is open.', evening: 'Nowhere chosen for dinner yet.' };
  const MODE: Record<TravelMode, string> = { walk: 'walk', cycle: 'cycle', drive: 'drive', transit: 'by public transport', taxi: 'by taxi' };
  const hhmm = (m: number) => `${String(Math.floor(m / 60) % 24).padStart(2, '0')}:${String(Math.round(m) % 60).padStart(2, '0')}`;

  // The stay at either end of the day is where you sleep, not a stop; a meal with nowhere chosen is an open part, said once below.
  const shown = $derived(items.filter((i) => i.stop.kind !== 'stay' && !(i.stop.kind === 'meal' && open?.meal)));
  const mealAt = $derived(open?.meal ? items.find((i) => i.stop.kind === 'meal' && !/breakfast/i.test(i.stop.title))?.stop : null);
  const starts = (s: StageItem['stop']) => s.arriveMin + Math.round(s.waitSec / 60);
  const span = $derived(shown.length ? `${hhmm(starts(shown[0].stop))} to ${hhmm(shown[shown.length - 1].stop.departMin)}` : mealAt ? `about ${hhmm(starts(mealAt))}` : null);
  // Said once for the part, not under every stop.
  const HOURS = /^Opening hours unknown/i;
  const unsure = $derived(shown.filter((i) => i.stop.warnings.some((x) => HOURS.test(x))).map((i) => i.stop.title));
  const wishOf = (id: string | null) => (id ? wishes.find((w) => w.id === id) : undefined);
  // A swap's choices sit under the stop they would replace.
  const swapsFor = (s: StageItem['stop']) => groups.filter((g) => g.kind === 'swap' && [s.id, s.wishId].includes(g.proposals[0].scope.stopId ?? g.proposals[0].scope.wishId));
  const placed = $derived(new Set(shown.flatMap((i) => swapsFor(i.stop)).map((g) => g.groupId)));
  const loose = $derived(groups.filter((g) => !placed.has(g.groupId)));
  const where = $derived(`part:${date}:${stage}`);

  let changing = $state<string | null>(null);
  let tray = $state(false);
  const more = () => void desk.request({ kind: 'fill', target: { date, stage } }, `fill:${date}:${stage}`, where);
  const swap = (s: { id: string; wishId: string | null }) =>
    void desk.request({ kind: 'swap', target: { stopId: s.id, wishId: s.wishId, date, stage } }, `swap:${s.id}`, where).then((ps) => {
      if (ps.length) changing = null;
    });
</script>

<section class="card plain part" class:roomy={!!open} aria-label="{NAME[stage]}, {dayLabel(date)}">
  <header>
    <h3>{NAME[stage]}</h3>
    {#if span}<span class="span">{span}</span>{/if}
  </header>

  {#if shown.length}
    <ol class="stops">
      {#each shown as item (item.stop.id)}
        {@const s = item.stop}
        {@const w = wishOf(s.wishId)}
        {@const leg = item.legIn}
        {@const photo = s.wishId ? photos[s.wishId] : undefined}
        {#if leg && leg.durationSec >= 60}
          {@const liveMin = live[`${date}|${leg.fromStopId}|${leg.toStopId}`]}
          <li class="leg">
            {#if leg.guidance}
              <details><summary>{Math.round(leg.durationSec / 60)} min {MODE[leg.mode]}{leg.estimated ? ', roughly' : ''}{liveMin != null ? ` (${liveMin} now)` : ''}</summary>
                <p>{leg.guidance.summary}</p>
                {#if leg.guidance.transit?.length}<ul>{#each leg.guidance.transit as t, ti (ti)}<li>{t.vehicle} {t.line}: {t.fromStop} → {t.toStop}{t.departuresMin.length ? `, leaves ${t.departuresMin.map(hhmm).join(', ')}` : ''}</li>{/each}</ul>{/if}
                {#if leg.guidance.steps.length}<ol>{#each leg.guidance.steps as st, si (si)}<li>{st}</li>{/each}</ol>{/if}
                {#if leg.guidance.booking}<p>{leg.guidance.booking.how} {#each leg.guidance.booking.links as l (l.url)}<a href={l.url} target="_blank" rel="noopener noreferrer">{l.label}</a> {/each}</p>{/if}
                {#if leg.guidance.tips.length}<ul>{#each leg.guidance.tips as t, ti (ti)}<li>{t}</li>{/each}</ul>{/if}
              </details>
            {:else}{Math.round(leg.durationSec / 60)} min {MODE[leg.mode]}{leg.estimated ? ', roughly' : ''}{liveMin != null ? ` (${liveMin} now)` : ''}{/if}
          </li>
        {/if}
        <li class="stop" class:changed={highlight.has(s.id)} class:marked={marked.has(s.id)}>
          <span class="time">{hhmm(starts(s))}</span>
          {#if photo}<img src={photo.url} alt="" loading="lazy" decoding="async" title={photo.credit ? `Photo: ${photo.credit}` : undefined} />{/if}
          <span class="body">
            <strong>{s.kind === 'transport' ? `${s.id.endsWith(':arrive') ? 'Arrive' : 'Leave'}: ${s.title}` : s.title}</strong>
            <span class="sub">{[s.departMin > starts(s) ? `until ${hhmm(s.departMin)}` : null, w?.locked ? 'locked' : null, w?.priority === 'must' ? 'a must' : null, s.bookingId ? 'booked' : null, marked.has(s.id) ? 'would change' : null].filter(Boolean).join(' · ')}</span>
            {#each s.warnings.filter((x) => !HOURS.test(x)) as wn, wi (wi)}<span class="warn">{wn}</span>{/each}
            {#if w?.guide}
              <details class="guide"><summary>When you get there</summary>
                <p>{w.guide.summary}</p>
                {#if w.guide.tips.length}<ul>{#each w.guide.tips as t, ti (ti)}<li>{t}</li>{/each}</ul>{/if}
                {#if w.guide.links.length}<p>{#each w.guide.links as l (l.url)}<a href={l.url} target="_blank" rel="noopener noreferrer">{l.label}</a> {/each}</p>{/if}
              </details>
            {/if}
          </span>
          {#if w && !gone}<button class="dx-link" type="button" aria-expanded={changing === s.id} aria-label="Change {s.title}" onclick={() => (changing = changing === s.id ? null : s.id)}>{changing === s.id ? 'Done' : 'Change'}</button>{/if}
        </li>
        {#if w && changing === s.id}
          <li class="edits">
            {#if !w.locked && !s.bookingId}<button type="button" class="btn sm" disabled={!!desk.busy} onclick={() => swap(s)}>{desk.busy === `swap:${s.id}` ? 'Finding…' : 'Swap for something else'}</button>{/if}
            <label>Move to
              <select class="text-input" value={w.fixedDate && dates.includes(w.fixedDate) ? w.fixedDate : ''} disabled={busy} onchange={(e) => onPatch(w, { fixedDate: e.currentTarget.value || null }, 'Moved.')}>
                <option value="">any day</option>
                {#each dates as d (d)}<option value={d}>{dayLabel(d)}</option>{/each}
              </select>
            </label>
            <button type="button" class="btn sm" disabled={busy} aria-pressed={w.locked} onclick={() => onPatch(w, { locked: !w.locked }, w.locked ? 'Unlocked.' : 'Locked to this day and time.')}>{w.locked ? 'Unlock' : 'Keep it here'}</button>
            <button type="button" class="btn sm" disabled={busy} aria-pressed={w.priority === 'must'} onclick={() => onPatch(w, { priority: w.priority === 'must' ? 'nice' : 'must' })}>A must</button>
            <button type="button" class="btn sm danger" disabled={busy} onclick={() => onPatch(w, { skipped: true }, `${w.title} taken out.`)}>Take it out</button>
          </li>
        {/if}
        {#each swapsFor(s) as g (g.groupId)}<li><PickFrom heading="Instead of {s.title}" proposals={g.proposals} {desk} {previewId} {onPreview} /></li>{/each}
      {/each}
    </ol>
  {/if}

  {#if unsure.length && !gone}<p class="unsure">Check opening hours for {listText(unsure)}.</p>{/if}

  {#if desk.problem?.where === where}<p class="dx-err" role="alert">{desk.problem.text}</p>{/if}
  {#if desk.note?.where === where}<p class="dx-note" role="status">{desk.note.text}</p>{/if}

  {#if loose.length}
    {#each loose as g (g.groupId)}
      {#if g.kind === 'fill' || g.kind === 'swap'}<PickFrom heading={g.heading} proposals={g.proposals} {desk} {previewId} {onPreview} />
      {:else}<ProposalGroup heading={g.heading} groupId={g.groupId} proposals={g.proposals} {desk} {previewId} {onPreview} />{/if}
    {/each}
  {:else if open && !gone}
    <p class="open">{shown.length && !open.meal ? `Room for one more.${open.ideas.length ? ' How about:' : ''}` : `${EMPTY[stage]}${open.ideas.length ? ' How about:' : ''}`}</p>
    {#if open.ideas.length}
      <ul class="picks">{#each open.ideas as idea (idea.placeId)}<IdeaPick {idea} {date} {stage} {desk} />{/each}</ul>
    {/if}
    {#if !tray}
      <p class="else">
        {#if open.ideas.length}<button class="dx-link" type="button" disabled={!!desk.busy} onclick={more}>{desk.busy === `fill:${date}:${stage}` ? 'Checking…' : 'More like these'}</button>{/if}
        <button class="dx-link" type="button" onclick={() => (tray = true)}>Look further</button>
      </p>
    {/if}
  {:else if !shown.length}
    <p class="open">{stage === 'morning' || stage === 'afternoon' ? 'No time for anything here.' : empty && !gone ? `${NAME[stage] === 'Lunch' ? 'Lunch' : 'Dinner'} gets a time and ideas once the day has something in it.` : 'Nothing planned.'}</p>
  {/if}
  {#if tray}<IdeaTray {base} {date} {stage} dayName={dayLabel(date)} {onAdded} onClose={() => (tray = false)} />{/if}
</section>

<style>
  .part {
    padding: 16px 18px;
    min-width: 0;
  }
  /* Room in it: the edge is dotted, as the Line is on the way to it. */
  .roomy {
    border-style: dashed;
  }
  header {
    display: flex;
    align-items: baseline;
    justify-content: space-between;
    gap: 12px;
    margin-bottom: 6px;
  }
  h3 {
    margin: 0;
    font-family: var(--font-display);
    font-weight: var(--font-display-weight);
    font-size: var(--fs-display-xs);
    line-height: 1.2;
    letter-spacing: var(--tracking-display);
  }
  .span,
  .time {
    font-family: var(--font-mono);
    font-size: var(--fs-label-xs);
    color: var(--text-muted);
  }
  ol,
  ul {
    margin: 0;
    padding: 0;
    list-style: none;
  }
  .stop {
    display: flex;
    align-items: center;
    gap: 12px;
    padding: 8px 0;
  }
  .time {
    flex: none;
    width: 42px;
    color: var(--text-secondary);
  }
  img {
    flex: none;
    width: 56px;
    height: 56px;
    object-fit: cover;
    border-radius: var(--radius-control);
  }
  .body {
    flex: 1;
    min-width: 0;
    display: grid;
    gap: 1px;
  }
  .body strong {
    font-size: var(--fs-body-sm);
    line-height: 1.3;
    font-weight: 600;
  }
  .sub {
    font-size: var(--fs-label);
    color: var(--text-secondary);
  }
  .warn {
    font-size: var(--fs-label);
    color: var(--warn);
  }
  .stop > .dx-link {
    flex: none;
  }
  .leg {
    margin-left: 20px;
    padding: 3px 0 3px 33px;
    border-left: 2px dotted var(--line-strong);
    font-size: var(--fs-label);
    line-height: 1.4;
    color: var(--text-muted);
  }
  details {
    font-size: var(--fs-label);
    line-height: 1.5;
  }
  details summary {
    cursor: pointer;
  }
  details p {
    margin: 4px 0;
  }
  details :is(ul, ol) {
    padding-left: 18px;
    list-style: revert;
  }
  .guide summary {
    color: var(--accent-ink);
  }
  .edits {
    display: flex;
    flex-wrap: wrap;
    align-items: center;
    gap: 8px;
    margin: 2px 0 10px;
    padding: 12px;
    background: var(--bg-section);
    border-radius: var(--radius-control);
  }
  .edits label {
    display: inline-flex;
    align-items: center;
    gap: 6px;
    font-size: var(--fs-label);
  }
  .edits select {
    width: auto;
    padding: 5px 8px;
    font-size: var(--fs-label);
  }
  .unsure {
    margin: 4px 0 0;
    font-size: var(--fs-label);
    color: var(--text-secondary);
  }
  .open {
    margin: 6px 0 8px;
    font-size: var(--fs-body-sm);
    color: var(--text-secondary);
  }
  .else {
    display: flex;
    flex-wrap: wrap;
    gap: 6px 18px;
    margin: 10px 0 0;
  }
  .stop.marked {
    outline: 2px dashed var(--accent-ink);
    outline-offset: 2px;
  }
  .stop.changed {
    animation: changed 3.5s ease-out;
  }
  @keyframes changed {
    0%,
    40% {
      background: var(--accent-tint-14);
    }
  }
  @media (prefers-reduced-motion: reduce) {
    .stop.changed {
      animation: none;
      outline: 2px solid var(--accent);
    }
  }
</style>
