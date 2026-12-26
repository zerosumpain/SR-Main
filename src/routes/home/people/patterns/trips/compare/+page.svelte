<script lang="ts">
  /**
   * /home/people/patterns/trips/compare — journeys against each other. Up to four
   * side by side (times, speed, who was on them, and both charts), then every run
   * of the route split one way at a time. All of it is in the URL.
   */
  import HomeFrame from '$lib/components/home/HomeFrame.svelte';
  import PeopleNav from '$lib/components/home/PeopleNav.svelte';
  import CompareLines from '$lib/components/home/people/CompareLines.svelte';
  import { ENOUGH, SPLITS, WAYS } from '$lib/home/presence/trip-compare';
  import { clock, dayLabel, hhmm, mins } from '$lib/components/home/people/format';
  import type { PageData } from './$types';

  let { data }: { data: PageData } = $props();

  const HOW = { walk: 'On foot', active: 'On foot or bike', vehicle: 'By car or train' } as const;
  const nameOf = (s: string) => data.names[s] ?? s;
  const side = $derived(data.side.map((s, i) => ({ ...s, n: i + 1, name: `${dayLabel(s.trip.start)}, ${clock(s.trip.start)}` })));
  const drawn = $derived(side.filter((s) => s.steps.length > 2));
  const oneRoute = $derived(side.every((s) => s.trip.from === side[0].trip.from && s.trip.to === side[0].trip.to));
  const about = (t: (typeof side)[number]['trip']) => (t.timing === 'seen' ? '' : 'about ');
  /** The one at the end of the list, when it is there alone: three the same are not three quickest. */
  const alone = (v: Array<number | null>, pick: (...n: number[]) => number) => { const n = v.filter((x): x is number => x != null), end = pick(...n); return n.length > 1 && n.filter((x) => x === end).length === 1 ? end : null; };
  const least = (v: Array<number | null>) => alone(v, Math.min);
  const most = (v: Array<number | null>) => alone(v, Math.max);
  type S = (typeof side)[number];
  const timedMoving = (s: S) => (s.trip.timing === 'rough' ? null : Math.round(s.moving));
  const rows = $derived([
    ...(oneRoute ? [] : [{ k: 'Journey', v: (s: S) => (s.trip.loop ? `Out from ${s.trip.fromName} and back` : `${s.trip.fromName} to ${s.trip.toName}`) }]),
    { k: 'Who', v: (s: S) => s.who.map(nameOf).join(', ') },
    { k: 'How', v: (s: S) => HOW[s.trip.how] },
    { k: 'Left', v: (s: S) => `${about(s.trip)}${clock(s.trip.start)}` },
    { k: 'Got there', v: (s: S) => `${about(s.trip)}${clock(s.trip.end)}` },
    { k: 'Door to door', v: (s: S) => mins(s.trip.minutes) },
    { k: 'Moving', v: (s: S) => mins(s.moving), mark: (s: S) => (timedMoving(s) != null && timedMoving(s) === least(side.map(timedMoving)) ? 'quickest' : '') },
    { k: 'Stopped on the way', v: (s: S) => (s.trip.stoppedMins >= 5 ? mins(s.trip.stoppedMins) : '—') },
    { k: 'Distance', v: (s: S) => `${s.trip.km < 10 ? s.trip.km.toFixed(1) : Math.round(s.trip.km)} km`, mark: (s: S) => (oneRoute && s.trip.km === most(side.map((x) => x.trip.km)) && s.trip.km > Math.min(...side.map((x) => x.trip.km)) * 1.1 ? 'longest way' : '') },
    { k: 'Speed, moving', v: (s: S) => (s.kmh == null ? 'times too rough' : `${Math.round(s.kmh)} km/h`), mark: (s: S) => (s.kmh != null && Math.round(s.kmh) === most(side.map((x) => (x.kmh == null ? null : Math.round(x.kmh)))) ? 'fastest' : '') },
    { k: 'Fastest stretch', v: (s: S) => (s.top == null ? '—' : `${s.top} km/h`) },
    ...(side.some((s) => s.heart != null) ? [{ k: 'Heart rate', v: (s: S) => (s.heart == null ? '—' : `${s.heart} bpm`) }] : []),
    { k: 'Stayed', v: (s: S) => (s.trip.loop || s.trip.category === 'home' ? '—' : s.trip.open ? 'still there' : s.trip.stay == null ? '—' : mins(s.trip.stay)) },
  ] as Array<{ k: string; v: (s: S) => string; mark?: (s: S) => string }>);

  const far = $derived(Math.max(1, ...data.groups.flatMap((g) => [...g.dots.map((d) => d.m), g.minutes?.high ?? 0])) * 1.04);
  const href = (q: Record<string, string | null>) => {
    const p = new URLSearchParams();
    for (const s of data.side) if (!('from' in q)) p.append('id', s.trip.id);
    for (const [k, v] of Object.entries({ from: data.route?.from ?? null, to: data.route?.to ?? null, person: data.person, by: data.by, way: data.by === 'how' ? null : data.way, ...q })) if (v) p.set(k, v);
    return `/home/people/patterns/trips/compare?${p}`;
  };
</script>

<svelte:head><title>Compare journeys — Strange Ramblings</title><meta name="robots" content="noindex" /></svelte:head>

<HomeFrame
  path="/home/people/patterns/trips"
  kicker="Home · People / Trips / Compare"
  title={data.route ? [data.route.fromName, `to ${data.route.toName}`] : ['Journeys, compared']}
  standfirst={data.route ? `${data.route.runs} ${data.route.runs === 1 ? 'run' : 'runs'} of it kept. A few side by side, then all of them split by who was on them, the day, the hour, how or the month.` : 'Tick up to four on the trips page to set them side by side, or start from a route.'}
  footer={['strangeramblings.com/home/people/patterns/trips', 'Read from the trail, kept for good', 'Owner · the whole household']}
>
  <PeopleNav active="trips" />

  {#if side.length}
    <section aria-labelledby="side-h">
      <h2 id="side-h">Side by side</h2>
      <div class="scroll">
        <table>
          <thead><tr><th scope="col"><span class="sr-only">Figure</span></th>{#each side as s (s.trip.id)}<th scope="col">{s.n}. <a href="/home/people/patterns/trips/{s.trip.id}">{dayLabel(s.trip.start)}</a></th>{/each}</tr></thead>
          <tbody>
            {#each rows as r (r.k)}<tr><th scope="row">{r.k}</th>{#each side as s (s.trip.id)}<td>{r.v(s)}{#if r.mark?.(s)}<small>{r.mark(s)}</small>{/if}</td>{/each}</tr>{/each}
          </tbody>
        </table>
      </div>
      {#if drawn.length}
        <CompareLines label="How far they had got" xUnit="minutes since leaving" yUnit="km" bridge series={drawn.map((s) => ({ n: s.n, name: s.name, points: s.steps.map((p): [number, number] => [p.m, p.km]) }))} />
        <CompareLines label="Speed" xUnit="minutes since leaving" yUnit="km/h" series={drawn.map((s) => ({ n: s.n, name: s.name, points: s.steps.map((p): [number, number] => [p.m, p.kmh]) }))} />
        <p class="strap">Speed is between one reading and the next, so a short burst can be missed.{drawn.length < side.length ? ' A journey the phone slept through has no line.' : ''}</p>
      {/if}
      <p class="strap"><a href="/home/people/patterns/trips">Pick others from the trips page</a></p>
    </section>
  {/if}

  {#if data.route}
    <section aria-labelledby="all-h">
      <h2 id="all-h">Every run, by {SPLITS.find((s) => s.id === data.by)!.label.toLowerCase()}</h2>
      <nav class="by" aria-label="Split the runs by">{#each SPLITS as s (s.id)}<a href={href({ by: s.id })} data-sveltekit-noscroll aria-current={s.id === data.by ? 'true' : undefined}>{s.label}</a>{/each}</nav>
      <nav class="by" aria-label="Whose runs"><a href={href({ person: null })} data-sveltekit-noscroll aria-current={!data.person ? 'true' : undefined}>Everyone's</a>{#each data.people as p (p.subject)}<a href={href({ person: p.subject })} data-sveltekit-noscroll aria-current={p.subject === data.person ? 'true' : undefined}>{p.name}'s</a>{/each}</nav>
      {#if data.ways > 1 && data.by !== 'how'}<nav class="by" aria-label="How they went">{#each WAYS as w (w.id)}<a href={href({ way: w.id })} data-sveltekit-noscroll aria-current={w.id === data.way ? 'true' : undefined}>{w.label}</a>{/each}</nav>{/if}
      <p class="say">
        {#if data.difference}<strong>{data.difference.quick}</strong> is quicker than <strong>{data.difference.slow}</strong> by {data.difference.minutes} min ({data.difference.n[0]} runs and {data.difference.n[1]}), which is more than chance would make it.{:else}No difference here is bigger than chance would make it.{/if}
      </p>
      <div class="scroll">
        <table class="groups">
          <thead><tr><th scope="col">{SPLITS.find((s) => s.id === data.by)!.label}</th><th scope="col">Runs</th><th scope="col">Usual time</th><th scope="col" class="plot">Each run, 0 to {mins(far)}</th><th scope="col">Speed</th><th scope="col">Leaves</th><th scope="col">Stays</th></tr></thead>
          <tbody>
            {#each data.groups as g (g.key)}
              <tr class:few={g.n < ENOUGH}>
                <th scope="row">{g.label}</th>
                <td>{g.n}{#if g.stopped}<small>{g.stopped} with a stop</small>{/if}</td>
                <td>{g.minutes ? mins(g.minutes.median) : '—'}{#if g.minutes && g.n >= ENOUGH}<small>{g.minutes.low} to {mins(g.minutes.high)}</small>{/if}</td>
                <td class="plot"><span class="strip">{#if g.minutes && g.n >= ENOUGH}<span class="most" style:left={`${(g.minutes.low / far) * 100}%`} style:width={`${((g.minutes.high - g.minutes.low) / far) * 100}%`}></span>{/if}{#each g.dots as d (d.id)}<a class="dot" class:on={side.some((s) => s.trip.id === d.id)} href="/home/people/patterns/trips/{d.id}" style:left={`${(d.m / far) * 100}%`} title={`${dayLabel(d.at)}, ${clock(d.at)}: ${mins(d.m)}`} aria-label={`${dayLabel(d.at)}, ${mins(d.m)}`}></a>{/each}</span></td>
                <td>{g.kmh == null ? '—' : `${g.kmh} km/h`}</td>
                <td>{hhmm(g.left)}</td>
                <td>{g.stay == null ? '—' : mins(g.stay)}</td>
              </tr>
            {/each}
          </tbody>
        </table>
      </div>
      <p class="strap">Made together counts once. Times leave out stops on the way, and runs whose times had to be worked out are counted but not timed. The band holds most of a group; the orange dots are the ones above. A row with fewer than {ENOUGH} runs is faint.</p>
      {#if data.route.back}<p class="strap"><a href={href({ from: data.route.to, to: data.route.from, way: null })}>The way back, {data.route.toName} to {data.route.fromName}</a></p>{/if}
    </section>
  {/if}

  {#if data.routes.length}
    <section aria-labelledby="routes-h">
      <h2 id="routes-h">{data.route ? 'Other routes' : 'The routes made most'}</h2>
      <ul class="routes">{#each data.routes.filter((r) => r.from !== data.route?.from || r.to !== data.route?.to) as r (`${r.from}|${r.to}`)}<li><a href={href({ from: r.from, to: r.to, person: null, way: null })}>{r.fromName} to {r.toName}</a> <small>{r.n} runs{r.minutes == null ? '' : `, usually ${mins(r.minutes)}`}</small></li>{/each}</ul>
    </section>
  {:else if !side.length}
    <section><p class="strap">Nothing to compare yet: no route has been made three times in the log.</p></section>
  {/if}
</HomeFrame>

<style>
  section {
    padding: 22px clamp(16px, 3vw, 44px) 26px;
    border-bottom: 1px solid var(--line-strong);
  }
  h2 {
    margin: 0 0 12px;
    font: var(--fs-display-xs) var(--font-display);
    text-wrap: balance;
  }
  .scroll {
    overflow-x: auto;
    margin-bottom: 20px;
  }
  table {
    width: 100%;
    border-collapse: collapse;
    font-size: var(--fs-body-sm);
    font-variant-numeric: tabular-nums;
  }
  th,
  td {
    text-align: left;
    vertical-align: top;
    padding: 8px 14px 8px 0;
    border-bottom: 1px solid var(--line);
    min-width: 84px;
  }
  thead th {
    border-bottom-color: var(--line-strong);
    vertical-align: bottom;
  }
  tbody th {
    font-weight: 600;
  }
  a {
    color: var(--accent-text);
  }
  small {
    display: block;
    font: var(--fs-label-xs) var(--font-mono);
    color: var(--text-muted);
  }
  td small {
    color: var(--accent-text);
  }
  .groups td small {
    color: var(--text-muted);
  }
  .groups .plot {
    width: 34%;
    min-width: 220px;
  }
  .few > * {
    color: var(--text-muted);
  }
  .strip {
    position: relative;
    display: block;
    height: 26px;
  }
  .most {
    position: absolute;
    inset-block: 4px;
    background: color-mix(in srgb, var(--accent-ink) 18%, var(--bg));
  }
  .dot {
    position: absolute;
    top: 50%;
    width: 9px;
    height: 9px;
    margin: -5.5px 0 0 -5.5px;
    border: 1px solid var(--bg);
    border-radius: 50%;
    background: var(--accent-ink);
  }
  .dot.on {
    z-index: 1;
    width: 13px;
    height: 13px;
    margin: -7.5px 0 0 -7.5px;
    background: var(--accent);
  }
  .by {
    display: flex;
    flex-wrap: wrap;
    gap: 4px 18px;
    margin-bottom: 6px;
    font-size: var(--fs-body-sm);
  }
  .by a {
    padding: 6px 0;
    color: var(--text-secondary);
    text-decoration: none;
    border-bottom: 2px solid transparent;
  }
  .by a[aria-current] {
    color: var(--accent-text);
    border-color: var(--accent);
    font-weight: 700;
  }
  .say {
    margin: 12px 0 16px;
  }
  .strap {
    margin: 8px 0 0;
    font-size: var(--fs-body-sm);
    color: var(--text-muted);
  }
  .routes {
    list-style: none;
    margin: 0;
    padding: 0;
    columns: 2 320px;
    column-gap: 40px;
  }
  .routes li {
    break-inside: avoid;
    padding: 6px 0;
  }
  a:focus-visible {
    outline: 2px solid var(--accent);
    outline-offset: 2px;
  }
  .sr-only {
    position: absolute;
    width: 1px;
    height: 1px;
    overflow: hidden;
    clip: rect(0, 0, 0, 0);
    white-space: nowrap;
  }
</style>
