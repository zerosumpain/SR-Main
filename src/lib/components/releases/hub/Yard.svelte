<script lang="ts">
  // The yard: a stack of containers a week, one for so many changes, painted by
  // what they were (the geometry is $lib/releases/yard). A stack is a link to
  // its own week and a month to its month, so this is also how you pick a date.
  // It is plain markup with links in it: it reads, prints and works with no
  // JavaScript, except the switch between the three things it can count.
  import { eachWords, full, plural } from '$lib/now/maths';
  import { kindHref, monthDates, monthHref, weekHref, type ChartFilters } from '$lib/releases/chart-links';
  import type { CadenceWeek } from '$lib/releases/console';
  import { shortDate } from '$lib/releases/seam';
  import { KIND_LABEL, type ReleaseItemKind } from '$lib/releases/types';
  import { paintOf, yard, type Stack, type YardView } from '$lib/releases/yard';

  interface Props {
    weeks: CadenceWeek[];
    kindMix: { kind: string; count: number }[];
    filters: ChartFilters;
  }
  let { weeks, kindMix, filters }: Props = $props();

  let view = $state<YardView>('changes');
  let on = $state<Stack | null>(null);

  const VIEWS: { id: YardView; label: string; one: string; many: string }[] = [
    { id: 'changes', label: 'Changes', one: 'change', many: 'changes' },
    { id: 'deploys', label: 'Releases', one: 'release', many: 'releases' },
    { id: 'lines', label: 'Lines', one: 'line', many: 'lines' },
  ];
  const unit = $derived(VIEWS.find((v) => v.id === view)!);
  const drawn = $derived(yard(weeks, view));
  const top = $derived(drawn.stacks.reduce<Stack | null>((best, s) => (!best || s.total > best.total ? s : best), null));

  const picked = (s: Stack) => Boolean(filters.from || filters.to) && (!filters.from || s.to >= filters.from) && (!filters.to || s.from <= filters.to);
  const anyPicked = $derived(drawn.stacks.some(picked));
  const say = (s: Stack) => `Week of ${shortDate(s.from)}: ${full(s.total)} ${plural(s.total, unit.one, unit.many)}`;
  const monthName = (m: string, long = false) => new Date(`${m}-01T00:00:00Z`).toLocaleDateString('en-GB', { month: long ? 'long' : 'short', ...(long ? { year: 'numeric' } : {}), timeZone: 'UTC' });
  const isMonth = (m: string) => { const d = monthDates(m); return filters.from === d.from && filters.to === d.to; };
</script>

{#if weeks.length}
  <figure class="yard" id="cadence" aria-label="What shipped, week by week">
    <figcaption>
      <p class="say" role="status">{#if on}<b>{say(on)}</b>{:else}<b>{eachWords('container', drawn.per, unit.one, unit.many)}.</b> A stack a week{#if top}, and the highest is the week of {shortDate(top.from)}, with {full(top.total)}{/if}.{/if}</p>
      <div class="views" role="group" aria-label="What a container counts">
        {#each VIEWS as v (v.id)}<button type="button" aria-pressed={view === v.id} onclick={() => (view = v.id)}>{v.label}</button>{/each}
      </div>
    </figcaption>

    <div class="ground" class:any={anyPicked} style="--high: {drawn.high}" role="group" aria-label="Pick a week">
      {#each drawn.stacks as s, i (s.week)}
        <div class="week">
          <a
            class="pile"
            class:picked={picked(s)}
            href={weekHref(filters, s.week)}
            data-sveltekit-noscroll
            aria-label={say(s)}
            aria-current={picked(s) ? 'true' : undefined}
            onpointerenter={() => (on = s)}
            onpointerleave={() => (on = null)}
            onfocus={() => (on = s)}
            onblur={() => (on = null)}
          >{#each s.crates as c (c.paint)}<i style="--n: {c.n}; --paint: var(--c-{c.paint})"></i>{/each}</a>
          {#if s.month}<a class="month" href={monthHref(filters, s.month)} data-sveltekit-noscroll aria-label="{monthName(s.month, true)}" aria-current={isMonth(s.month) ? 'true' : undefined}>{monthName(s.month)}{#if s.month.endsWith('-01') || i === 0}<span>&nbsp;{s.month.slice(0, 4)}</span>{/if}</a>{/if}
        </div>
      {/each}
    </div>

    <ul class="key">
      {#if view === 'changes'}
        {#each kindMix as k (k.kind)}
          <li><a href={kindHref(filters, k.kind)} data-sveltekit-noscroll aria-current={filters.kind === k.kind ? 'true' : undefined}><i style="--paint: var(--c-{paintOf(k.kind)})" aria-hidden="true"></i>{KIND_LABEL[k.kind as ReleaseItemKind] ?? k.kind} <b>{full(k.count)}</b></a></li>
        {/each}
      {:else if view === 'lines'}
        <li><i style="--paint: var(--c-orange)" aria-hidden="true"></i>Added</li>
        <li><i style="--paint: var(--c-ink)" aria-hidden="true"></i>Removed</li>
      {/if}
    </ul>
  </figure>
{/if}

<style>
  .yard { margin: clamp(22px, 2.6vw, 40px) 0 0; }
  figcaption { display: flex; flex-wrap: wrap; align-items: center; justify-content: space-between; gap: 10px 28px; margin-bottom: 14px; }
  .say { flex: 1 1 340px; margin: 0; font-size: var(--fs-body-sm); line-height: 1.4; font-variant-numeric: tabular-nums; }
  .views { display: flex; border: 2px solid var(--p-text); }
  .views button { min-height: 36px; padding: 0 14px; border: 0; border-radius: 0; background: none; color: var(--p-text); font-family: var(--font-body); font-size: var(--fs-label); font-weight: 700; cursor: pointer; }
  .views button[aria-pressed='true'] { background: var(--p-text); color: var(--p-ground); }
  .views button:focus-visible { outline: 3px solid var(--p-text); outline-offset: 3px; }

  /* A container is this high, and a whole number of pixels, so the gaps between them stay even. */
  .ground { --crate: round(down, calc(clamp(180px, 29svh, 300px) / var(--high)), 1px); --most: 22px; display: flex; gap: clamp(1px, 0.25vw, 4px); padding-bottom: 34px; background: linear-gradient(var(--p-text) 0 0) 0 calc(100% - 28px) / 100% 6px no-repeat; }
  .week { position: relative; flex: 1 1 0; min-width: 0; }
  .pile { display: flex; flex-direction: column-reverse; height: calc(var(--high) * min(var(--crate), var(--most)) + 12px); text-decoration: none; }
  .pile i { display: block; flex: none; height: calc(var(--n) * min(var(--crate), var(--most))); background: repeating-linear-gradient(90deg, transparent 0 4px, color-mix(in srgb, var(--paint) 82%, var(--c-ink)) 4px 5px) var(--paint); mask: repeating-linear-gradient(0deg, black 0 calc(min(var(--crate), var(--most)) - 2px), transparent 0 min(var(--crate), var(--most))); }
  .pile:hover, .pile:focus-visible { background: color-mix(in srgb, var(--p-text) 16%, transparent); }
  .pile:focus-visible { outline: 3px solid var(--p-text); outline-offset: 1px; }
  .any .pile:not(.picked, :hover, :focus-visible) i { opacity: 0.38; }
  .month { position: absolute; inset: auto auto -30px 0; min-height: 24px; color: var(--p-soft); font-size: var(--fs-label); line-height: 24px; white-space: nowrap; text-decoration: none; }
  .month:hover { color: var(--p-text); text-decoration: underline; text-underline-offset: 3px; }
  .month[aria-current] { color: var(--p-text); font-weight: 700; }
  .month:focus-visible { outline: 2px solid var(--p-text); }

  .key { display: flex; flex-wrap: wrap; gap: 4px 24px; margin: 14px 0 0; padding: 0; list-style: none; font-size: var(--fs-body-sm); }
  .key li, .key a { display: inline-flex; align-items: center; gap: 8px; min-height: 28px; color: inherit; text-decoration: none; }
  .key i { width: 22px; height: 10px; background: var(--paint); }
  .key b { font-variant-numeric: tabular-nums; }
  .key a:hover { text-decoration: underline; text-underline-offset: 4px; }
  .key a[aria-current] { border-bottom: 3px solid var(--p-text); }
  .key a:focus-visible { outline: 3px solid var(--p-text); outline-offset: 3px; }

  /* A phone has room for the last half year. */
  @media (max-width: 680px) {
    .week:nth-last-child(n + 27) { display: none; }
    .month span { display: none; }
    .views { flex: 1; }
    .views button { flex: 1; min-height: 44px; }
    .key a, .key li { min-height: 36px; }
  }
  @media (prefers-reduced-motion: no-preference) {
    .pile i { transition: opacity 0.2s linear; }
  }
</style>
