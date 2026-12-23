<script lang="ts">
  // The front door. Whose site it is, across the top, over NOW, with the O as
  // the page's own clock: the ring fills up to the next real check of the
  // figures (NowLive.next), and the dots inside are the people here. The arrow
  // hanging out of the O is the way on, because the O is what opens when the
  // page is scrolled ($lib/now/cuts/cover). All of it fits the first screen,
  // so the whole O is still there to open.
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
  import Track from './Track.svelte';

  interface Props {
    /** The owner's own line, from /admin/content/hero. Plain text, and always shown as text. */
    tagline?: string;
    /** Visitors here now, straight from the feed: the reader may or may not be among them yet. */
    here: number | null;
    next: RingData['next'];
    /** Not used any more. Here only until the page stops passing it. */
    index?: unknown;
  }
  let { tagline = '', here, next }: Props = $props();

  const words = $derived(hereWords(here));
  /** The reader counts as one, whatever the feed has noticed so far. */
  const people = $derived(here === null ? null : Math.max(1, here));
  const data = $derived<RingData>({ here: people, next });
  const each = $derived(eachWords('dot', tally(people, RING_CAP).per, 'person', 'people'));
  /** The owner may write up to 200 characters. A line that long is set smaller, and NOW makes room for it. */
  const long = $derived(tagline.length > 100);
  let entered = $state(false);
</script>

<Track id="top">
  <section class="poster" data-ground="ink" aria-labelledby="now-title">
    <div class="cover" class:long class:entering={!entered}>
      <h1 class="name" id="now-title" data-cut-part="over"><span class="first">JK’s strange</span> <span class="last">ramblings</span></h1>
      <div class="letter n" data-cut-part="before" aria-hidden="true"><svg viewBox="0 0 100 100" preserveAspectRatio="none"><path d="M0 0H31L68 56V0H100V100H69L32 44V100H0Z" /></svg></div>
      <a class="on" href="#crowd" data-cut-part="arrow">
        <svg viewBox="0 0 140 150" aria-hidden="true"><path d="M30 0H110V70H140L70 150L0 70H30Z" /></svg>
        <p>Scroll. The O is the way in.</p>
      </a>
      <div class="letter o" aria-hidden="true" data-cut-from onanimationend={() => (entered = true)}>
        <svg viewBox="0 0 400 400"><circle cx="200" cy="200" r="160" /></svg>
        <div class="sweep"><Drawing painting={ring} {data} /></div>
      </div>
      <div class="letter w" data-cut-part="after" aria-hidden="true"><svg viewBox="0 0 136 100" preserveAspectRatio="none"><path d="M0 0H29L42 58L54 0H82L94 58L107 0H136L111 100H79L68 45L57 100H25Z" /></svg></div>
      <div class="who">
        {#if tagline}<p class="say line">{tagline}</p>{/if}
        <p class="sub">I’m JK, a data professional. This is my personal site, and AI agents write, test and ship its code. <a href="/projects/engine-room">How that works</a></p>
      </div>
      <div class="here">
        <div class="count">
          <Figure value={people} />
          <div class="more"><p class="say">{words.sub}</p><Change value={people} say={(by) => (by > 0 ? `${full(by)} more since the last check` : `${full(-by)} fewer since the last check`)} /></div>
        </div>
        {#if people !== null}<Key colour="text" round w={14} h={14}>{each}. The hollow one is you. The ring fills up to the next check, every 30 seconds.</Key>{/if}
        <div class="still"><HoldStill /></div>
      </div>
    </div>
  </section>
</Track>

<style>
  .poster { container-type: inline-size; overflow: clip; }
  /* The name is as wide as the page: it is about 12.3 times as wide as its letters are high. NOW gets the height that is left. */
  .cover {
    --wide: calc(100cqi - 2 * var(--gutter));
    --name: calc(var(--wide) / (12.32 * var(--display-fit, 1)));
    --under: 180px;
    --lh: clamp(20vw, calc(100svh - var(--site-nav-height) - var(--name) * 0.74 - 2 * var(--gutter) - 2 * var(--gap) - var(--under)), 31vw);
    --gap: clamp(16px, 1.7vw, 32px);
    display: grid;
    grid-template: 'name name name' auto 'n o w' var(--lh) 'who on here' auto / minmax(0, 1fr) var(--lh) minmax(0, 1.25fr);
    align-content: start;
    gap: var(--gap) 1.6vw;
    min-height: calc(100svh - var(--site-nav-height));
    padding: var(--gutter);
  }
  .long { --under: 225px; }
  .name { grid-area: name; margin: 0 0 0 -0.02em; font-family: var(--font-display); font-weight: var(--font-display-weight); font-size: var(--name); line-height: 0.74; letter-spacing: var(--tracking-title); text-transform: uppercase; white-space: nowrap; }
  .letter { position: relative; height: var(--lh); }
  .letter svg { display: block; width: 100%; height: 100%; fill: var(--p-text); }
  .n { grid-area: n; }
  .o { grid-area: o; }
  .w { grid-area: w; }
  .o svg { fill: none; stroke: var(--c-orange); stroke-width: 80; }
  .sweep { position: absolute; inset: 0; }

  .who { grid-area: who; display: grid; align-content: start; gap: 12px; }
  .line { overflow-wrap: anywhere; }
  .long .line { font-size: var(--fs-body-lg); }
  .here { grid-area: here; display: grid; grid-template-columns: 1fr auto; align-content: start; align-items: center; gap: 14px 18px; }
  .here > :global(.key) { grid-column: 1 / -1; grid-row: 2; }
  .count { display: flex; align-items: center; gap: 18px; }
  .count :global(.figure) { font-size: clamp(4.75rem, 7vw, 8rem); line-height: 0.8; }

  .more { position: relative; }
  .more > :global(.change) { position: absolute; top: 100%; left: 0; white-space: nowrap; }
  .sub a { white-space: nowrap; }

  /* Hangs out from under the O, with a stem as wide as the ring is thick. */
  .on { grid-area: on; justify-self: center; display: grid; justify-items: center; align-content: start; gap: 10px; margin-top: calc(var(--gap) * -1 - var(--lh) * 0.08); color: inherit; text-decoration: none; }
  .on svg { width: calc(var(--lh) * 0.35); fill: var(--c-orange); transform-origin: top; animation: out 0.7s cubic-bezier(0.2, 0.9, 0.2, 1) 0.7s backwards, nod 2.6s ease-in-out 2.4s infinite; }
  .on p { margin: 0; font-size: var(--fs-body); line-height: 1.3; }
  .on:hover p { text-decoration: underline; text-underline-offset: 0.2em; }
  @keyframes out { from { transform: scaleY(0.1); } }
  @keyframes nod { 0%, 60%, 100% { transform: none; } 30% { transform: translateY(9%); } }

  /* The word comes up once, a letter at a time. It ends where it would be anyway. */
  .entering .letter { animation: rise 0.8s cubic-bezier(0.2, 0.9, 0.2, 1) both; }
  .entering .n { --by: 18%; }
  .entering .o { --by: -14%; animation-duration: 0.95s; }
  .entering .w { --by: 26%; }
  @keyframes rise { from { transform: translateY(var(--by)); opacity: 0; } }

  /* On a phone who is here and what to do about it stand either side of the arrow. */
  @media (max-width: 820px) {
    .cover {
      --lh: 46vw;
      --gap: 16px;
      grid-template: 'name name name name name' auto 'n o o o w' var(--lh) 'count count on on on' auto 'who who who who who' auto 'key key key key key' auto 'still still still still still' auto / minmax(0, 1fr) calc(var(--lh) * 0.3) calc(var(--lh) * 0.4) calc(var(--lh) * 0.3) minmax(0, 1.15fr);
      column-gap: 0;
    }
    .n { margin-right: 7px; }
    .w { margin-left: 7px; }
    .name { font-size: calc(var(--wide) / (6.65 * var(--display-fit, 1))); line-height: 0.82; }
    .name span { display: block; }
    .last { font-size: calc(var(--wide) / (5.6 * var(--display-fit, 1))); }
    .here { display: contents; }
    .count { grid-area: count; display: grid; align-content: start; gap: 8px; padding-right: 12px; }
    /* No room to say so in words here. The figure rolls and a dot turns up in the O. */
    .more > :global(.change) { display: none; }
    .count .say { font-size: var(--fs-body); line-height: 1.25; }
    .here > :global(.key) { grid-area: key; }
    .still { grid-area: still; }
    .on { justify-self: stretch; grid-template-columns: auto 1fr; align-items: center; justify-items: start; gap: 14px; }
    .on svg { width: calc(var(--lh) * 0.4); }
    .on p { padding-top: calc(var(--lh) * 0.08); }
  }
</style>
