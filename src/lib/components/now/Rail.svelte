<script lang="ts">
  // Where you are among the posters, and a way to any of them: a pole down the
  // margin every poster keeps clear, a ledge for each, and the rambler on it
  // (RailMan). The rope is paid out as far as you have come, at the pace the
  // cuts are drawn. By keyboard it is one stop on the way in: up and down
  // choose a poster, Enter goes there. Without JavaScript there is no rail, and
  // it is put away wherever there is no wall behind it: over my desk, and at
  // the doors, where he gets off.
  import type RailMan from './RailMan.svelte';
  import { useStage } from '$lib/now/stage.svelte';
  import type { DayFlags } from '$lib/landing/ramblers/day';
  import type { ExhibitFacts } from '$lib/landing/ramblers/exhibits';
  import { rail } from '$lib/landing/ramblers/rail.svelte';
  import { rambler } from '$lib/landing/ramblers/visibility.svelte';

  /** Coarse flags about my day, for what he is wearing; and what the posters print, read each time he speaks. */
  // The man himself comes when the page is up, if he is wanted (+page.svelte).
  let { day, facts, Man }: { day: DayFlags; facts: () => ExhibitFacts; Man?: typeof RailMan | null } = $props();

  const stage = useStage();
  const posters = $derived(stage?.posters ?? []);
  const last = $derived(Math.max(1, posters.length - 1));
  let nav = $state<HTMLElement>();
  let rope = $state<HTMLElement>();
  /** The ledge the arrow keys have got to. Null when the keyboard is somewhere else. */
  let cursor = $state<number | null>(null);
  /** There is a poster behind the middle of the window. */
  let walled = $state(false);
  /** A window too low for all the ledges has none. The CSS says the same. */
  let fits = $state(false);
  const shown = $derived(walled && fits);
  const stop = $derived(cursor ?? stage?.index ?? 0);

  $effect(() => {
    if (!nav) return;
    const wall = nav.closest('.posters')!;
    const [first, way] = [wall.querySelector('.track'), wall.querySelector('.way')];
    let [begun, over] = [false, false];
    // One line across the middle of the window: nothing is told of a scroll that does not cross an end of the wall.
    const line = new IntersectionObserver(
      (es) => {
        for (const e of es) {
          const above = e.boundingClientRect.top <= innerHeight / 2;
          if (e.target === first) begun = above;
          else over = above;
        }
        walled = begun && !over;
      },
      { rootMargin: '-50% 0px -50% 0px' },
    );
    for (const el of [first, way]) if (el) line.observe(el);
    const tall = matchMedia('(min-height: 521px)');
    const size = () => (fits = tall.matches);
    size();
    tall.addEventListener('change', size);
    return () => {
      line.disconnect();
      tall.removeEventListener('change', size);
    };
  });
  $effect(() => {
    if (rope) rope.style.transform = `scaleY(${((stage?.at ?? 0) / last).toFixed(4)})`;
  });
  $effect(() => {
    rail.has = shown;
    return () => (rail.has = false);
  });

  function keys(e: KeyboardEvent) {
    const to = { ArrowUp: stop - 1, ArrowLeft: stop - 1, ArrowDown: stop + 1, ArrowRight: stop + 1, Home: 0, End: last }[e.key];
    if (to === undefined || e.altKey || e.ctrlKey || e.metaKey) return;
    // Or the page would scroll as well.
    e.preventDefault();
    cursor = Math.min(last, Math.max(0, to));
    nav?.querySelectorAll('a')[cursor]?.focus();
  }
</script>

{#if posters.length}
  <nav class="rail" class:away={!shown} style="--n: {last}" aria-label="The posters" bind:this={nav} onfocusout={(e) => !nav?.contains(e.relatedTarget as Node | null) && (cursor = null)}>
    <i class="rope" aria-hidden="true" bind:this={rope}></i>
    <ol onkeydown={keys} role="list">
      {#each posters as p, i (p.id)}
        <!-- The name on show is drawn by the CSS, so that find in page does not stop at words nobody can see. -->
        <li><a href="#{p.id}" class="ledge" data-name={p.label} aria-label={p.label} aria-current={i === stage?.index ? 'true' : undefined} tabindex={i === stop ? 0 : -1} onfocus={() => (cursor = i)}><i aria-hidden="true"></i></a></li>
      {/each}
    </ol>
    {#if Man && shown && !rambler.hidden}<Man {day} {facts} count={posters.length} />{/if}
  </nav>
{/if}

<style>
  /* The posters keep a little more than his width clear of words, or he stands with a foot in them. Asked of the page by its cover, and not by the rail: that only comes once the page is awake, and nothing may move then. */
  :global(.posters:has(> .track > #top)) { --gutter: clamp(27px, calc(3vw + 8px), 52px); }
  /* In the margin every poster leaves, over the sheet the cuts are drawn on. Measured from the small window, so a phone's address bar does not move it. */
  .rail {
    /* The site's own. */
    --gutter: clamp(20px, 3vw, 44px);
    --in: calc(100svh - var(--site-nav-height));
    --step: clamp(24px, (var(--in) - 176px) / var(--n), 36px);
    --pole: 9px;
    position: fixed; z-index: 3; right: 0; width: var(--gutter);
    top: calc(var(--site-nav-height) + (var(--in) - var(--step) * var(--n)) / 2);
    height: calc(var(--step) * var(--n));
    pointer-events: none;
  }
  .away { visibility: hidden; }
  ol { list-style: none; margin: 0; padding: 0; }
  li { height: var(--step); }
  .ledge { position: relative; display: block; height: 100%; translate: 0 -50%; pointer-events: auto; }
  /* Pale with a dark edge, because it has to be seen on every ground there is. */
  .ledge i { position: absolute; top: calc(50% - 2px); right: calc(var(--pole) - 6px); width: 12px; height: 4px; background: var(--c-cream); outline: 1px solid var(--c-ink); transition: width 0.18s; }
  .ledge[aria-current] i { width: calc(var(--gutter) - var(--pole) + 4px); height: 5px; }
  .rope { position: absolute; top: 0; right: calc(var(--pole) - 3px); width: 6px; height: 100%; transform: scaleY(0); transform-origin: 0 0; will-change: transform; background: linear-gradient(90deg, var(--c-ink) 1px, var(--c-cream) 1px 5px, var(--c-ink) 5px); }
  .ledge::before { content: attr(data-name) / ''; position: absolute; right: calc(100% + 6px); top: 50%; translate: 0 -50%; padding: 6px 12px; background: var(--c-ink); color: var(--c-cream); outline: 2px solid var(--c-cream); font-size: var(--fs-body-sm); line-height: 1.3; white-space: nowrap; visibility: hidden; }
  .ledge:focus-visible::before { visibility: visible; content: attr(data-name) '  ↑ ↓' / ''; }
  .ledge:focus-visible { z-index: 2; outline: 3px solid var(--c-cream); outline-offset: -3px; background: var(--c-ink); }
  @media (hover: hover) {
    .ledge:hover { z-index: 1; }
    .ledge:hover::before { visibility: visible; }
    .ledge:hover i { background: var(--c-orange); width: calc(var(--gutter) - var(--pole) + 4px); }
  }
  @media (max-width: 1100px) {
    .rail { --pole: 6px; }
    .ledge i { width: 8px; right: calc(var(--pole) - 4px); }
    .rope { width: 4px; right: calc(var(--pole) - 2px); background: linear-gradient(90deg, var(--c-ink) 1px, var(--c-cream) 1px 3px, var(--c-ink) 3px); }
    .ledge[aria-current] i { width: calc(var(--gutter) - var(--pole) + 3px); height: 4px; }
  }
  @media (max-height: 520px) { .rail { display: none; } }
  @media print { .rail { display: none; } }
</style>
