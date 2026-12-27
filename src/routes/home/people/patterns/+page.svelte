<script lang="ts">
  /**
   * /home/people/patterns — what the family does, and what it is likely to do
   * next. First the forecast: the next seven days, what changed, where next, the
   * diary as jkai read it, and how often all of it has been right. Then the
   * ninety days it is worked out from: the shape of each person's day, where the time goes by kind of place, who is
   * with whom, each person's destinations, their routines and outings, their steps against where they
   * went, their rhythm, and the weeks. Built nightly; this page only draws
   * the stored report, narrowed by `?person=`.
   */
  import { enhance } from '$app/forms';
  import HomeFrame from '$lib/components/home/HomeFrame.svelte';
  import PeopleNav from '$lib/components/home/PeopleNav.svelte';
  import KpiStrip from '$lib/components/home/people/KpiStrip.svelte';
  import PeopleFilterBar from '$lib/components/home/people/PeopleFilterBar.svelte';
  import DepartureHeat from '$lib/components/home/people/DepartureHeat.svelte';
  import PatternTimeOfDay from '$lib/components/home/people/PatternTimeOfDay.svelte';
  import PlaceMapDialog, { type MapPlace } from '$lib/components/home/people/PlaceMapDialog.svelte';
  import PatternTogether from '$lib/components/home/people/PatternTogether.svelte';
  import PatternPlaces from '$lib/components/home/people/PatternPlaces.svelte';
  import PatternSteps from '$lib/components/home/people/PatternSteps.svelte';
  import PatternStepsCompare from '$lib/components/home/people/PatternStepsCompare.svelte';
  import PatternHabits from '$lib/components/home/people/PatternHabits.svelte';
  import ActivityImplied from '$lib/components/home/people/ActivityImplied.svelte';
  import TripRows from '$lib/components/home/people/TripRows.svelte';
  import WeekAhead from '$lib/components/home/people/WeekAhead.svelte';
  import DiaryRead from '$lib/components/home/people/DiaryRead.svelte';
  import ForecastInsights from '$lib/components/home/people/ForecastInsights.svelte';
  import ForecastScore from '$lib/components/home/people/ForecastScore.svelte';
  import HolidayForm from '$lib/components/home/people/HolidayForm.svelte';
  import PatternMonths from '$lib/components/home/people/PatternMonths.svelte';
  import { GROUPS, categoryLabel, groupOf, type Group } from '$lib/home/presence/patterns';
  import { dayLabel } from '$lib/components/home/people/format';
  import { emphasise } from '$lib/components/home/people/emphasis';
  import type { ActionData, PageData } from './$types';

  let { data, form }: { data: PageData; form: ActionData } = $props();

  const report = $derived(data.report);
  const names = $derived(Object.fromEntries((report?.people ?? []).map((p) => [p.subject, p.displayName])));
  const focus = $derived(report?.people.find((p) => p.subject === data.person) ?? null);
  const shown = $derived(focus ? [focus] : (report?.people ?? []));
  // A report built before habits existed has none: the card waits for the next build.
  const habits = $derived(focus ? focus.habits : report?.household.habits);
  // The pop-up map. Reports built before places carried their geometry have none: no button.
  let mapPlace = $state<MapPlace | null>(null);
  const showPlace = (p: { name: string; type?: string | null; category: Parameters<typeof categoryLabel>[0]; lat?: number; lon?: number; radiusM?: number }) => {
    if (p.lat == null || p.lon == null || !p.radiusM) return;
    mapPlace = { name: p.name, detail: p.type ?? categoryLabel(p.category), lat: p.lat, lon: p.lon, radiusM: p.radiusM };
  };
  const mappable = (p: { radiusM?: number }) => !!p.radiusM;
  // Reports built before the split have no `inside`.
  const inside = $derived((focus ? focus.inside : report?.household.inside) ?? []);
  const pct = (n: number) => `${Math.round(n * 100)}%`;
  const n = (v: number | null | undefined) => (v == null ? '—' : v.toLocaleString('en-GB'));
  const hrefFor = (next: { person?: string | null }) => (next.person ? `?person=${encodeURIComponent(next.person)}` : '?');

  /** The trips under a figure: everybody's, or the picked person's, over the report's window. */
  const tripsHref = (q: Record<string, string | number | null | undefined>) => {
    const all = { person: data.person, from: report?.from.slice(0, 10), ...q };
    return `/home/people/patterns/trips?${new URLSearchParams(Object.entries(all).filter(([, v]) => v != null && v !== '').map(([k, v]) => [k, String(v)]))}`;
  };
  const activity = $derived(data.activity.filter((a) => !focus || a.subject === focus.subject));
  const weekEnd = (week: string) => new Date(Date.parse(`${week}T12:00:00Z`) + 6 * 86_400_000).toISOString().slice(0, 10);

  const findings = $derived(
    // A person's own copy of a household line shows only when they are picked; the household line only when nobody is.
    (report?.findings ?? [])
      .filter((f) => (focus ? (f.subject === focus.subject || (f.subject == null && f.only !== 'household')) : f.only !== 'person'))
      .slice(0, focus ? 8 : 10),
  );

  const kpis = $derived.by(() => {
    if (!report) return [];
    const ps = shown;
    const sum = (f: (p: (typeof ps)[number]) => number) => ps.reduce((a, p) => a + f(p), 0);
    const steps = ps.filter((p) => p.steps.homeDay != null && p.steps.outDay != null);
    const gap = steps.length ? Math.round(steps.reduce((a, p) => a + (p.steps.outDay! - p.steps.homeDay!), 0) / steps.length) : null;
    const pair = focus ? report.together.pairs.filter((p) => p.a === focus.subject || p.b === focus.subject)[0] : report.together.pairs[0];
    return [
      { label: 'Seen', value: pct(sum((p) => p.coverage) / Math.max(1, ps.length)), sub: `of ${report.days} days, on average` },
      { label: 'Places', value: String(focus ? focus.distinctPlaces : new Set(ps.flatMap((p) => p.places.map((x) => x.placeId))).size), sub: 'stayed at for 10 min or more' },
      { label: 'Hours out', value: n(Math.round(sum((p) => p.awayHours))), sub: `${n(Math.round(sum((p) => p.travelHours)))} h travelling, ${n(sum((p) => p.trips))} journeys` },
      { label: 'Steps a day out', value: gap == null ? '—' : `+${n(gap)}`, sub: 'against a day at home' },
      ...(pair ? [{ label: 'Most together', value: `${Math.round(pair.outHours)} h`, sub: `${names[pair.a]} and ${names[pair.b]}, out` }] : []),
    ];
  });

  /** Away time by the page's colour groups, for the "where the time goes" bars. */
  const FILL: Record<Group, string> = {
    home: 'color-mix(in srgb, var(--text-primary) 13%, var(--surface-card))',
    duty: 'var(--chart-cat-1)',
    family: 'var(--chart-cat-3)',
    far: 'var(--chart-cat-4)',
    about: 'var(--chart-cat-2)',
    travel: 'var(--text-secondary)',
  };
  const AWAY = GROUPS.filter((g) => g.id !== 'home');
  function awayBars(p: (typeof shown)[number]) {
    const by = new Map<Group, number>();
    for (const c of p.categories) if (c.category !== 'home') by.set(groupOf(c.category), (by.get(groupOf(c.category)) ?? 0) + c.hours);
    by.set('travel', p.travelHours);
    const total = [...by.values()].reduce((a, b) => a + b, 0) || 1;
    return AWAY.filter((g) => by.get(g.id)).map((g) => ({ ...g, hours: by.get(g.id)!, share: by.get(g.id)! / total }));
  }

  const VIEWS = [{ id: 'forecast', label: 'The next seven days' }, { id: 'changes', label: 'What changed' }, { id: 'score', label: 'How often it is right' }, { id: 'diary', label: 'The diary' }, { id: 'patterns', label: 'Patterns' }];
  const goTo = (id: string) => { document.getElementById(id)?.scrollIntoView({ block: 'start' }); history.replaceState(history.state, '', `#${id}`); };
  const unsure = $derived(data.diary?.filter((i) => !i.reading?.sure).length ?? 0);

  const summary = $derived(
    report
      ? [
          ...(data.scorecard?.next.precision == null ? [] : [{ label: 'Right', value: pct(data.scorecard.next.precision), sub: `next moves, ${data.scorecard.days} days` }]),
          { label: 'Diary', value: String((data.diary ?? []).filter((i) => i.reading?.sure && i.reading.effect !== 'ignore').length), sub: unsure ? `entries used, ${unsure} to settle` : 'entries used' },
          { label: 'Window', value: `${report.days}d`, sub: `${dayLabel(report.from)} to ${dayLabel(report.to)}` },
          { label: 'Built', value: dayLabel(report.generatedAt), sub: 'nightly at 2am' },
        ]
      : [],
  );
  const weekPeak = $derived(Math.max(1, ...shown.flatMap((p) => p.weekly.map((w) => w.awayHours))));
  const stepPeak = $derived(Math.max(1, ...shown.flatMap((p) => p.weekly.map((w) => w.steps ?? 0))));
</script>

<svelte:head><title>Patterns and forecast — Strange Ramblings</title><meta name="robots" content="noindex" /></svelte:head>

<HomeFrame
  path="/home/people/patterns"
  kicker="Home · People / Patterns &amp; forecast"
  title={['How the family moves,', 'and what comes next']}
  standfirst="Where everyone is likely to be this week, from ninety days of what they have done and from the family diary, which jkai reads for school holidays, trips and days off and clears of noise. Then the patterns it comes from."
  {summary}
  tabs={VIEWS}
  ontab={goTo}
  footer={['strangeramblings.com/home/people/patterns', 'Rebuilt nightly from the trail and the app', 'Owner · the whole household']}
>
  <PeopleNav active="patterns" />
  {#if report}
    <PeopleFilterBar people={report.people.map((p) => ({ subject: p.subject, label: p.displayName }))} person={data.person} days={report.days} windows={[]} {hrefFor} checkedAt={null} />
    <KpiStrip cells={kpis} />
  {/if}

  <div class="desk sr-grid" data-kind="cols">
    {#if !report}
      <section class="card wide">
        <p class="kicker">Not built yet</p>
        <h2>The patterns are built at 2am</h2>
        <p class="strap">The first build reads ninety days of trail and each person's daily steps; it takes under a minute.</p>
      </section>
    {:else}
      <section class="card wide" aria-labelledby="find-h">
        <p class="kicker">Worth knowing</p>
        <h2 id="find-h">{focus ? `${focus.displayName}, in a few lines` : 'The household, in a few lines'}</h2>
        {#if findings.length}
          <ol class="finds">
            {#each findings as f, i (i)}
              <li class:lead={i === 0}>{#each emphasise(f.text) as seg, j (j)}{#if seg.key}<strong>{seg.text}</strong>{:else}{seg.text}{/if}{/each}</li>
            {/each}
          </ol>
        {:else}
          <p class="strap quiet">Nothing stands out yet.</p>
        {/if}
      </section>

      <section class="card wide" id="forecast" aria-labelledby="wa-h">
        <p class="kicker">The next seven days</p>
        <h2 id="wa-h">Where {focus ? focus.displayName : 'everyone'} is likely to be</h2>
        {#if data.ahead}
          <p class="strap">From what {focus ? 'they have' : 'each person has'} done on days like these, recent weeks counting for more, and from the family diary as jkai reads it: no school run in the holidays, nothing expected of anyone who is away.</p>
          <WeekAhead ahead={data.ahead} names={data.names} places={data.placeNames} person={data.person} />
        {:else}
          <p class="strap quiet">Not built yet. It is built at 2am.</p>
        {/if}
      </section>

      <span id="changes" class="anchor"></span>
      {#await data.odds}
        <ForecastInsights changes={data.changes} odds={[]} health={data.health} names={data.everyone} isOwner digestAt={data.digestAt} top1={data.scorecard?.odds?.top1 ?? null} />
      {:then odds}
        <ForecastInsights changes={data.changes} odds={odds ?? []} health={data.health} names={data.everyone} isOwner digestAt={data.digestAt} top1={data.scorecard?.odds?.top1 ?? null} />
      {/await}

      <section class="card" id="score" aria-labelledby="sc-h">
        <p class="kicker">Scorecard</p>
        <h2 id="sc-h">How often the forecast is right</h2>
        <ForecastScore card={data.scorecard} names={data.everyone} />
      </section>

      <section class="card wide" id="diary" aria-labelledby="di-h">
        <p class="kicker">The diary</p>
        <h2 id="di-h">What jkai made of what is coming</h2>
        <p class="strap">Every entry in the family calendar and the trip planner for the next two months, and any gone by that still needs your word. What you have told jkai settles it; anything it is not sure of waits for you and changes nothing until then. Your word stands, and jkai remembers it.</p>
        {#if form && 'ruled' in form}<p class="strap" role="status">Saved: “{form.ruled}”. The next seven days follow it now.</p>{/if}
        {#if form && 'diaryError' in form}<p class="strap" role="alert">Not saved: {form.diaryError}</p>{/if}
        {#if data.diary}<DiaryRead items={data.diary} names={data.everyone} today={data.today} />{:else}<p class="strap" role="alert">The diary could not be read just now, so the forecast is going by habit alone.</p>{/if}
        <h3>Days off school the diary does not say</h3>
        <HolidayForm holidays={data.holidays} today={data.today} {form} />
      </section>

      <span id="patterns" class="anchor"></span>
      {#if data.latest.length}
        <section class="card wide" aria-labelledby="lt-h">
          <p class="kicker">Trips</p>
          <h2 id="lt-h">The latest journeys</h2>
          <TripRows trips={data.latest} names={data.names} showPerson={!focus} limit={8} />
          <p class="strap more"><a href={tripsHref({})}>Every journey, with filters</a></p>
        </section>
      {/if}

      {#if activity.length}
        <section class="card wide" aria-labelledby="ac-h">
          <p class="kicker">Health, implied</p>
          <h2 id="ac-h">What the movement says about it</h2>
          <ActivityImplied people={activity} names={data.names} />
        </section>
      {/if}

      <section class="card wide" aria-labelledby="shape-h">
        <p class="kicker">Times of day</p>
        <h2 id="shape-h">The shape of {focus ? `${focus.displayName}'s` : 'everyone’s'} day</h2>
        <p class="strap">Pick one kind of place or several (each button shows the total time there): each chart is the share of every hour {focus ? `${focus.displayName}` : 'each person'} spent at any of them, weekdays against weekends, all on one scale. Hover, or use the arrow keys, to read an hour.</p>
        <PatternTimeOfDay people={shown} />
      </section>

      <section class="card" aria-labelledby="where-h">
        <p class="kicker">Destinations by kind</p>
        <h2 id="where-h">Where the time out goes</h2>
        <p class="strap">Hours away from home by kind of place, and the time on the road between. Kind comes from the place's name and type; unnamed stops count as out and about.</p>
        <ul class="aw">
          {#each shown as p (p.subject)}
            {@const bars = awayBars(p)}
            <li>
              <span class="aw-name">{p.displayName}<small>{Math.round(p.awayHours)} h out · {pct(p.homeShare)} home</small></span>
              <span class="aw-bar" role="img" aria-label={bars.map((b) => `${b.label} ${pct(b.share)}`).join(', ')}>
                {#each bars as b (b.id)}<span style:width={`${b.share * 100}%`} style:background={FILL[b.id]} title={`${b.label}: ${Math.round(b.hours)} h (${pct(b.share)})`}></span>{/each}
              </span>
            </li>
          {/each}
        </ul>
        <ul class="aw-legend" aria-label="Legend">{#each AWAY as g (g.id)}<li><span class="sw" style:background={FILL[g.id]}></span>{g.label}</li>{/each}</ul>
        <h3>By kind of place{focus ? '' : ', the household'}</h3>
        <table class="kinds">
          <thead><tr><th scope="col">Kind</th><th scope="col">Hours</th><th scope="col">Visits</th>{#if !focus}<th scope="col">People</th>{/if}</tr></thead>
          <tbody>
            {#each focus ? focus.categories.map((c) => ({ ...c, people: 1 })) : report.household.categories as c (c.category)}
              <tr><th scope="row">{#if c.category === 'home'}{categoryLabel(c.category)}{:else}<a href={tripsHref({ category: c.category })}>{categoryLabel(c.category)}</a>{/if}</th><td>{n(Math.round(c.hours))}</td><td>{c.visits}</td>{#if !focus}<td>{c.people}</td>{/if}</tr>
            {/each}
          </tbody>
        </table>
      </section>

      <section class="card" aria-labelledby="tg-h">
        <p class="kicker">Clusters</p>
        <h2 id="tg-h">Who is with whom</h2>
        <PatternTogether together={report.together} {names} focus={data.person} />
      </section>

      <section class="card wide" aria-labelledby="pl-h">
        <p class="kicker">Destinations</p>
        {#if focus}
          <h2 id="pl-h">Where {focus.displayName} goes</h2>
          <p class="strap">Most time first. “Way in” is the journey that arrived (and how often it was on foot); “× stay” is the stay against that journey. Steps are an estimate: the day’s steps above a day at home, shared out by minutes on foot.</p>
          <PatternPlaces person={focus} {names} onplace={showPlace} tripsFor={(p) => tripsHref({ place: p.placeId.split('#')[0] })} />
        {:else}
          <h2 id="pl-h">The places the household shares</h2>
          <p class="strap">Away from home, somewhere two or more people stay. Pick a person above for their own destinations in full.</p>
          <ul class="rows">
            {#each report.household.shared as s (s.placeId)}
              <li><span>{#if mappable(s)}<button type="button" class="place-btn" onclick={() => showPlace(s)} title="Show on a map">{s.name}</button>{:else}<strong>{s.name}</strong>{/if}<small>{s.type ?? categoryLabel(s.category)} · {s.people.map((x) => names[x] ?? x).join(', ')}</small></span><span class="num"><a href={tripsHref({ place: s.placeId })}>{s.visits} visits</a> · {Math.round(s.hours)} h</span></li>
            {/each}
          </ul>
        {/if}
        {#if inside.length}
          <h3>Inside the big places</h3>
          <p class="strap">The cafés and shops inside places like Town, where someone sat still beside one: named when it was clearly the nearest.</p>
          <ul class="rows">
            {#each inside.slice(0, 12) as s (s.placeId)}
              <li>
                <span>{#if mappable(s)}<button type="button" class="place-btn" onclick={() => showPlace(s)} title="Show on a map">{s.name}</button>{:else}<strong>{s.name}</strong>{/if}<small>{s.type ?? categoryLabel(s.category)} · {focus ? `usually ${s.arrives}, for ${s.medianStay} min` : s.people.map((x) => names[x] ?? x).join(', ')}</small></span>
                <span class="num">{s.visits} {s.visits === 1 ? 'visit' : 'visits'}</span>
              </li>
            {/each}
          </ul>
        {/if}
      </section>

      {#if habits}
        <section class="card wide" aria-labelledby="hb-h">
          <p class="kicker">Habits</p>
          <h2 id="hb-h">{focus ? `${focus.displayName}'s routines and outings` : 'The household’s routines and outings'}</h2>
          <p class="strap">{focus ? '' : 'People out together count as one outing, and a day counts once whoever went. '}A routine needs three dates and at least a third of that weekday's seen days. A café or a shop inside a big place like Town counts as a stop of its own when someone sat still beside it (fifteen minutes for a meal, ten for a shop), named when it is clearly the nearest; the map of what is where is © OpenStreetMap contributors.</p>
          <PatternHabits {habits} who={focus ? focus.displayName : 'the household'} tripsFor={(x) => tripsHref({ category: x.category, weekday: x.weekday })} />
        </section>
      {/if}

      <section class="card wide" aria-labelledby="st-h">
        <p class="kicker">Steps</p>
        <h2 id="st-h">Who walks, and what going out does to it</h2>
        <p class="strap">Daily steps from the app, person by person: the average day, weekdays against weekends, and the week day by day.</p>
        <PatternStepsCompare people={report.people} {focus} />
        <h3>A day at home against a day out</h3>
        <p class="strap">The same steps against the days' movement. Only days the trail saw for 16 hours or more are compared, and a day with a stay more than 80 km from home (a holiday, a long day trip) counts only as "far from home", never towards the others.</p>
        <PatternSteps people={report.people} {focus} />
      </section>

      <section class="card wide" aria-labelledby="rh-h">
        <p class="kicker">Rhythm</p>
        <h2 id="rh-h">Habits, side by side</h2>
        <div class="rh-wrap">
          <table class="rh">
            <thead>
              <tr>
                <th scope="col">Person</th><th scope="col">First out<small>wkdy · wknd</small></th><th scope="col">Home by<small>wkdy · wknd</small></th>
                <th scope="col">Days in<small>never left</small></th><th scope="col">Habit<small>usual place for the hour</small></th>
                <th scope="col">Roams<small>weekly radius</small></th><th scope="col">Farthest</th><th scope="col">Places<small>new in 4 wk</small></th>
                <th scope="col">Out alone</th><th scope="col">Journeys<small>median · on foot</small></th>
              </tr>
            </thead>
            <tbody>
              {#each report.people as p (p.subject)}
                <tr class:lit={focus?.subject === p.subject}>
                  <th scope="row"><a href={hrefFor({ person: p.subject })} data-sveltekit-noscroll>{p.displayName}</a><small>seen {pct(p.coverage)}</small></th>
                  <td>{p.firstOut.weekday ?? '—'} · {p.firstOut.weekend ?? '—'}</td>
                  <td>{p.lastHome.weekday ?? '—'} · {p.lastHome.weekend ?? '—'}</td>
                  <td>{p.homeDays}<small>of {p.observedDays}</small></td>
                  <td>{pct(p.predictability)}</td>
                  <td>{p.roamKm} km</td>
                  <td>{p.farthest ? `${n(p.farthest.km)} km` : '—'}<small>{p.farthest?.name ?? ''}</small></td>
                  <td>{p.distinctPlaces}<small>{p.newPlaces} new</small></td>
                  <td>{pct(p.aloneOutShare)}</td>
                  <td>{p.medianTrip} min<small>{pct(p.activeTripShare)} on foot</small></td>
                </tr>
              {/each}
            </tbody>
          </table>
        </div>
        <p class="strap">“Home by” past midnight reads as the evening before. “Habit” is the share of observed time spent where that person most often is at that hour of a weekday or weekend.</p>
      </section>

      <section class="card" aria-labelledby="wk-h">
        <p class="kicker">Trend</p>
        <h2 id="wk-h">Week by week</h2>
        <p class="strap">Hours out of the house each week (open one for its trips), and the week's mean steps — two charts, each on its own scale, shared across people.</p>
        {#each shown as p (p.subject)}
          <div class="wk">
            <span class="wk-name">{p.displayName}</span>
            <div class="wk-charts sr-grid" data-kind="cols">
              <div class="wk-bars" aria-label={`${p.displayName}: hours out by week`} role="group">
                {#each p.weekly as w (w.week)}<a class="wk-plot" class:away={w.away} href={tripsHref({ person: p.subject, from: w.week, to: weekEnd(w.week) })} title={`Week of ${dayLabel(`${w.week}T12:00:00Z`)}: ${w.awayHours} h out, ${w.trips} journeys, ${w.places} places${w.away ? ', with days far from home' : ''}. Open its trips`} aria-label={`${p.displayName}, week of ${dayLabel(`${w.week}T12:00:00Z`)}: ${w.awayHours} hours out, ${w.trips} journeys`}><span style:height={`${(w.awayHours / weekPeak) * 100}%`}></span></a>{/each}
              </div>
              <div class="wk-bars steps" aria-label={`${p.displayName}: mean steps by week`} role="img">
                {#each p.weekly as w (w.week)}<span class="wk-plot" class:away={w.away} class:none={w.steps == null} title={`Week of ${dayLabel(`${w.week}T12:00:00Z`)}: ${w.steps == null ? 'no step count' : `${n(w.steps)} steps a day`}${w.away ? ', with days far from home' : ''}`}><span style:height={`${((w.steps ?? 0) / stepPeak) * 100}%`}></span></span>{/each}
              </div>
            </div>
          </div>
        {/each}
        <p class="wk-key"><span class="sw out"></span>Hours out <span class="sw stp"></span>Steps a day <span class="sw far"></span>Week with days far from home <span class="sw none"></span>No step count</p>
      </section>

      {#if report.history?.months.length}
        <section class="card wide" aria-labelledby="mo-h">
          <p class="kicker">Month by month</p>
          <h2 id="mo-h">How the months compare</h2>
          <p class="strap">Each calendar month summed on its own and kept for good, so this grows as the months go by. Hours out are per day, leaving out days far from home; a month is compared with the one before only once both are over, and only for someone the same tracker saw in both.</p>
          <PatternMonths history={report.history} focus={data.person} />
        </section>
      {/if}

      <section class="card" aria-labelledby="dep-h">
        <p class="kicker">Departures</p>
        <h2 id="dep-h">When the house empties</h2>
        <DepartureHeat grid={report.household.departures} />
        <form method="POST" action="?/rebuild" use:enhance class="rebuild">
          <button class="row-link" type="submit">Rebuild now</button>
          <span class="strap">Built {dayLabel(report.generatedAt)}. A rebuild takes under a minute.</span>
          {#if form && 'rebuilt' in form}<span class="strap" role="status">Rebuilt for {form.rebuilt} people.</span>{/if}
          {#if form && 'error' in form}<span class="strap" role="alert">Not rebuilt: {form.error}</span>{/if}
        </form>
      </section>
    {/if}
  </div>
</HomeFrame>

<PlaceMapDialog place={mapPlace} onclose={() => (mapPlace = null)} />

<style>
  .anchor {
    grid-column: 1 / -1;
    height: 0;
  }
  .place-btn {
    display: block;
    padding: 0;
    border: 0;
    background: none;
    color: inherit;
    font: 600 var(--fs-body-sm) var(--font-body);
    text-align: left;
    cursor: pointer;
    text-decoration: underline;
    text-decoration-color: var(--line-strong);
    text-underline-offset: 3px;
  }
  .place-btn:hover {
    text-decoration-color: var(--accent);
  }
  .place-btn:focus-visible {
    outline: 2px solid var(--accent);
    outline-offset: 2px;
  }
  .desk {
    width: min(1400px, 100%);
    margin: 0 auto;
    display: grid;
    --cols: 2;
    border-left: 1px solid var(--line);
    gap: 0;
  }
  .card {
    padding: 22px clamp(16px, 2.4vw, 32px) 26px;
    border-right: 1px solid var(--line);
    border-bottom: 1px solid var(--line);
    min-width: 0;
  }
  .card.wide {
    grid-column: 1 / -1;
  }
  @media (max-width: 900px) {
    .desk {
      grid-template-columns: minmax(0, 1fr); --cols: 1;
      border-left: 0;
    }
    .card {
      border-right: 0;
    }
  }
  .kicker {
    margin: 0 0 4px;
    font: 600 var(--fs-label-xs) var(--font-mono);
    letter-spacing: 0.1em;
    text-transform: uppercase;
    color: var(--accent-text);
  }
  h2 {
    margin: 0 0 6px;
    font: var(--fs-display-xs) var(--font-display);
    text-wrap: balance;
  }
  h3 {
    margin: 18px 0 6px;
    font: 600 var(--fs-label) var(--font-mono);
    text-transform: uppercase;
    letter-spacing: 0.08em;
  }
  .strap {
    margin: 0 0 14px;
    font-size: var(--fs-body-sm);
    color: var(--text-muted);

  }
  .quiet {
    font-style: italic;
  }
  small {
    display: block;
    font: var(--fs-label-xs) var(--font-mono);
    color: var(--text-muted);
    font-weight: 400;
  }
  /* Read at a glance: the figures carry the line, so they are bold and in ink;
     the strongest finding leads, larger, across both columns. */
  .finds {
    margin: 0;
    padding-left: 1.6em;
    columns: 2 420px;
    column-gap: 40px;
  }
  .finds li {
    margin-bottom: 12px;
    font-size: var(--fs-body-lg);
    line-height: 1.45;
    break-inside: avoid;
  }
  .finds li::marker {
    font: 600 var(--fs-label) var(--font-mono);
    color: var(--accent-text);
  }
  .finds li.lead {
    column-span: all;
    margin-bottom: 16px;
    padding-bottom: 14px;
    border-bottom: 1px solid var(--line);
    font-size: var(--fs-display-xs);
    line-height: 1.3;
  }
  .finds strong {
    font-weight: 700;
    color: var(--accent-ink);
    font-variant-numeric: tabular-nums;
    white-space: nowrap;
  }
  .aw {
    list-style: none;
    margin: 0;
    padding: 0;
    display: grid;
    gap: 10px;
  }
  .aw li {
    display: grid;
    grid-template-columns: 110px minmax(0, 1fr);
    gap: 10px;
    align-items: center;
  }
  .aw-name {
    font: var(--fs-label) var(--font-mono);
  }
  .aw-bar {
    display: flex;
    gap: 2px;
    height: 16px;
  }
  .aw-bar span {
    min-width: 2px;
    border-radius: 2px;
  }
  .aw-legend,
  .wk-key {
    list-style: none;
    margin: 10px 0 0;
    padding: 0;
    display: flex;
    flex-wrap: wrap;
    gap: 6px 14px;
    font: var(--fs-label-xs) var(--font-mono);
    color: var(--text-secondary);
  }
  .aw-legend li {
    display: flex;
    align-items: center;
    gap: 6px;
  }
  .sw {
    display: inline-block;
    width: 12px;
    height: 12px;
    border-radius: 0;
    vertical-align: -1px;
  }
  .kinds,
  .rh {
    width: 100%;
    border-collapse: collapse;
    font-size: var(--fs-body-sm);
    font-variant-numeric: tabular-nums;
  }
  .kinds th,
  .kinds td,
  .rh th,
  .rh td {
    text-align: left;
    vertical-align: top;
    padding: 6px 8px 6px 0;
    border-bottom: 1px solid var(--line);
  }
  .kinds thead th,
  .rh thead th {
    font: 500 var(--fs-label-xs) var(--font-mono);
    text-transform: uppercase;
    letter-spacing: 0.06em;
    color: var(--text-muted);
    border-bottom: 1px solid var(--line-strong);
  }
  .rh thead th small {
    text-transform: none;
    letter-spacing: 0;
  }
  .rh-wrap {
    overflow-x: auto;
    margin-bottom: 10px;
  }
  .rh {
    min-width: 900px;
  }
  .rh tr.lit th a {
    color: var(--accent-text);
  }
  .rh th a {
    color: inherit;
    font-weight: 700;
  }
  .kinds a,
  .num a,
  .more a {
    color: inherit;
    text-decoration: underline;
    text-decoration-color: var(--line-strong);
    text-underline-offset: 3px;
  }
  .kinds a:hover,
  .num a:hover,
  .more a:hover {
    text-decoration-color: var(--accent);
  }
  .more {
    margin: 14px 0 0;
  }
  .rows {
    list-style: none;
    margin: 0;
    padding: 0;
    border-top: 1px solid var(--line);
    columns: 2 340px;
    column-gap: 32px;
  }
  .rows li {
    display: flex;
    justify-content: space-between;
    gap: 4px 12px;
    padding: 8px 0;
    border-bottom: 1px solid var(--line);
    break-inside: avoid;
  }
  .num {
    font: var(--fs-label) var(--font-mono);
    white-space: nowrap;
  }
  .wk {
    display: grid;
    grid-template-columns: 80px minmax(0, 1fr);
    gap: 10px;
    align-items: center;
    margin-bottom: 10px;
  }
  .wk-name {
    font: var(--fs-label) var(--font-mono);
  }
  .wk-charts {
    display: grid;
    --cols: 2; --cols-phone: 2;
    gap: 14px;
  }
  .wk-bars {
    display: flex;
    gap: 2px;
    height: 36px;
    border-bottom: 1px solid var(--line);
  }
  .wk-plot {
    flex: 1;
    display: flex;
    align-items: flex-end;
  }
  .wk-plot span {
    width: 100%;
    background: var(--accent-ink);
    border-radius: 0;
  }
  .wk-bars.steps .wk-plot span,
  .sw.stp {
    background: var(--accent);
  }
  .sw.out {
    background: var(--accent-ink);
  }
  .wk-bars .wk-plot.away span,
  .sw.far {
    background: var(--chart-cat-4);
  }
  .wk-plot.none {
    border-bottom: 1px dashed var(--line-strong);
  }
  .sw.none {
    background: none;
    border: 1px dashed var(--line-strong);
  }
  .rebuild {
    display: flex;
    flex-wrap: wrap;
    gap: 6px 14px;
    align-items: baseline;
    margin-top: 18px;
  }
  .rebuild .strap {
    margin: 0;
  }
</style>
