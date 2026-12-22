<script lang="ts">
  import Layout from '$lib/components/sr/Layout.svelte';
  // Impact — the live score. The share of rated notes I called useful, my verdicts week by
  // week, the funnel from spotted to done, and the caps that keep the loop small. Counts come
  // from the feature's own loadImpact(), trimmed in live.server.ts to totals; the caps are
  // read from the feature's modules.
  import LeafHead from '../../components/LeafHead.svelte';
  import PageFoot from '../../components/PageFoot.svelte';
  import Band from '../../components/kit/Band.svelte';
  import Masthead from '../../components/kit/Masthead.svelte';
  import Split from '../../components/kit/Split.svelte';
  import Wall from '../../components/kit/Wall.svelte';
  import Stat from '../../components/viz/Stat.svelte';
  import Stats from '../../components/viz/Stats.svelte';
  import HitRing from '../../components/art/daydream/HitRing.svelte';
  import WeekColumns from '../../components/art/daydream/WeekColumns.svelte';
  import ImpactFunnel from '../../components/art/daydream/ImpactFunnel.svelte';
  import PipMeter from '../../components/art/daydream/PipMeter.svelte';
  import { DAYDREAM_COPY as C } from '../../lib/daydream';
  import { app } from '../../lib/appState.svelte';

  let { data } = $props();
  const f = $derived(data.facts.daydream);
  const d = $derived(data.live.daydream);
  const eli = $derived(app.narrative === 'eli5');
  const t = (x: { plain: string; eng: string }) => (eli ? x.plain : x.eng);

  const funnel = $derived([
    { label: 'Spotted', sub: 'notes it wrote me', value: d?.funnel.spotted ?? null },
    { label: 'Decided', sub: 'I gave a verdict', value: d?.funnel.decided ?? null },
    { label: 'Useful', sub: 'I said it helped', value: d?.funnel.useful ?? null },
    { label: 'Acted on', sub: 'something happened', value: d?.funnel.actedOn ?? null },
    { label: 'Result', sub: 'it came to something', value: d?.funnel.result ?? null },
  ]);
</script>
<svelte:head><title>Impact — Daydream — The Engine Room</title></svelte:head>
<Wall><Layout>
{#snippet head()}
<LeafHead part="daydream" title="Impact" line={C.impact.line.eng} lineEli5={C.impact.line.plain}>
  {#snippet art()}
    <Split>
      {#snippet intro()}<HitRing rate={d?.hitRate ?? null} rated={d?.rated ?? null} windowDays={f.impactWindowDays} />{/snippet}
      <div class="stacked">
        <Masthead stack kicker={`Live, the last ${f.impactWindowDays} days`} lines={['Did it help?']} strap="Not how much it wrote, or how clever it sounded. Just whether I said it helped." />
        <Stats min={190}>
          <Stat value={d?.rated ?? null} label="notes I gave a verdict" lead />
          <Stat value={d?.noticed ?? null} label="notes that reached me" lead />
        </Stats>
      </div>
    </Split>
  {/snippet}
</LeafHead>
{/snippet}
<Band ground="cream" label="Verdicts by week">
  <Masthead kicker="Live, week by week" lines={['My verdicts,', 'every week']} strap={eli ? 'Each pile is a week, starting on a Monday. The bottom is what helped, the middle what didn’t, and the top what I haven’t got round to judging.' : 'Weekly verdict totals over the impact window, weeks starting Monday. Counts only.'} />
  {#if d && d.weeks.length}
    <WeekColumns weeks={d.weeks} />
  {:else}
    <p class="say">The live counts aren’t available right now. When they are, each week stands here as a pile.</p>
  {/if}
</Band>

<Band ground="ink" label="The funnel" fade>
  <Split top wide>
    {#snippet intro()}<Masthead stack kicker="From spotted to done" lines={['Most fall away,', 'on purpose']} strap={t(C.live)} />{/snippet}
    <ImpactFunnel stages={funnel} />
  </Split>
</Band>

<Band ground="olive" label="The caps">
  <Split top>
    {#snippet intro()}<Masthead stack kicker="On a short lead" lines={['Kept small', 'by design']} strap={t(C.impact.caps)} />{/snippet}
    <PipMeter value={f.dailyRaiseCap} label="notes it may raise with me in a day" sub="however much it finds" />
    <PipMeter value={f.maxNotesPerCycle} label="notes a single thought may write" />
    <PipMeter value={f.maxRounds} label="rounds of thinking per thought" />
    <PipMeter value={f.maxToolCalls} label="look-ups per thought" sub="each one a read of my data or the web, never both" />
  </Split>
</Band>

<PageFoot />
</Layout></Wall>

<style>
  .stacked { display: grid; gap: 36px; }
</style>
