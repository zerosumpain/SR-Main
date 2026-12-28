<script lang="ts">
  /**
   * /home/people/patterns/trips — every journey, found by who, where, what kind
   * of place, the weekday, how, and who with. The filters are a plain GET form,
   * so a view is a URL and any figure on the patterns page can link to the trips
   * under it.
   */
  import HomeFrame from '$lib/components/home/HomeFrame.svelte';
  import PeopleNav from '$lib/components/home/PeopleNav.svelte';
  import KpiStrip from '$lib/components/home/people/KpiStrip.svelte';
  import TripRows from '$lib/components/home/people/TripRows.svelte';
  import { CATEGORIES } from '$lib/home/presence/patterns';
  import { dayLabel, hours, mins } from '$lib/components/home/people/format';
  import type { PageData } from './$types';

  let { data }: { data: PageData } = $props();

  const WD = ['Monday', 'Tuesday', 'Wednesday', 'Thursday', 'Friday', 'Saturday', 'Sunday'];
  const q = $derived(data.query);
  const names = $derived(Object.fromEntries(data.people.map((p) => [p.subject, p.name])));
  const day = (d: string) => dayLabel(`${d}T12:00:00Z`);
  const title = $derived([q.person ? names[q.person] : 'Everyone', q.place ? `and ${data.places.find((p) => p.id === q.place)?.name ?? 'a place'}` : ''].filter(Boolean).join(' '));
  const kpis = $derived([
    { label: 'Journeys', value: data.total.toLocaleString('en-GB'), sub: `on ${data.totals.days} days` },
    { label: 'Distance', value: `${data.totals.km.toLocaleString('en-GB')} km`, sub: 'along the readings' },
    { label: 'Travelling', value: hours(data.totals.minutes), sub: data.total ? `${mins(data.totals.minutes / data.total)} a journey` : '' },
    { label: 'On foot or bike', value: hours(data.totals.active), sub: 'of that' },
    { label: 'Together', value: data.total ? `${Math.round((data.totals.shared / data.total) * 100)}%` : '—', sub: 'with someone from home' },
  ]);
  const submit = (e: Event & { currentTarget: HTMLSelectElement | HTMLInputElement }) => e.currentTarget.form?.requestSubmit();
</script>

<svelte:head><title>Trips — Strange Ramblings</title><meta name="robots" content="noindex" /></svelte:head>

<HomeFrame
  path="/home/people/patterns/trips"
  kicker="Home · People / Trips"
  title={['Every journey']}
  standfirst="Who went where, when, how, for how long and who with. Open one for its route, the pace of it and how it compares with the other times."
  footer={['strangeramblings.com/home/people/patterns/trips', 'Read from the trail, kept for good', 'Owner · the whole household']}
>
  <PeopleNav active="trips" />
  <form class="filters" method="GET" data-sveltekit-noscroll data-sveltekit-keepfocus aria-label="Find trips">
    <label>Who<select name="person" value={q.person ?? ''} onchange={submit}><option value="">Everyone</option>{#each data.people as p (p.subject)}<option value={p.subject}>{p.name}</option>{/each}</select></label>
    <label>Place<select name="place" value={q.place ?? ''} onchange={submit}><option value="">Anywhere</option>{#each data.places as p (p.id)}<option value={p.id}>{p.name} ({p.count})</option>{/each}</select></label>
    <label>Kind<select name="category" value={q.category ?? ''} onchange={submit}><option value="">Any kind</option>{#each CATEGORIES as c (c.id)}<option value={c.id}>{c.label}</option>{/each}</select></label>
    <label>Day<select name="weekday" value={q.weekday == null ? '' : String(q.weekday)} onchange={submit}><option value="">Any day</option>{#each WD as d, i (d)}<option value={String(i)}>{d}</option>{/each}</select></label>
    <label>How<select name="how" value={q.how ?? ''} onchange={submit}><option value="">Any way</option><option value="walk">On foot</option><option value="active">On foot or bike</option><option value="vehicle">By car or train</option></select></label>
    <label>With<select name="with" value={q.with ?? ''} onchange={submit}><option value="">Anyone or no one</option>{#each data.people.filter((p) => p.subject !== q.person) as p (p.subject)}<option value={p.subject}>{p.name}</option>{/each}</select></label>
    <label>From<input type="date" name="from" value={q.from} min={data.first} max={q.to} onchange={submit} /></label>
    <label>To<input type="date" name="to" value={q.to} min={q.from} onchange={submit} /></label>
    <noscript><button type="submit">Show</button></noscript>
    <a href="/home/people/patterns/trips">Clear</a>
    <a href="/home/people/patterns/trips/compare">Compare routes</a>
  </form>
  <KpiStrip cells={kpis} />

  <section class="list" aria-labelledby="list-h">
    <h2 id="list-h">{title}, {day(q.from)} to {day(q.to)}</h2>
    {#if data.stale}<p class="strap" role="status">The last two days could not be read just now. What is below is as the last night left it.</p>{/if}
    {#if !data.built}
      <p class="strap">The trip log is built at 2am, and only the last two days are here until then. “Rebuild now” on the patterns page builds it at once.</p>
    {/if}
    {#if data.trips.length}
      <form method="GET" action="/home/people/patterns/trips/compare"><TripRows trips={data.trips} {names} showPerson={!q.person} pick /></form>
      {#if data.total > data.trips.length}<p class="strap">The latest {data.trips.length} of {data.total.toLocaleString('en-GB')} journeys, those made together on one row. Narrow the dates to see earlier ones.</p>{/if}
    {:else}
      <p class="strap">No journeys match. Widen the dates, or clear the filters.</p>
    {/if}
    <p class="strap">A time marked “about” was worked out: the phone was quiet when they left or arrived, so it is taken from the first or last reading and the distance.</p>
  </section>
</HomeFrame>

<style>
  .filters {
    display: flex;
    flex-wrap: wrap;
    align-items: end;
    gap: 10px 14px;
    padding: 14px clamp(16px, 3vw, 44px);
    border-bottom: 1px solid var(--line-strong);
    background: var(--surface-card);
  }
  label {
    display: grid;
    gap: 3px;
    font: 600 var(--fs-label-xs) var(--font-mono);
    color: var(--text-muted);
    min-width: 0;
  }
  select,
  input {
    min-height: 40px;
    max-width: 210px;
    padding: 6px 8px;
    border: 1px solid var(--line-strong);
    border-radius: var(--radius-field);
    background: var(--bg);
    color: var(--text-primary);
    font: var(--fs-body-sm) var(--font-body);
  }
  .filters a {
    padding: 10px 0;
    font-size: var(--fs-body-sm);
    color: var(--accent-text);
  }
  select:focus-visible,
  input:focus-visible,
  a:focus-visible {
    outline: 2px solid var(--accent);
    outline-offset: 2px;
  }
  .list {
    padding: 22px clamp(16px, 3vw, 44px) 30px;
  }
  h2 {
    margin: 0 0 14px;
    font: var(--fs-display-xs) var(--font-display);
    text-wrap: balance;
  }
  .strap {
    margin: 14px 0 0;
    font-size: var(--fs-body-sm);
    color: var(--text-muted);
  }
  @media (max-width: 720px) {
    label {
      flex: 1 1 42%;
    }
    select,
    input {
      max-width: none;
      width: 100%;
    }
  }
</style>
