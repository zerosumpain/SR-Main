<script lang="ts">
  /**
   * What the movement implies about health, person by person: time on foot away
   * from home, daylight, time sitting in a car or on a train, and steps, each
   * against the same person's four weeks before. The bars are weeks of time on
   * foot, on one scale. A floor and not a measurement, and it says so.
   */
  import { LINK_WORDS, activityNotes, type PersonActivity } from '$lib/home/presence/activity';
  import { dayLabel } from './format';

  let { people, names }: { people: PersonActivity[]; names: Record<string, string> } = $props();

  const peak = $derived(Math.max(1, ...people.flatMap((p) => p.weeks.map((w) => w.active))));
  const n = (v: number | null) => (v == null ? '—' : v.toLocaleString('en-GB'));
  const nameOf = (s: string) => names[s] ?? s;
  const notes = $derived(people.flatMap((p) => [...activityNotes(p).map((text) => ({ who: nameOf(p.subject), text })), ...p.links.map((l) => ({ who: nameOf(p.subject), text: `${LINK_WORDS[l.what](l)}.` }))]));
</script>

{#snippet cell(now: number | null, was: number | null, unit: string)}
  <td>{n(now)}{now == null ? '' : unit}<small>{was == null ? '' : `was ${n(was)}`}</small></td>
{/snippet}

<div class="ai-wrap">
  <table class="ai">
    <thead>
      <tr>
        <th scope="col">Last 7 days</th><th scope="col">On foot<small>min a day</small></th><th scope="col">In daylight<small>min a day</small></th><th scope="col">Walked<small>km a day, between places</small></th>
        <th scope="col">Sitting<small>car or train, min a day</small></th><th scope="col">Steps<small>a day</small></th><th scope="col">Asleep<small>hours a night</small></th><th scope="col">On foot, week by week</th><th scope="col">Seen of the guide<small>NHS, a week</small></th>
      </tr>
    </thead>
    <tbody>
      {#each people as p (p.subject)}
        <tr>
          <th scope="row">{nameOf(p.subject)}</th>
          {@render cell(p.week.active, p.before.active, '')}
          {@render cell(p.week.daylight, p.before.daylight, '')}
          {@render cell(p.week.walkKm, p.before.walkKm, '')}
          {@render cell(p.week.vehicle, p.before.vehicle, '')}
          {@render cell(p.week.steps, p.before.steps, '')}
          {@render cell(p.week.sleepHours, p.before.sleepHours, '')}
          <td>
            <span class="wk" role="img" aria-label={`${nameOf(p.subject)}: minutes on foot a day, by week: ${p.weeks.map((w) => w.active).join(', ')}`}>
              {#each p.weeks as w (w.from)}<span class="slot" title={`Week from ${dayLabel(`${w.from}T12:00:00Z`)}: ${w.active} min on foot a day, ${w.daylight} of it in daylight`}><span style:height={`${Math.max(2, (w.active / peak) * 100)}%`}></span></span>{/each}
            </span>
          </td>
          <td>{Math.round(p.guide.share * 100)}%<small>{n(p.guide.seen)} of {n(p.guide.minutes)} min</small></td>
        </tr>
      {/each}
    </tbody>
  </table>
</div>

{#if notes.length}
  <ul class="notes">{#each notes as x, i (i)}<li><strong>{x.who}:</strong> {x.text}</li>{/each}</ul>
{/if}
<p class="strap">At least this much. The trail sees walking and cycling between places and around them; it cannot see PE, a match, a gym, or a walk without the phone. The guide is 150 minutes a week for an adult and an average of 60 a day for a child. A link between two things is shown only with five days or more on each side and a gap bigger than chance, and it is not a cause.</p>

<style>
  .ai-wrap {
    overflow-x: auto;
  }
  .ai {
    width: 100%;
    min-width: 900px;
    border-collapse: collapse;
    font-size: var(--fs-body-sm);
    font-variant-numeric: tabular-nums;
  }
  th,
  td {
    text-align: left;
    vertical-align: top;
    padding: 8px 12px 8px 0;
    border-bottom: 1px solid var(--line);
  }
  thead th {
    font: 500 var(--fs-label-xs) var(--font-mono);
    color: var(--text-muted);
    border-bottom: 1px solid var(--line-strong);
  }
  small {
    display: block;
    font: var(--fs-label-xs) var(--font-mono);
    color: var(--text-muted);
  }
  .wk {
    display: flex;
    gap: 2px;
    height: 36px;
    width: 130px;
  }
  .slot {
    flex: 1;
    display: flex;
    align-items: flex-end;
  }
  .slot span {
    width: 100%;
    background: var(--accent-ink);
  }
  .slot:hover span {
    background: var(--accent);
  }
  .notes {
    margin: 16px 0 0;
    padding: 0;
    list-style: none;
    font-size: var(--fs-body-sm);
  }
  .notes li {
    padding: 5px 0;
  }
  .strap {
    margin: 14px 0 0;
    font-size: var(--fs-body-sm);
    color: var(--text-muted);
  }
</style>
