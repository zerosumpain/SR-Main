<script lang="ts">
  /**
   * One journey, opened: its route, what happened in order, the pace and (from a
   * watch) the heart, what it was worth in movement, and how it sits against the
   * other times the same person made it.
   */
  import HomeFrame from '$lib/components/home/HomeFrame.svelte';
  import PeopleNav from '$lib/components/home/PeopleNav.svelte';
  import DayMap from '$lib/components/home/DayMap.svelte';
  import KpiStrip from '$lib/components/home/people/KpiStrip.svelte';
  import TripRows from '$lib/components/home/people/TripRows.svelte';
  import TripTrace from '$lib/components/home/people/TripTrace.svelte';
  import { categoryLabel, type Category } from '$lib/home/presence/patterns';
  import { clock, dayLabel, hhmm, mins } from '$lib/components/home/people/format';
  import type { PageData } from './$types';

  let { data }: { data: PageData } = $props();

  const t = $derived(data.trip);
  const u = $derived(data.usual);
  const nameOf = (s: string) => data.names[s] ?? s;
  const listed = (xs: string[]) => (xs.length < 2 ? (xs[0] ?? '') : `${xs.slice(0, -1).join(', ')} and ${xs.at(-1)}`);
  /** The day too, when it was another one. */
  const other = (ts: number) => (dayLabel(ts) === dayLabel(t.start) ? '' : dayLabel(ts));
  const metOnly = $derived(t.met.filter((s) => !t.with.includes(s)));
  const HOW = { walk: 'on foot', active: 'on foot or by bike', vehicle: 'by car or train' } as const;
  const about = $derived(t.timing === 'seen' ? '' : 'about ');
  let at = $state<number | null>(null);
  const cursor = $derived.by(() => {
    if (at == null || !data.points.length) return null;
    const p = data.points.reduce((a, b) => (Math.abs(b[2] - at!) < Math.abs(a[2] - at!) ? b : a));
    return Math.abs(p[2] - at) <= 180 ? p : null;
  });
  const speeds = $derived(data.points.map((p): [number, number] => [p[2], p[5] * 3.6]));
  const moved = $derived(speeds.some(([, v]) => v > 1));
  const kmh = $derived(t.minutes ? (t.km / t.minutes) * 60 : 0);
  const vs = (n: number | null, more: string, less: string) => (n == null ? null : Math.abs(n) < 2 ? 'as usual' : `${mins(Math.abs(n))} ${n > 0 ? more : less} than usual`);
  const kpis = $derived([
    { label: 'Took', value: `${about}${mins(t.minutes)}`, sub: u.minutes ? `usually ${mins(u.minutes.median)}` : 'not made often enough to compare', note: vs(u.slower, 'longer', 'quicker'), tone: u.slower != null && u.slower > 5 ? ('watch' as const) : null },
    { label: 'Distance', value: `${t.km < 10 ? t.km.toFixed(1) : Math.round(t.km)} km`, sub: `${Math.round(kmh)} km/h door to door` },
    { label: 'Left', value: `${about}${hhmm(t.leftMin)}`, sub: dayLabel(t.start) },
    ...(t.loop ? [{ label: 'Got as far as', value: `${t.reachKm} km`, sub: `from ${t.fromName}` }] : [{ label: 'Stayed', value: t.open ? 'Still there' : t.stay == null ? '—' : mins(t.stay), sub: u.stay ? `usually ${mins(u.stay.median)}` : t.stay == null ? 'the trail does not say' : 'before going on', note: vs(u.stay?.diff ?? null, 'longer', 'shorter') }]),
    { label: 'Travelling', value: t.with.length ? `${t.with.length + 1} of them` : 'Alone', sub: t.with.length ? `with ${listed(t.with.map(nameOf))}` : 'as far as the phones show' },
  ]);
  const health = $derived([
    t.activeMins ? { k: 'On foot or bike', v: `${t.activeMins} min`, s: data.day?.active ? `of ${data.day.active} that day, away from home` : '' } : null,
    data.steps ? { k: 'Steps, worked out', v: `about ${data.steps.toLocaleString('en-GB')}`, s: data.daySteps ? `the phone counted ${data.daySteps.toLocaleString('en-GB')} all day` : 'from the minutes on foot' } : null,
    t.how === 'vehicle' ? { k: 'Sitting', v: mins(t.minutes), s: data.day ? `${mins(data.day.vehicle)} in all that day` : '' } : null,
    t.daylightMins ? { k: 'In daylight', v: mins(t.daylightMins), s: t.how === 'vehicle' ? 'through a window' : 'outdoors' } : null,
    t.stayActiveMins ? { k: 'On foot while there', v: mins(t.stayActiveMins), s: t.toName } : null,
    data.health?.heart ? { k: 'Heart rate', v: `${data.health.heart.average} bpm`, s: `highest ${Math.round(data.health.heart.highest)}${data.health.heart.resting ? `, resting ${Math.round(data.health.heart.resting)}` : ''}` } : null,
    data.health?.sleepAfter ? { k: 'Slept that night', v: `${data.health.sleepAfter} h`, s: 'from the app' } : null,
  ].filter((x) => x != null));

  // The other times, as dots on one line: minutes along it, this one marked.
  const dots = $derived(u.runs.filter((r) => r.timing !== 'rough').map((r) => ({ id: r.id, m: r.minutes, d: r.start })));
  const far = $derived(Math.max(1, t.minutes, ...dots.map((d) => d.m)) * 1.05);
  const compareHref = $derived(`/home/people/patterns/trips/compare?${new URLSearchParams([t, ...u.runs.slice(0, 3)].map((x) => ['id', x.id]))}`);
  const listHref = $derived(`/home/people/patterns/trips?person=${encodeURIComponent(t.subject)}&place=${encodeURIComponent(t.to)}&from=2020-01-01`);
</script>

<svelte:head><title>{t.loop ? `Out from ${t.fromName}` : `${t.fromName} to ${t.toName}`} — Strange Ramblings</title><meta name="robots" content="noindex" /></svelte:head>

<HomeFrame
  path="/home/people/patterns/trips"
  kicker={`Trips · ${data.person.name} · ${dayLabel(t.start)}`}
  title={t.loop ? [`Out from ${t.fromName}`, 'and back'] : [t.fromName, `to ${t.toName}`]}
  standfirst={`${data.person.name} left ${about}${clock(t.start)}, ${HOW[t.how]}, and ${t.loop ? 'was back' : 'got there'} ${about}${clock(t.end)}${t.with.length ? `, with ${listed(t.with.map(nameOf))}` : ''}.${u.first && !t.loop ? ' The first time anyone had been.' : ''}`}
  footer={['strangeramblings.com/home/people/patterns/trips', 'Read from the trail', 'Owner · the whole household']}
>
  <PeopleNav active="trips" />
  <KpiStrip cells={kpis} />

  <div class="desk sr-grid" data-kind="cols">
    <section class="card wide" aria-labelledby="map-h">
      <h2 id="map-h">The way</h2>
      {#if data.points.length > 1}
        <DayMap points={data.points} segments={data.segments} {cursor} label={`${data.person.name}'s journey, ${t.fromName} to ${t.toName}`} />
        <p class="strap">Solid where the phone was recording, dashed where it slept and the road is not known. {data.points.length} readings.</p>
      {:else}
        <p class="strap">The phone slept through this one. That they were at {t.fromName}, then at {t.toName}, is known; the way between is not.</p>
      {/if}
      {#if moved}<TripTrace points={speeds} from={t.start / 1000} to={t.end / 1000} unit="km/h" label="Speed" {at} onat={(x) => (at = x)} />{/if}
      {#if data.health?.heart}<TripTrace points={data.health.heart.bins} from={t.start / 1000} to={t.end / 1000} unit="bpm" label="Heart rate" {at} onat={(x) => (at = x)} gapSeconds={600} />{/if}
    </section>

    <section class="card" aria-labelledby="order-h">
      <h2 id="order-h">In order</h2>
      <ol class="order">
        {#if data.before}<li class="dim"><time>{clock(data.before.end)}</time><span>Got to {data.before.toName} <a href="/home/people/patterns/trips/{data.before.id}">The journey before</a>{#if other(data.before.end)}<small>{other(data.before.end)}</small>{/if}</span></li>{/if}
        <li><time>{clock(t.start)}</time><span>Left {t.fromName}{#if t.timing === 'rough'}<small>worked out: the phone was quiet</small>{/if}</span></li>
        {#each t.via as id, i (i)}<li><time>·</time><span>Passed {data.places[id]?.name ?? 'a place you know'}</span></li>{/each}
        {#if t.stoppedMins >= 5}<li><time>·</time><span>Still for {mins(t.stoppedMins)} on the way</span></li>{/if}
        <li><time>{clock(t.end)}</time><span>{t.loop ? `Back at ${t.fromName}` : `Got to ${t.toName}`}{#if !t.loop}<small>{categoryLabel(t.category as Category)}</small>{/if}</span></li>
        {#each t.stops as s (s.start)}<li><time>{clock(s.start)}</time><span>{s.name} for {mins(s.minutes)}<small>{categoryLabel(s.category as Category)}</small></span></li>{/each}
        {#if data.after}<li class="dim"><time>{clock(data.after.start)}</time><span>Left {data.after.fromName} for {data.after.toName} <a href="/home/people/patterns/trips/{data.after.id}">The journey after</a>{#if other(data.after.start)}<small>{other(data.after.start)}</small>{/if}</span></li>{/if}
      </ol>
      {#if metOnly.length}<p class="strap">Also there at the same time: {listed(metOnly.map(nameOf))}.</p>{/if}
    </section>

    <section class="card" aria-labelledby="worth-h">
      <h2 id="worth-h">What it was worth</h2>
      {#if health.length}
        <dl class="worth">{#each health as h (h.k)}<div><dt>{h.k}</dt><dd>{h.v}<small>{h.s}</small></dd></div>{/each}</dl>
        <p class="strap">Worked out from the movement, except heart rate, sleep and the day's steps, which come from the app.</p>
      {:else}<p class="strap">Nothing to say of this one.</p>{/if}
    </section>

    <section class="card wide" aria-labelledby="usual-h">
      <h2 id="usual-h">Against the other times</h2>
      {#if u.minutes && dots.length}
        <div class="strip" role="img" aria-label={`${dots.length} other runs, from ${mins(Math.min(...dots.map((d) => d.m)))} to ${mins(Math.max(...dots.map((d) => d.m)))}; usually ${mins(u.minutes.median)}. This one took ${mins(t.minutes)}.`}>
          <span class="most" style:left={`${(u.minutes.low / far) * 100}%`} style:width={`${((u.minutes.high - u.minutes.low) / far) * 100}%`}></span>
          {#each dots as d (d.id)}<a class="dot" href="/home/people/patterns/trips/{d.id}" tabindex="-1" style:left={`${(d.m / far) * 100}%`} title={`${dayLabel(d.d)}: ${mins(d.m)}`} aria-hidden="true"></a>{/each}
          <span class="dot this" style:left={`${(t.minutes / far) * 100}%`} title={`This one: ${mins(t.minutes)}`}></span>
        </div>
        <p class="strap">Each dot is another time, by how long it took, from nothing on the left to {mins(far)} on the right. The orange one is this. The band holds most of them: {mins(u.minutes.low)} to {mins(u.minutes.high)}.</p>
      {/if}
      {#if u.runs.length}
        <TripRows trips={u.runs.slice(0, 8)} names={data.names} showPerson={false} />
        <p class="strap"><a href={compareHref}>Compare this with the last {Math.min(3, u.runs.length)}, side by side</a>, and every run by who, day and time.</p>
        <p class="strap">{data.runCount} other {data.runCount === 1 ? 'time' : 'times'}. <a href={listHref}>Every journey to or from {t.toName}</a></p>
      {:else}<p class="strap">The only time {data.person.name} has gone this way.</p>{/if}
    </section>

    {#if data.others.length}
      <section class="card wide" aria-labelledby="others-h">
        <h2 id="others-h">The others who were there</h2>
        <TripRows trips={data.others} names={data.names} grouped={false} />
      </section>
    {/if}
  </div>
</HomeFrame>

<style>
  .desk {
    display: grid;
    --cols: 2;
    gap: 0;
  }
  .card {
    padding: 22px clamp(16px, 3vw, 44px) 26px;
    border-right: 1px solid var(--line);
    border-bottom: 1px solid var(--line);
    min-width: 0;
  }
  .card.wide {
    grid-column: 1 / -1;
  }
  h2 {
    margin: 0 0 12px;
    font: var(--fs-display-xs) var(--font-display);
  }
  .strap {
    margin: 10px 0 14px;
    font-size: var(--fs-body-sm);
    color: var(--text-muted);
  }
  a {
    color: var(--accent-text);
  }
  small {
    display: block;
    font: var(--fs-label-xs) var(--font-mono);
    color: var(--text-muted);
  }
  .order {
    list-style: none;
    margin: 0;
    padding: 0;
  }
  .order li {
    display: grid;
    grid-template-columns: 60px minmax(0, 1fr);
    gap: 12px;
    padding: 8px 0;
    border-top: 1px solid var(--line);
  }
  .order time {
    font: 600 var(--fs-label) var(--font-mono);
    font-variant-numeric: tabular-nums;
    padding-top: 2px;
  }
  .order .dim {
    color: var(--text-muted);
  }
  .worth {
    margin: 0;
  }
  .worth div {
    display: flex;
    justify-content: space-between;
    gap: 12px;
    padding: 8px 0;
    border-top: 1px solid var(--line);
  }
  dd {
    margin: 0;
    text-align: right;
    font-weight: 700;
  }
  dd small {
    font-weight: 400;
  }
  .strip {
    position: relative;
    height: 44px;
    border-bottom: 1px solid var(--line-strong);
  }
  .most {
    position: absolute;
    top: 8px;
    bottom: 8px;
    background: color-mix(in srgb, var(--accent-ink) 16%, var(--bg));
  }
  .dot {
    position: absolute;
    top: 50%;
    width: 10px;
    height: 10px;
    margin: -7px 0 0 -7px;
    border-radius: 50%;
    background: var(--accent-ink);
    border: 2px solid var(--bg);
    box-sizing: content-box;
  }
  .dot.this {
    width: 16px;
    height: 16px;
    margin: -10px 0 0 -10px;
    background: var(--accent);
  }
  a:focus-visible {
    outline: 2px solid var(--accent);
    outline-offset: 2px;
  }
  @media (max-width: 900px) {
    .desk {
      grid-template-columns: minmax(0, 1fr); --cols: 1;
    }
    .card {
      border-right: 0;
    }
  }
</style>
