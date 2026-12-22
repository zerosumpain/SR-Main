<script lang="ts">
  import Layout from '$lib/components/sr/Layout.svelte';
  // Daydream — the part's hub. The eye beside the claim, the live funnel under it, then the
  // three chapters as questions.
  import PartHub from '../components/PartHub.svelte';
  import PageFoot from '../components/PageFoot.svelte';
  import Wall from '../components/kit/Wall.svelte';
  import Split from '../components/kit/Split.svelte';
  import Masthead from '../components/kit/Masthead.svelte';
  import Stat from '../components/viz/Stat.svelte';
  import Stats from '../components/viz/Stats.svelte';
  import Eye from '../components/art/Eye.svelte';
  import ImpactFunnel from '../components/art/daydream/ImpactFunnel.svelte';
  import { DAYDREAM_COPY as C } from '../lib/daydream';
  import { app } from '../lib/appState.svelte';

  let { data } = $props();
  const f = $derived(data.facts.daydream);
  const d = $derived(data.live.daydream);
  const eli = $derived(app.narrative === 'eli5');
  const funnel = $derived([
    { label: 'Spotted', sub: 'notes it wrote me', value: d?.funnel.spotted ?? null },
    { label: 'Decided', sub: 'I gave a verdict', value: d?.funnel.decided ?? null },
    { label: 'Useful', sub: 'I said it helped', value: d?.funnel.useful ?? null },
    { label: 'Acted on', sub: 'something happened', value: d?.funnel.actedOn ?? null },
    { label: 'Result', sub: 'it came to something', value: d?.funnel.result ?? null },
  ]);
</script>
<svelte:head><title>Daydream — The Engine Room</title></svelte:head>
<Wall><Layout>
<PartHub part="daydream">
  {#snippet art()}<Eye cadence={f.cadenceMinutes} hours={f.activeHours} />{/snippet}

  <Split top wide>
    {#snippet intro()}
      <div class="live">
        <Masthead stack size="md" kicker={`Live, the last ${f.impactWindowDays} days`} lines={['From noticed', 'to useful']} strap={eli ? C.live.plain : C.live.eng} />
        <Stats min={170}>
          <Stat value={d?.hitRate == null ? null : Math.round(d.hitRate * 100)} unit="%" label="of the notes I rated were useful" lead />
          <Stat value={d ? d.checks.running + d.checks.awaiting : null} label="double-checks open right now" lead />
        </Stats>
      </div>
    {/snippet}
    <ImpactFunnel stages={funnel} />
  </Split>
</PartHub>
<PageFoot />
</Layout></Wall>

<style>
  .live { display: grid; gap: 40px; }
</style>
