<script lang="ts">
  import Layout from '$lib/components/sr/Layout.svelte';
  // Develop — an idea's way from a suggestion to live, and back again a month later. The
  // stations are the queue's own states (selfimprove/handoff.ts): JOURNEY_COPY is checked
  // against that type, so a state the queue grows appears here or the type check fails.
  //
  // Bands: the assembly line under the headline, where everything is now, the ways to ask,
  // and what it may not do alone.
  import LeafHead from '../../components/LeafHead.svelte';
  import PageFoot from '../../components/PageFoot.svelte';
  import Band from '../../components/kit/Band.svelte';
  import Masthead from '../../components/kit/Masthead.svelte';
  import Split from '../../components/kit/Split.svelte';
  import Wall from '../../components/kit/Wall.svelte';
  import Stat from '../../components/viz/Stat.svelte';
  import Stats from '../../components/viz/Stats.svelte';
  import AssemblyLine from '../../components/art/build/AssemblyLine.svelte';
  import { BUILD_COPY as C, JOURNEY_COPY, DEVELOP_COPY as D } from '../../lib/build';
  import { app } from '../../lib/appState.svelte';

  let { data } = $props();
  const f = $derived(data.facts.build);
  const live = $derived(data.live.build);
  const eli = $derived(app.narrative === 'eli5');
  const t = (x: { plain: string; eng: string }) => (eli ? x.plain : x.eng);

  // The stations that wait on me rather than on a session.
  const MINE = new Set(['suggested', 'ready']);
  const stations = $derived(Object.entries(JOURNEY_COPY).map(([id, c]) => ({ id, label: c.label, text: t(c), mine: MINE.has(id) })));
</script>
<svelte:head><title>Develop — Build — The Engine Room</title></svelte:head>
<Wall><Layout>
{#snippet head()}
<LeafHead part="build" title="Develop" line={C.develop.line.eng} lineEli5={C.develop.line.plain}>
  {#snippet art()}
    <p class="sub hint">{t(D.line)}</p>
    <AssemblyLine {stations} />
  {/snippet}
</LeafHead>
{/snippet}
<Band ground="ink" label="Where everything is now">
  <Masthead kicker="Right now" lines={['One queue,', 'all of it *here*']} />
  <Stats min={220}>
    <Stat value={live ? (live.lanes.queued ?? 0) : null} label="waiting their turn" lead />
    <Stat value={live ? (live.lanes.building ?? 0) : null} label="being built" lead />
    <Stat value={live ? (live.lanes.ready ?? 0) : null} label="waiting for me to try them" lead />
    <Stat value={live ? (live.lanes.live ?? 0) : null} label="live" lead />
    <Stat value={f.checkAfterDays} unit="days" label="after that, it asks whether it worked" lead />
  </Stats>
</Band>

<Band ground="petrol" id="chat" label="Asking for a change" fade>
  <Split top>
    {#snippet intro()}<Masthead stack kicker="Asking for one" lines={['Say it *once*,', 'anywhere']} strap={t(D.ask)} />{/snippet}
    <div class="stacked">
      <p class="say">{t(D.card)}</p>
      <p class="sub">{t(D.same)}</p>
    </div>
  </Split>
</Band>

<Band ground="cream" label="What it may not do alone">
  <Split top>
    {#snippet intro()}<Masthead stack kicker="On a short lead" lines={['It can’t', 'press *merge*']} strap={t(D.merge)} />{/snippet}
    <p class="say">{t(D.refuse)}</p>
  </Split>
</Band>

<PageFoot />
</Layout></Wall>

<style>
  .stacked { display: grid; gap: 24px; }
  .hint { padding-bottom: 24px; }
</style>
