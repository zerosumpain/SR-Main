<script lang="ts">
  // The cover: NOW, with the O as the page's own clock. The ring fills up to
  // the next real check of the figures (NowLive.next), and the dots inside are
  // the people here. Under it, who is here in words, and the way to the rest.
  import type { RingData } from '$lib/now/ring';
  import { ring } from '$lib/now/ring';
  import { hereWords } from '$lib/now/now';
  import { eachWords, full, tally } from '$lib/now/maths';
  import { RING_CAP } from '$lib/now/ring';
  import Change from './Change.svelte';
  import Drawing from './Drawing.svelte';
  import Figure from './Figure.svelte';
  import HoldStill from './HoldStill.svelte';
  import Key from './Key.svelte';

  interface Props {
    /** Visitors here now, straight from the feed: the reader may or may not be among them yet. */
    here: number | null;
    next: RingData['next'];
    /** The way in: a poster's id, its figure and what it counts. */
    index: { to: string; value: number | null | undefined; says: string }[];
  }
  let { here, next, index }: Props = $props();

  const words = $derived(hereWords(here));
  /** The reader counts as one, whatever the feed has noticed so far. */
  const people = $derived(here === null ? null : Math.max(1, here));
  const data = $derived<RingData>({ here: people, next });
  const each = $derived(eachWords('dot', tally(people, RING_CAP).per, 'person', 'people'));
  let entered = $state(false);
</script>

<span class="at" id="top"></span>
<section class="poster" data-ground="ink" aria-labelledby="now-title">
  <h1 class="sr-only" id="now-title">Now: live figures from this site and from me</h1>
  <div class="cover" class:entering={!entered}>
    <div class="n">
      <div class="letter" aria-hidden="true"><svg viewBox="0 0 100 100" preserveAspectRatio="none"><path d="M0 0H31L68 56V0H100V100H69L32 44V100H0Z" /></svg></div>
      <div class="intro cell">
        <p class="say">I work with data for a living, so of course my own site counts things. One poster for each, and most of the drawings are the count.</p>
        <HoldStill />
      </div>
    </div>
    <div class="o">
      <div class="letter" aria-hidden="true" onanimationend={() => (entered = true)}>
        <svg viewBox="0 0 400 400"><circle cx="200" cy="200" r="160" /></svg>
        <div class="sweep"><Drawing painting={ring} {data} /></div>
      </div>
      <div class="here cell">
        <div class="count"><Figure value={people} /><p class="say">{words.sub}</p></div>
        {#if people !== null}<Key colour="text" round w={14} h={14}>{each}. The hollow one is you. The ring fills up to the next check, every 30 seconds, and most checks find nothing new.</Key>{/if}
        <Change value={people} say={(by) => (by > 0 ? `${full(by)} more since the last check` : `${full(-by)} fewer since the last check`)} />
      </div>
    </div>
    <div class="w">
      <div class="letter" aria-hidden="true"><svg viewBox="0 0 136 100" preserveAspectRatio="none"><path d="M0 0H29L42 58L54 0H82L94 58L107 0H136L111 100H79L68 45L57 100H25Z" /></svg></div>
      <ul class="index cell">
        {#each index as i (i.to)}
          <li><a href="#{i.to}"><b>{full(i.value)}</b><span>{i.says}{#if i.value === null || i.value === undefined}<span class="sr-only">: not answering just now</span>{/if}</span></a></li>
        {/each}
      </ul>
    </div>
  </div>
</section>

<style>
  .poster { container-type: inline-size; overflow: clip; }
  .cover { --lh: clamp(26vw, calc(100svh - 380px), 37vw); display: flex; gap: 1.6vw; min-height: calc(100svh - var(--site-nav-height)); padding: var(--gutter); }
  .n, .w { flex: 1 1 0; min-width: 0; }
  .w { flex-grow: 1.38; }
  .o { flex: none; width: var(--lh); }
  .letter { position: relative; height: var(--lh); }
  .letter svg { display: block; width: 100%; height: 100%; fill: var(--p-text); }
  .o svg { fill: none; stroke: var(--c-orange); stroke-width: 80; }
  .sweep { position: absolute; inset: 0; }
  .cell { margin-top: clamp(18px, 2.2vw, 34px); }

  /* The word comes up once, a letter at a time. It ends where it would be anyway. */
  .entering .letter { animation: rise 0.8s cubic-bezier(0.2, 0.9, 0.2, 1) both; }
  .entering .n .letter { --by: 18%; }
  .entering .o .letter { --by: -14%; animation-duration: 0.95s; }
  .entering .w .letter { --by: 26%; }
  @keyframes rise { from { transform: translateY(var(--by)); opacity: 0; } }

  .intro { display: grid; justify-items: start; gap: 18px; }
  .count { display: flex; align-items: center; gap: 18px; }
  .count :global(.figure) { font-size: clamp(4.75rem, 8vw, 8rem); }
  .here { display: grid; gap: 12px; }

  .index { list-style: none; margin-bottom: 0; padding: 0; columns: 2; column-gap: 28px; }
  .index li { break-inside: avoid; }
  .index a { display: flex; align-items: baseline; gap: 12px; padding: 9px 0; border-top: 2px solid var(--p-text); color: inherit; text-decoration: none; }
  .index b { font-family: var(--font-display); font-weight: 800; font-size: var(--fs-figure); line-height: 1; letter-spacing: -0.045em; }
  .index a > span { font-size: var(--fs-body-sm); line-height: 1.25; color: var(--p-soft); }
  .index a:hover b, .index a:hover > span { color: var(--p-mark); }
  @media (max-width: 1100px) { .index { columns: 1; } }

  /* On a phone the word is a staircase, and its cells follow it down. */
  @media (max-width: 820px) {
    .cover { --lh: 43vw; flex-wrap: wrap; align-content: start; gap: 0; }
    .n, .o, .w { display: contents; }
    .letter { flex: none; }
    .n .letter { width: 47%; order: 1; }
    .intro { display: contents; }
    .intro .say { order: 2; width: 53%; padding-left: 16px; font-size: var(--fs-body); line-height: 1.32; }
    .o .letter { order: 3; width: var(--lh); margin: 10px 4% 0 auto; }
    .intro :global(.hold) { order: 3; align-self: flex-end; margin: 0 0 6vw; }
    .w .letter { order: 4; width: 68%; margin: 10px 0 0 32%; }
    .here { order: 5; width: 100%; margin-top: 26px; }
    .index { order: 6; width: 100%; margin-top: 22px; }
  }
</style>
