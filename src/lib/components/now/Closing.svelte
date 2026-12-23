<script lang="ts">
  // The small print, drawn. Four dials say how often each kind of figure can
  // change, each hand going at its true speed; then where it all comes from,
  // and the way behind the scenes.
  import { dial, type DialData } from '$lib/now/dials';
  import type { RingData } from '$lib/now/ring';
  import Drawing from './Drawing.svelte';
  import HoldStill from './HoldStill.svelte';
  import Poster from './Poster.svelte';

  let { next, updated }: { next: RingData['next']; updated: string } = $props();

  const dials = $derived<{ data: DialData; when: string; what: string }[]>([
    { data: { kind: 'poll', next }, when: 'Every 30 seconds', what: "Who's here. The page asks again each time the hand comes round, and stops asking when you look at another tab." },
    { data: { kind: 'every', ms: 5 * 60_000 }, when: 'Every five minutes', what: 'Visitors and page views. The checks in between find the same numbers, which is why so little seems to happen.' },
    { data: { kind: 'day' }, when: 'At midnight', what: "AI calls, workflow runs, jkai's tools, agent sessions and the news. I can set those off myself, so they stop at last midnight and don't say what I'm doing now." },
    { data: { kind: 'once' }, when: 'When you load the page', what: 'Releases, daydreams, the valley, the weather, my walking, my steps and my heart rate. They sit still while you watch.' },
  ]);
  const links = [
    { href: '/releases', name: 'Every release', what: 'what changed, and when' },
    { href: '/projects/engine-room', name: 'The engine room', what: 'how the machines work' },
    { href: '/projects/engine-room/daydream', name: 'Daydream', what: 'how it thinks up its questions' },
    { href: '/projects/engine-room/build/develop#chat', name: 'jkai', what: 'how it builds what I ask for' },
    { href: '/health', name: 'The health record', what: 'more of my watch and phone' },
  ];
</script>

<Poster id="how" ground="ink" label="The small print" tall={false}>
  <div class="closing">
    <h3 class="title">What moves, and what doesn't</h3>
    <!-- The dials are what a heart or a sun turns into, so they do not fade in with the words; `late` is what does. -->
    <ul class="dials" data-cut-keep>
      {#each dials as d (d.when)}
        <li>
          <div class="face" data-cut-to={d.data.kind}><Drawing painting={dial} data={d.data} /></div>
          <h4 data-cut-part="late">{d.when}</h4>
          <p class="sub" data-cut-part="late">{d.what}</p>
        </li>
      {/each}
    </ul>
    <div class="foot" data-cut-part="late">
      <div class="from">
        <h4>Where it comes from</h4>
        <p class="say">Nothing here is typed by hand. Each figure is a query, each query leaves out names, and if a source is down you get a dash, not a guess.</p>
        <p class="sub">These figures were put together at {updated}. A drawing that keeps going is there for the fun of it or running at an average rate, and the average ones say so.</p>
        <HoldStill />
      </div>
      <nav aria-labelledby="how-links">
        <h4 id="how-links">Go behind it</h4>
        <ul class="links">
          {#each links as l (l.href)}<li><a href={l.href}><b>{l.name}</b><span>{l.what}</span></a></li>{/each}
        </ul>
      </nav>
    </div>
  </div>
</Poster>

<style>
  .closing { display: grid; gap: clamp(32px, 4vw, 60px); padding-block: 12px clamp(20px, 3vw, 44px); }
  ul { list-style: none; margin: 0; padding: 0; }
  h4 { margin: 0; font-family: var(--font-display); font-weight: var(--font-display-weight); font-size: var(--fs-display-xs); line-height: 1.1; letter-spacing: -0.03em; }
  .dials { display: flex; gap: clamp(20px, 3vw, 48px); }
  .dials li { flex: 1 1 0; min-width: 0; display: grid; align-content: start; gap: 10px; }
  .face { width: 100%; aspect-ratio: 1; margin-bottom: 8px; }
  .foot { display: flex; gap: clamp(28px, 5vw, 80px); padding-top: clamp(24px, 3vw, 40px); border-top: 4px solid var(--p-text); }
  .foot > * { flex: 1 1 0; min-width: 0; }
  .from { display: grid; align-content: start; justify-items: start; gap: 14px; }
  .links { margin-top: 12px; }
  .links a { display: flex; flex-wrap: wrap; align-items: baseline; justify-content: space-between; gap: 2px 20px; padding: 11px 0; border-top: 2px solid var(--p-text); color: inherit; text-decoration: none; }
  .links b { font-family: var(--font-display); font-weight: var(--font-display-weight); font-size: var(--fs-num-md); line-height: 1.1; letter-spacing: -0.035em; }
  .links span { color: var(--p-soft); font-size: var(--fs-body-sm); }
  .links a:hover :is(b, span) { color: var(--p-mark); }
  @media (max-width: 820px) {
    .dials { display: grid; gap: 16px; }
    .dials li { display: grid; grid-template-columns: 60px 1fr; gap: 2px 16px; }
    .dials .sub { font-size: var(--fs-body-sm); line-height: 1.4; }
    .face { grid-row: 1 / span 2; margin: 0; }
    .foot { flex-direction: column; }
  }
</style>
