<script lang="ts">
  /**
   * The next seven days, from what each person has done on days like them. The
   * grid is one person a row and one day a column: three bars, morning, afternoon
   * and evening, each as tall as the chance they are out. Under it, the places
   * by day in words, with how often it has been so. One hue: the bars are one
   * measure, and the height says it. A day the family is away says so and
   * predicts nothing.
   */
  import type { StoredAhead } from '$lib/home/presence/trip-log.server';
  import { LIKELY, PARTS, type Expected } from '$lib/home/presence/week-ahead';
  import { categoryLabel } from '$lib/home/presence/patterns';
  import { hhmm } from './format';

  let { ahead, names, places, person = null }: { ahead: StoredAhead; names: Record<string, string>; places: Record<string, string>; person?: string | null } = $props();

  const WD = ['Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat', 'Sun'];
  const LONG = ['Monday', 'Tuesday', 'Wednesday', 'Thursday', 'Friday', 'Saturday', 'Sunday'];
  const pct = (n: number) => `${Math.round(n * 100)}%`;
  const nameOf = (s: string) => names[s] ?? s;
  const people = $derived(Object.keys(names).filter((s) => (!person || s === person) && ahead.days.some((d) => d.out[s] || d.gone?.some((g) => g.subject === s))));
  const what = (e: Expected) => (e.what.startsWith('kind:') ? categoryLabel(e.category) : (places[e.places[0]?.placeId] ?? categoryLabel(e.category)));
  /** "usually Town": only when one place is most of it. */
  const usually = (e: Expected) => (e.what.startsWith('kind:') && e.places[0]?.share >= 0.5 ? places[e.places[0].placeId] : null);
  const right = (x: { right: number; of: number }) => (x.of >= 5 ? pct(x.right / x.of) : null);
  const scored = $derived([
    { label: 'Out or in, by part of the day', v: right(ahead.score.out.likely), of: ahead.score.out.likely.of },
    { label: 'School', v: right(ahead.score.person.school), of: ahead.score.person.school.of },
    { label: 'Anywhere else, called likely', v: right(ahead.score.person.likely), of: ahead.score.person.likely.of },
    { label: 'Anywhere else, called possible', v: right(ahead.score.person.possible), of: ahead.score.person.possible.of },
  ].filter((s) => s.v));
  /** The days to write out: a run of days away is one entry, and says when it ends. */
  const written = $derived(ahead.days.flatMap((d, i) => {
    if (d.away && ahead.days[i - 1]?.away === d.away) return [];
    let j = i;
    while (d.away && ahead.days[j + 1]?.away === d.away) j++;
    return [{ d, to: j > i ? ahead.days[j] : null }];
  }));
  /** What the diary puts in a day: who is away or off work, and where somebody has to be. */
  function diaryOf(d: StoredAhead['days'][number]) {
    const mine = (s: string) => !person || s === person, by = new Map<string, string[]>();
    for (const g of d.gone ?? []) if (mine(g.subject)) by.set(g.title, [...(by.get(g.title) ?? []), nameOf(g.subject)]);
    return [
      ...[...by].map(([title, who]) => ({ what: title, who: `${who.join(', ')} away`, when: '' })),
      ...(d.offWork ?? []).filter(mine).map((s) => ({ what: 'Off work', who: nameOf(s), when: '' })),
      ...(d.plans ?? []).filter((p) => !person || !p.who.length || p.who.includes(person)).map((p) => ({ what: p.title, who: p.who.map(nameOf).join(', ') || 'somebody', when: [p.start == null ? 'all day' : `${hhmm(p.start)}${p.end == null || p.end === p.start ? '' : ` to ${hhmm(p.end)}`}`, p.location].filter(Boolean).join(' · ') })),
    ];
  }
  /** Everybody's lines for a day, or the picked person's; the same outing by several people is one line. */
  function linesFor(d: StoredAhead['days'][number]) {
    const mine = d.expected.filter((e) => !person || e.subject === person), by = new Map<string, Expected[]>();
    for (const e of mine) by.set(e.what, [...(by.get(e.what) ?? []), e]);
    return [...by.values()].map((es) => ({ es: es.sort((a, b) => b.chance - a.chance), top: es[0], best: Math.max(...es.map((e) => e.chance)) })).sort((a, b) => a.top.arrive - b.top.arrive);
  }
</script>

<div class="wa-scroll">
  <table class="wa">
    <thead>
      <tr><th scope="col"><span class="sr-only">Person</span></th>{#each ahead.days as d (d.date)}<th scope="col">{WD[d.weekday]} {Number(d.date.slice(8))}{#if d.away}<small>away</small>{:else if d.off}<small>no school</small>{/if}</th>{/each}</tr>
    </thead>
    <tbody>
      {#each people as s (s)}
        <tr>
          <th scope="row">{nameOf(s)}</th>
          {#each ahead.days as d (d.date)}
            {@const o = d.out[s]}
            <td>
              {#if o}
                <span class="bars" role="img" aria-label={`${nameOf(s)}, ${LONG[d.weekday]}: chance of being out ${PARTS.map((p) => `${p.label} ${pct(o[p.id])}`).join(', ')}`}>
                  {#each PARTS as p (p.id)}<span class="slot" title={`${nameOf(s)}, ${LONG[d.weekday]} ${p.label}: ${pct(o[p.id])} likely to be out`}><span class:strong={o[p.id] >= LIKELY} style:height={`${Math.max(3, o[p.id] * 100)}%`}></span></span>{/each}
                </span>
              {:else}<span class="none">{d.away || d.gone?.some((g) => g.subject === s) ? 'away' : '—'}</span>{/if}
            </td>
          {/each}
        </tr>
      {/each}
    </tbody>
  </table>
</div>
<p class="key">Each group of three is morning, afternoon and evening; the taller the bar, the likelier they are out. The stronger colour is {pct(LIKELY)} or more.</p>

<ol class="days">
  {#each written as { d, to } (d.date)}
    {@const lines = linesFor(d)}
    <li>
      <h4>{LONG[d.weekday]} {Number(d.date.slice(8))}{to ? ` to ${LONG[to.weekday]} ${Number(to.date.slice(8))}` : ''}{#if d.off && !d.away}<small>{d.off}</small>{/if}</h4>
      {#if d.away}
        <p>Away: {d.away}. Nothing is predicted.</p>
      {:else if !lines.length && !d.full.length && !d.empty.length && !diaryOf(d).length}
        <p class="quiet">No habit strong enough to call{d.date === ahead.days[0]?.date ? ' for what is left of the day' : ''}.</p>
      {:else}
        <ul>
          {#each diaryOf(d) as x, i (i)}<li><strong>{x.what}</strong> <span class="ch">diary</span> <span class="who">{x.who}</span>{#if x.when}<small>{x.when}</small>{/if}</li>{/each}
          {#each lines as l (l.top.what)}
            <li>
              <strong>{what(l.top)}</strong> <span class="ch" class:maybe={l.best < LIKELY}>{l.best >= LIKELY ? 'likely' : 'possible'}</span>
              <span class="who">{l.es.map((e) => `${nameOf(e.subject)} ${pct(e.chance)}`).join(', ')}</span>
              <small>about {hhmm(l.top.arrive)}{usually(l.top) ? `, usually ${usually(l.top)}` : ''} · {nameOf(l.top.subject)} went {l.top.went} of the last {l.top.of} {LONG[d.weekday]}s</small>
            </li>
          {/each}
          {#if !person}
            {#each d.empty as w (w.from)}<li><strong>House empty</strong> {hhmm(w.from)} to {hhmm(w.to)} <small>on {pct(w.share)} of days like it</small></li>{/each}
            {#each d.full as w (w.from)}<li><strong>Everyone in</strong> {hhmm(w.from)} to {hhmm(w.to)} <small>on {pct(w.share)} of days like it</small></li>{/each}
          {/if}
        </ul>
      {/if}
    </li>
  {/each}
</ol>

{#if scored.length}
  <p class="score"><strong>How often this is right.</strong> The last eight weeks, each day predicted a week before from only what came before it: {#each scored as s, i (s.label)}{i ? '; ' : ' '}{s.label.toLowerCase()} <b>{s.v}</b> of {s.of}{/each}.</p>
{/if}
{#if ahead.lapsed.some((x) => !person || x.subject === person)}
  <h4 class="stopped">Seems to have stopped</h4>
  <ul class="lapsed">
    {#each ahead.lapsed.filter((x) => !person || x.subject === person).slice(0, 6) as x (`${x.subject}${x.placeId}${x.weekday}`)}
      <li>{nameOf(x.subject)}: {places[x.placeId] ?? categoryLabel(x.category)} on {LONG[x.weekday]}s. Went {x.went} of {x.of}, and not for the last {x.missed}. <a href={`/home/people/patterns/trips?person=${encodeURIComponent(x.subject)}&place=${encodeURIComponent(x.placeId)}&from=2020-01-01`}>See them</a></li>
    {/each}
  </ul>
{/if}

<style>
  .wa-scroll {
    overflow-x: auto;
  }
  .wa {
    width: 100%;
    min-width: 620px;
    border-collapse: collapse;
  }
  .wa th {
    text-align: left;
    vertical-align: bottom;
    padding: 0 10px 6px 0;
    font: 600 var(--fs-label) var(--font-mono);
  }
  .wa tbody th,
  .wa td {
    border-top: 1px solid var(--line);
    padding: 8px 10px 0 0;
  }
  small {
    display: block;
    font: var(--fs-label-xs) var(--font-mono);
    color: var(--text-muted);
  }
  .bars {
    display: flex;
    gap: 2px;
    height: 40px;
    max-width: 90px;
  }
  .slot {
    flex: 1;
    display: flex;
    align-items: flex-end;
  }
  .slot span {
    width: 100%;
    background: color-mix(in srgb, var(--accent-ink) 40%, var(--bg));
  }
  .slot span.strong {
    background: var(--accent-ink);
  }
  .slot:hover span {
    background: var(--accent);
  }
  .none,
  .quiet,
  .key {
    color: var(--text-muted);
    font-size: var(--fs-body-sm);
  }
  .key {
    margin: 8px 0 18px;
  }
  .days {
    list-style: none;
    margin: 0;
    padding: 0;
    columns: 2 380px;
    column-gap: 40px;
  }
  .days > li {
    break-inside: avoid;
    padding: 10px 0 12px;
    border-top: 1px solid var(--line-strong);
  }
  h4 {
    margin: 0 0 4px;
    font: 700 var(--fs-body) var(--font-body);
  }
  h4 small {
    display: inline;
    margin-left: 10px;
  }
  .days p {
    margin: 0;
    font-size: var(--fs-body-sm);
  }
  .days ul,
  .lapsed {
    list-style: none;
    margin: 0;
    padding: 0;
    font-size: var(--fs-body-sm);
  }
  .days ul li,
  .lapsed li {
    padding: 4px 0;
  }
  .ch {
    font: 600 var(--fs-label-xs) var(--font-mono);
    color: var(--accent-text);
  }
  .ch.maybe {
    color: var(--text-muted);
  }
  .score {
    margin: 16px 0 0;
    padding-top: 12px;
    border-top: 1px solid var(--line-strong);
    font-size: var(--fs-body-sm);
  }
  .stopped {
    margin-top: 16px;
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
