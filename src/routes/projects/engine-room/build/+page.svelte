<script lang="ts">
  import Layout from '$lib/components/sr/Layout.svelte';
  // Build hub. The part's claim beside the wall it's building, then the live board: how many
  // features have been asked for, how many shipped, how many lessons it keeps, and every
  // delivery by the lane it has reached. Counts only, from live.server.ts.
  import PartHub from '../components/PartHub.svelte';
  import PageFoot from '../components/PageFoot.svelte';
  import Masthead from '../components/kit/Masthead.svelte';
  import Wall from '../components/kit/Wall.svelte';
  import StackBar from '../components/viz/StackBar.svelte';
  import Stat from '../components/viz/Stat.svelte';
  import Stats from '../components/viz/Stats.svelte';
  import Crane from '../components/art/build/Crane.svelte';
  import { LANE_COPY, BUILD_HUB_COPY } from '../lib/build';
  import { app } from '../lib/appState.svelte';
  import type { DevelopmentLane } from '$lib/builds/development-progress';

  let { data } = $props();
  const b = $derived(data.live.build);
  const eli = $derived(app.narrative === 'eli5');
  const lanes = $derived(
    (Object.keys(LANE_COPY) as DevelopmentLane[]).map((id) => ({ label: LANE_COPY[id], value: b?.lanes[id] ?? 0 })),
  );
</script>
<svelte:head><title>Build — The Engine Room</title></svelte:head>
<Wall><Layout>
<PartHub part="build" floor>
  {#snippet art()}<Crane asked={b?.deliveries ?? null} />{/snippet}
  <Masthead kicker="Live" lines={['Everything it’s', 'been *asked* to build']} strap={eli ? BUILD_HUB_COPY.live.plain : BUILD_HUB_COPY.live.eng} />
  {#if b}
    <Stats min={260}>
      <Stat value={b.deliveries} label="features asked for" lead />
      <Stat value={b.lanes.shipped ?? 0} label="shipped as pull requests or deploys" lead />
      <Stat value={b.lessons} label="lessons in the build’s memory" lead />
    </Stats>
    {#if b.deliveries > 0}<div class="bar"><StackBar segments={lanes.filter((l) => l.value > 0)} /></div>{/if}
  {:else}
    <p class="say">The live counts aren’t available right now, so nothing is shown rather than a guess.</p>
  {/if}
</PartHub>
<PageFoot />
</Layout></Wall>

<style>
  .bar { margin-top: clamp(32px, 4vw, 56px); }
</style>
