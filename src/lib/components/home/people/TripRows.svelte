<script lang="ts">
  /**
   * Journeys as rows, each opening its own page. Made together, they are one
   * row, and each name opens that person's own (`grouped`). When, who, from and to, how,
   * how long it took, how long they stayed, and who with. A time that was worked
   * out rather than seen carries a "about".
   */
  import { sharedTrips, type LoggedTrip } from '$lib/home/presence/trip-log';
  import { COMPARE_MAX } from '$lib/home/presence/trip-compare';
  import { clock, dayLabel, mins } from './format';

  let { trips, names, showPerson = true, grouped = true, limit = Infinity, pick = false }: { trips: LoggedTrip[]; names: Record<string, string>; showPerson?: boolean; grouped?: boolean; limit?: number; /** A box on each row, `name="id"`, for the form around it. */ pick?: boolean } = $props();

  const rows = $derived((showPerson && grouped ? sharedTrips(trips) : trips.map((t) => [t])).slice(0, limit));
  let ticked = $state<string[]>([]);
  /** Along with them and not on a row of their own here. */
  const also = (g: LoggedTrip[]) => (showPerson && grouped ? g[0].with.filter((s) => !g.some((t) => t.subject === s)) : g[0].with);
  const met = (g: LoggedTrip[]) => g[0].met.filter((s) => !g[0].with.includes(s) && !g.some((t) => t.subject === s));

  /** Nobody "stays" at home. */
  const stayed = (t: LoggedTrip) => (t.loop || t.category === 'home' ? null : t.open ? 'still there' : t.stay == null ? null : mins(t.stay));
  const HOW = { walk: 'On foot', active: 'On foot or bike', vehicle: 'By car or train' } as const;
  const nameOf = (s: string) => names[s] ?? s;
  const km = (n: number) => (n < 10 ? n.toFixed(1) : Math.round(n).toLocaleString('en-GB'));
</script>

<div class="tr-wrap">
  <table class="tr">
    <thead>
      <tr>
        {#if pick}<th scope="col"><span class="sr-only">Compare</span></th>{/if}<th scope="col">Left</th>{#if showPerson}<th scope="col">Who</th>{/if}<th scope="col">Journey</th><th scope="col">Took</th><th scope="col">Stayed</th><th scope="col">{showPerson && grouped ? 'Also there' : 'With'}</th>
      </tr>
    </thead>
    <tbody>
      {#each rows as g (g[0].id)}
        {@const t = g[0]}
        <tr>
          {#if pick}<td class="box"><input type="checkbox" name="id" value={t.id} bind:group={ticked} disabled={ticked.length >= COMPARE_MAX && !ticked.includes(t.id)} aria-label={`Compare ${t.fromName} to ${t.toName}, ${dayLabel(t.start)} ${clock(t.start)}`} /></td>{/if}
          <td data-l="Left" class="when">{dayLabel(t.start)}<small>{t.timing === 'seen' ? '' : 'about '}{clock(t.start)}</small></td>
          {#if showPerson}<td data-l="Who">{#each g as p, i (p.id)}{i ? ', ' : ''}{#if g.length > 1}<a href="/home/people/patterns/trips/{p.id}">{nameOf(p.subject)}</a>{:else}{nameOf(p.subject)}{/if}{/each}</td>{/if}
          <th scope="row">
            <a href="/home/people/patterns/trips/{t.id}">{#if t.loop}Out from {t.fromName} and back{:else}{t.fromName} to {t.toName}{/if}</a>
            <small>{HOW[t.how]} · {km(t.km)} km{t.via.length ? ` · passed ${t.via.length} ${t.via.length === 1 ? 'place' : 'places'} you know` : ''}{t.stoppedMins >= 10 ? ` · stopped ${mins(t.stoppedMins)} on the way` : ''}</small>
          </th>
          <td data-l="Took">{mins(t.minutes)}</td>
          <td data-l="Stayed" class:none={!stayed(t)}>{stayed(t) ?? '—'}{#if t.stops.length}<small>{t.stops.map((s) => s.name).slice(0, 2).join(', ')}</small>{/if}</td>
          <td data-l={showPerson && grouped ? 'Also there' : 'With'} class:none={!also(g).length && !met(g).length}>{also(g).map(nameOf).join(', ') || (met(g).length ? '' : '—')}{#if met(g).length}<small>{also(g).length ? 'there too: ' : 'already there: '}{met(g).map(nameOf).join(', ')}</small>{/if}</td>
        </tr>
      {/each}
    </tbody>
  </table>
</div>
{#if pick}
  <p class="bar" class:up={ticked.length > 0}><button type="submit">Compare {ticked.length ? `these ${ticked.length}` : 'the ticked ones'}</button><span>{ticked.length < 2 ? 'Tick two to four journeys.' : ticked.length >= COMPARE_MAX ? 'Four is the most.' : 'Up to four.'}</span></p>
{/if}

<style>
  .tr-wrap {
    overflow-x: auto;
  }
  .tr {
    width: 100%;
    border-collapse: collapse;
    font-size: var(--fs-body-sm);
    font-variant-numeric: tabular-nums;
  }
  thead th {
    text-align: left;
    font: 500 var(--fs-label-xs) var(--font-mono);
    text-transform: uppercase;
    letter-spacing: 0.06em;
    color: var(--text-muted);
    padding: 0 12px 6px 0;
    border-bottom: 1px solid var(--line-strong);
  }
  tbody th,
  td {
    text-align: left;
    vertical-align: top;
    padding: 9px 12px 9px 0;
    border-bottom: 1px solid var(--line);
    font-weight: 400;
  }
  .box {
    width: 34px;
  }
  .box input {
    width: 20px;
    height: 20px;
    margin: 0;
    accent-color: var(--accent);
  }
  .bar {
    display: flex;
    align-items: center;
    gap: 14px;
    margin: 0;
    padding: 12px 0;
    font-size: var(--fs-body-sm);
    color: var(--text-muted);
  }
  .bar.up {
    position: sticky;
    bottom: 0;
    background: var(--bg);
    border-top: 1px solid var(--line-strong);
  }
  .bar button {
    min-height: 40px;
    padding: 8px 16px;
    border: 1px solid var(--accent);
    background: transparent;
    color: var(--accent-text);
    font: 700 var(--fs-body-sm) var(--font-body);
    cursor: pointer;
  }
  .bar button:focus-visible,
  .box input:focus-visible {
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
  .when {
    white-space: nowrap;
  }
  td a {
    color: inherit;
    text-decoration: underline;
    text-decoration-color: var(--line-strong);
    text-underline-offset: 3px;
  }
  tbody th a {
    font-weight: 700;
    color: inherit;
    text-decoration: underline;
    text-decoration-color: var(--line-strong);
    text-underline-offset: 3px;
  }
  tbody th a:hover {
    text-decoration-color: var(--accent);
  }
  a:focus-visible {
    outline: 2px solid var(--accent);
    outline-offset: 2px;
  }
  small {
    display: block;
    font: var(--fs-label-xs) var(--font-mono);
    color: var(--text-muted);
  }
  @media (max-width: 720px) {
    thead {
      display: none;
    }
    .tr,
    tbody,
    tr {
      display: block;
    }
    tr {
      display: flex;
      flex-wrap: wrap;
      gap: 4px 18px;
      padding: 12px 0;
      border-bottom: 1px solid var(--line);
    }
    tbody th {
      order: -1;
      flex: 1 0 100%;
      padding: 0;
      border: 0;
    }
    td {
      padding: 0;
      border: 0;
    }
    td.none {
      display: none;
    }
    td::before {
      content: attr(data-l);
      display: block;
      font: 500 var(--fs-label-xs) var(--font-mono);
      color: var(--text-muted);
    }
  }
</style>
