<script lang="ts">
  // Today's releases, one line of type each, and 28 days of them on a punched
  // tape. Read when the page loads and not polled: say nothing about it
  // changing while you watch.
  import { echo, LINES } from '$lib/now/echo';
  import { eachWords, full, plural, tally } from '$lib/now/maths';
  import { perHole, tape, TORN } from '$lib/now/tape';
  import DayTable from './DayTable.svelte';
  import Drawing from './Drawing.svelte';
  import Fact from './Fact.svelte';
  import Figure from './Figure.svelte';
  import Key from './Key.svelte';
  import Poster from './Poster.svelte';

  /** `days` is 28 days, oldest first, today last. */
  let { releases }: { releases: { total: number; days: { date: string; count: number }[] } | null } = $props();
  const days = $derived(releases?.days ?? []);
  const today = $derived(days.at(-1)?.count ?? 0);
  const dayOf = (iso: string) => new Date(`${iso}T12:00:00Z`).toLocaleDateString('en-GB', { weekday: 'short', day: 'numeric', month: 'short', timeZone: 'UTC' });
  const month = $derived(days.reduce((n, d) => n + d.count, 0));
</script>

<Poster id="released" ground="orange" label="Releases today" quiet={releases ? null : "The site can't tell me if it has been released. It is here, though."} bare={releases !== null}>
  {#snippet key()}{#if today}<Key colour="mark">{eachWords('line', tally(today, LINES).per, 'release', 'releases')}. The pale one is the latest.</Key>{/if}{/snippet}
  <div class="top" data-cut-from="top" data-cut-part="top">
    <div class="echo" data-cut-from="echo" data-cut-part="echo"><Drawing painting={echo} data={today} touch /></div>
    <div class="info">
      <div class="big"><Figure value={today} hero /></div>
      <p class="say">new {plural(today, 'version')} of the site today{#if today}, so far. {today > 1 ? 'The more there are, the more they have to squash up.' : 'It has the place to itself.'}{:else}. Give it time.{/if}</p>
      <Fact value={releases?.total}>since the first one. <a href="/releases">Every release</a></Fact>
    </div>
  </div>
  <div class="tape">
    <div class="edge" data-cut-from="tear" aria-hidden="true" style="clip-path: polygon(0 100%, {TORN.map(([x, y]) => `${x}% ${y}%`).join(', ')}, 100% 100%)"></div>
    <div class="head">
      <Key colour="orange" round>{eachWords('hole', perHole(days), 'release', 'releases')}. A column a day.</Key>
      <p class="sub"><b>{full(month)}</b> in the last 28 days</p>
    </div>
    <div class="holes" data-cut-from="holes"><Drawing painting={tape} data={days} touch /></div>
    <p class="ends"><span>{days.length ? dayOf(days[0].date) : ''}</span><span>Today</span></p>
    <DayTable {days} unit="Releases" />
  </div>
</Poster>

<style>
  .top { display: flex; flex-direction: column; gap: 20px; }
  .echo { height: clamp(340px, 47svh, 600px); touch-action: pan-y; }
  .info { --hero-fit: 34cqi; --hero-max: 9.5rem; display: flex; align-items: flex-end; gap: 18px 44px; padding: 0 var(--pad); }
  .big { flex: none; }
  .info .say { flex: 1; min-width: 0; padding-bottom: 0.3em; }
  .tape { --p-ground: var(--c-paper); --p-text: var(--c-ink); --p-soft: color-mix(in srgb, var(--c-ink) 82%, var(--c-paper)); --p-line: color-mix(in srgb, var(--c-ink) 24%, var(--c-paper)); position: relative; margin-top: 12px; padding: 14px var(--pad) 10px; background: var(--c-paper); color: var(--p-text); }
  /* Torn off a longer roll. The whole poster tears here too: see $lib/now/cuts/released. */
  .edge { position: absolute; inset: -9px 0 auto; height: 10px; background: var(--c-paper); }
  .head { display: flex; flex-wrap: wrap; justify-content: space-between; gap: 4px 28px; margin-bottom: 8px; }
  .holes { height: 210px; touch-action: pan-y; }
  .ends { display: flex; justify-content: space-between; margin: 6px 0 0; font-size: var(--fs-body-sm); }
  @media (max-width: 820px) {
    .echo { height: 380px; }
    .info { --hero-fit: calc(100cqi - 2 * var(--pad)); --hero-max: 11rem; flex-direction: column; align-items: stretch; gap: 14px; }
    .info .say { padding: 0; }
  }
</style>
