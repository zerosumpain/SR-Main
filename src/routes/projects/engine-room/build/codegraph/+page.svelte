<script lang="ts">
  import Layout from '$lib/components/sr/Layout.svelte';
  // Codegraph — the build's old memory, retired. Everything drawn here is pinned in
  // ../../lib/codegraph, as it stood on the day it was switched off.
  //
  // Bands: the library of lessons, the graph you can pull about, the ranking, and the query
  // budget.
  import LeafHead from '../../components/LeafHead.svelte';
  import PageFoot from '../../components/PageFoot.svelte';
  import Band from '../../components/kit/Band.svelte';
  import Masthead from '../../components/kit/Masthead.svelte';
  import Split from '../../components/kit/Split.svelte';
  import Wall from '../../components/kit/Wall.svelte';
  import Bars from '../../components/viz/Bars.svelte';
  import Stat from '../../components/viz/Stat.svelte';
  import Stats from '../../components/viz/Stats.svelte';
  import Shelves from '../../components/art/build/Shelves.svelte';
  import MemoryGraph from '../../components/art/build/MemoryGraph.svelte';
  import { BUILD_COPY as C, EDGE_COPY, CODEGRAPH_EXTRA as X } from '../../lib/build';
  import { app } from '../../lib/appState.svelte';
  import { CODEGRAPH_RETIRED, LESSONS_HELD } from '../../lib/codegraph';

  let { data } = $props();
  const g = $derived(data.facts.build.codegraph);
  const gates = $derived(data.facts.build.gates.filter((x) => x !== 'cmd' && x !== 'gate'));
  const eli = $derived(app.narrative === 'eli5');
  const t = (x: { plain: string; eng: string }) => (eli ? x.plain : x.eng);

  let edge = $state<string | null>(null);
  const share = $derived(g.maxBudget > 0 ? g.defaultBudget / g.maxBudget : 0);
</script>
<svelte:head><title>Codegraph — Build — The Engine Room</title></svelte:head>
<Wall><Layout>
{#snippet head()}
<LeafHead part="build" title="Codegraph" line={C.codegraph.line.eng} lineEli5={C.codegraph.line.plain}>
  {#snippet art()}<Shelves lessons={LESSONS_HELD} />{/snippet}
</LeafHead>
{/snippet}
<Band ground="cream" pad="tight" label="Retired"><p class="say">{CODEGRAPH_RETIRED}</p></Band>
<Band ground="ink" label="The graph">
  <Masthead kicker="The graph" lines={['Pull its old memory', '*about*']} strap={t(X.graph)} />
  <MemoryGraph kinds={g.edgeKinds} edgeCopy={EDGE_COPY} nodeCopy={X.nodes} {gates} selected={edge} onselect={(k) => (edge = k)} />
  <div class="after">
    <Stats min={240}>
      <Stat value={g.edgeKinds.length} label="kinds of link between things" lead />
      <Stat value={g.maxHops} label="hops a question could walk" lead />
      <Stat value={g.maxLimit} label="answers per question, at most, back then" lead />
    </Stats>
  </div>
</Band>

<Band ground="cream" label="Ranking">
  <Split top>
    {#snippet intro()}<Masthead stack kicker="Ranking" lines={['A lesson was', 'worth what', 'it *did*']} strap={t(C.codegraph.ranking)} />{/snippet}
    <p class="sub">The multiplier a lesson got from the verdict of the build it came from. A lesson from a verified build counted in full.</p>
    <Bars max={1} items={g.verdicts.filter((v) => v.weight != null).map((v) => ({ label: v.id, value: v.weight as number }))} />
  </Split>
</Band>

<Band ground="petrol" label="Asking it" fade>
  <Masthead kicker="Asking it" lines={['Every answer', 'was cut to *size*']} strap={t(X.budget)} />
  <div class="cut" role="img" aria-label="A default answer got {g.defaultBudget} characters, out of a ceiling of {g.maxBudget}."><span style="width: {share * 100}%"></span></div>
  <Stats min={240}>
    <Stat value={g.defaultBudget} label="characters an answer got by default, the orange part" lead />
    <Stat value={g.maxBudget} label="characters at most, however it asked" lead />
    <Stat value={g.evidenceMaturity} label="settled uses before ranking trusted outcomes over recency" lead />
  </Stats>
</Band>

<PageFoot />
</Layout></Wall>

<style>
  .after { margin-top: clamp(36px, 4vw, 56px); }
  .cut { height: clamp(60px, 8cqi, 110px); margin-bottom: 36px; background: var(--c-cream); }
  .cut span { display: block; height: 100%; background: var(--p-mark); }
</style>
