<script lang="ts">
  // The news coming in, as a record on a turntable: a slip on the rim for each
  // story of yesterday's, a groove for every so many kept, a hole in the
  // middle for each source. The disc turns in CSS, which costs nothing; the
  // slips and the tongue they flick are canvas.
  import type { NowNews } from '$lib/now/now';
  import { eachWords, full, plural, tally } from '$lib/now/maths';
  import { grooves, label, rim, SLIP_CAP, sourceDots } from '$lib/now/record';
  import { useStage } from '$lib/now/stage.svelte';
  import Change from './Change.svelte';
  import Drawing from './Drawing.svelte';
  import Figure from './Figure.svelte';
  import Key from './Key.svelte';
  import Poster from './Poster.svelte';

  let { news }: { news: Omit<NowNews, 'talked'> | null } = $props();

  const stage = useStage();
  // A little below nine o'clock, clear of the figure.
  const left = rim(Math.PI - 0.2);
  const above = rim(-Math.PI / 2);
  const lines = $derived(grooves(news?.total ?? 0));
  const holes = $derived(sourceDots(news?.feeds ?? 0));
  const slip = $derived(tally(news?.day, SLIP_CAP).per);
  /** "4 minutes 26 seconds": how far apart they were, on average. */
  const gap = $derived.by(() => {
    const day = news?.day ?? 0;
    if (day < 2) return null;
    const s = Math.round(86_400 / day);
    if (s < 1) return 'less than a second';
    const parts = [[Math.floor(s / 3600), 'hour'], [Math.floor((s % 3600) / 60), 'minute'], [s % 60, 'second']] as const;
    return parts.filter(([n]) => n).slice(0, 2).map(([n, unit]) => `${n} ${plural(n, unit)}`).join(' ');
  });
</script>

{#snippet disc()}
  <svg class="disc" viewBox="-500 -500 1000 1000" aria-hidden="true">
    <circle r="392" fill="var(--c-deep)" />
    <!-- A little off centre, as they always are, so you can see it going round. -->
    <g class="turn wonky" fill="none" stroke="var(--c-pale)" stroke-width="1.8">
      {#each lines.radii as r, i (i)}<circle {r} cx="1.6" opacity={i % 2 ? 0.5 : 0.9} />{/each}
    </g>
    <g fill="var(--c-pale)" opacity="0.17">
      <path d="M0-384A384 384 0 0 1 192-332.5L75-130A150 150 0 0 0 0-150Z" />
      <path d="M0 384A384 384 0 0 1-192 332.5L-75 130A150 150 0 0 0 0 150Z" />
    </g>
    <!-- Once the page is awake the label is a painting, because the next poster comes out of it. -->
    {#if !stage?.live}
      <g class="turn">
        <circle r="138" fill="var(--c-orange)" />
        {#each holes.dots as d, i (i)}<circle cx={d.x} cy={d.y} r={holes.r} fill="var(--c-ink)" />{/each}
      </g>
      <circle r="16" fill="var(--p-ground)" />
    {/if}
  </svg>
{/snippet}

<Poster id="news" ground="petrol" label="News that came in, yesterday" quiet={news ? null : 'The record goes back on when the news does.'}>
  <div class="deck">
    <div class="words">
      <Change value={news?.day} say={(by) => (by > 0 ? `+${full(by)} ${plural(by, 'story', 'stories')}` : null)} />
      <div class="hero"><Figure value={news?.day} hero /></div>
      <p class="say">{plural(news?.day, 'story', 'stories')} came in. {#if news?.day}<b>{full(news.feeds)}</b> {plural(news.feeds, 'source has', 'sources have')} sent something in the week to midnight, and the site reads the headlines so I can pretend to have.{:else}Either nothing has happened or nobody has told me.{/if}</p>
      <div class="keys">
        {#if news?.day}<Key colour="text" w={18} h={6}>{eachWords('slip on the rim', slip, 'story', 'stories')}</Key>{/if}
        {#if news?.total}<Key colour="pale" w={18} h={3}>{eachWords('groove', lines.per, 'story kept', 'stories kept')}, {full(news.total)} in all</Key>{/if}
        {#if news?.feeds}<Key colour="orange" round>{eachWords('hole in the middle', holes.per, 'source', 'sources')}</Key>{/if}
      </div>
      <p class="sub">I opened {full(news?.readMonth)} {plural(news?.readMonth, 'story', 'stories')} myself in the 30 days to last midnight.{#if gap}{' '}The record turns once a minute and a turn stands for a day, so the slips go by a lot faster than the news did. In real time it was one every {gap}, on average.{/if}</p>
    </div>
    <div class="record" data-cut-part="record" data-cut-to>
      {@render disc()}
      {#if stage?.live}<div class="middle" data-cut-from="label"><Drawing painting={label} data={news?.feeds ?? 0} /></div>{/if}
      <div class="rim wide"><Drawing painting={left} data={news?.day ?? 0} touch /></div>
      <div class="rim phone"><Drawing painting={above} data={news?.day ?? 0} touch /></div>
    </div>
  </div>
</Poster>

<style>
  .deck { --hero-fit: 47cqi; --hero-max: min(27rem, 48svh); flex: 1; display: flex; align-items: flex-start; min-height: 700px; }
  .words { position: relative; z-index: 2; flex: none; width: 37cqi; max-width: 600px; display: grid; gap: 14px; margin-top: -20px; }
  .words b { font-weight: 700; }
  .hero { margin-bottom: 6px; }
  .keys { display: grid; gap: 8px; }
  .record { position: absolute; z-index: 1; width: min(78cqi, 1180px); aspect-ratio: 1; left: 51cqi; top: 50%; translate: 0 -50%; }
  .disc { position: absolute; inset: 0; width: 100%; height: 100%; overflow: visible; }
  /* As much wider than the disc as RIM_ROOM says. */
  .rim { position: absolute; inset: -12%; }
  /* As wide as LABEL says. */
  .middle { position: absolute; inset: 36.2%; }
  .phone { display: none; }
  .turn { transform-origin: 0 0; animation: turn 60s linear infinite; }
  .wonky { animation-duration: 1.8s; }
  /* Under the label as it grows, nobody can see the grooves wobble, and it is the dearest thing here to draw. */
  :global([data-leaving]) .wonky { animation-play-state: paused; }
  @keyframes turn { to { transform: rotate(-360deg); } }
  @media (max-width: 820px) {
    .deck { --hero-fit: calc(100cqi - 2 * var(--pad)); --hero-max: 13rem; display: block; min-height: 0; padding-bottom: 100cqi; }
    .words { width: auto; max-width: none; margin-top: -24px; }
    .record { width: 150cqi; left: -10cqi; top: auto; bottom: -58cqi; translate: none; }
    .wide { display: none; }
    .phone { display: block; }
  }
</style>
