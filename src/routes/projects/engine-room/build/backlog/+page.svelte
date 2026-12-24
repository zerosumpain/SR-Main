<script lang="ts">
  import Layout from '$lib/components/sr/Layout.svelte';
  // Backlog — one intake, the work stages, and the nightly run that works through it. Every
  // stage, phase, cap and schedule is read from the feature (selfimprove/intake.ts,
  // selfimprove/types.ts, the heartbeat registry) by the layout load.
  //
  // Bands: the pipes ideas come down, the board, what never builds without my tap (capability
  // gaps and the never-autobuild channels from selfimprove/propose.ts), the night shift and
  // its budget, and the heartbeat clock.
  import LeafHead from '../../components/LeafHead.svelte';
  import PageFoot from '../../components/PageFoot.svelte';
  import Band from '../../components/kit/Band.svelte';
  import Masthead from '../../components/kit/Masthead.svelte';
  import Split from '../../components/kit/Split.svelte';
  import Wall from '../../components/kit/Wall.svelte';
  import Steps from '../../components/viz/Steps.svelte';
  import Stat from '../../components/viz/Stat.svelte';
  import Stats from '../../components/viz/Stats.svelte';
  import IdeaRivers from '../../components/art/build/IdeaRivers.svelte';
  import NightShift from '../../components/art/build/NightShift.svelte';
  import HeartbeatClock from '../../components/art/build/HeartbeatClock.svelte';
  import { BUILD_COPY as C, PHASE_COPY, SOURCE_COPY, ACTIVITY_COPY, BACKLOG_COPY, JOURNEY_COPY } from '../../lib/build';
  import { app } from '../../lib/appState.svelte';
  import { words } from '../../lib/format';
  import type { PhaseName } from '$lib/selfimprove/types';
  import type { IdeaSource } from '$lib/selfimprove/intake';

  let { data } = $props();
  const f = $derived(data.facts.build);
  const eli = $derived(app.narrative === 'eli5');
  const t = (x: { plain: string; eng: string }) => (eli ? x.plain : x.eng);

  // Retired channels stay on old rows; nothing new arrives through them, so they aren't drawn.
  const sources = $derived(
    f.ideaSources
      .filter((s) => s !== 'unattributed' && !SOURCE_COPY[s as IdeaSource].includes('retired'))
      .map((s) => ({ id: s, label: SOURCE_COPY[s as IdeaSource] })),
  );
  const phases = $derived(
    (Object.keys(PHASE_COPY) as PhaseName[]).map((p) => ({ id: p, label: words(p), text: t(PHASE_COPY[p]), skipped: 'retired' in PHASE_COPY[p] })),
  );
  const steps = (Object.keys(JOURNEY_COPY) as (keyof typeof JOURNEY_COPY)[]).map((id) => ({ id, label: JOURNEY_COPY[id].label }));
  let step = $state<keyof typeof JOURNEY_COPY>('suggested');
  const night = $derived(f.activities.find((a) => a.name === 'daydream-improve'));
  const acts = $derived(f.activities.map((a) => ({ ...a, what: ACTIVITY_COPY[a.name] })));
</script>
<svelte:head><title>Backlog — Build — The Engine Room</title></svelte:head>
<Wall><Layout>
{#snippet head()}
<LeafHead part="build" title="Backlog" line={C.backlog.line.eng} lineEli5={C.backlog.line.plain}>
  {#snippet art()}
    <IdeaRivers {sources} note={() => t(BACKLOG_COPY.rivers)} />
  {/snippet}
</LeafHead>
{/snippet}
<Band ground="cream" label="One idea">
  <Masthead kicker="One idea" lines={['What happens', 'to an *idea*']} strap={t(BACKLOG_COPY.answer)} />
  <Steps items={steps} selected={step} onselect={(id) => (step = id as typeof step)} />
  <p class="say told" aria-live="polite"><b>{JOURNEY_COPY[step].label}.</b> {t(JOURNEY_COPY[step])}</p>
</Band>

<Band ground="petrol" label="What waits for my yes">
  <Split top>
    {#snippet intro()}
      <div class="stacked">
        <Masthead stack kicker="Not built yet" lines={['Asked for,', 'and *waiting*']} strap={t(BACKLOG_COPY.gaps)} />
        <Stat value={f.gapDrainMinutes} unit="min" label="between sweeps for any ask a restart left behind" lead />
      </div>
    {/snippet}
    <p class="say">{t(BACKLOG_COPY.tap)}</p>
  </Split>
</Band>

<Band ground="ink" label="Overnight" fade>
  <Masthead kicker="Overnight" lines={['The night *shift*']}
    strap={`${t(BACKLOG_COPY.night)} It runs once a night${night?.window ? ` between ${night.window} UK time` : ''}, and only after ${f.idleMinutes} minutes with nobody using the site.`} />
  <NightShift {phases} />
  <div class="budget">
    <h3 class="title">The night’s budget, and it may not go over</h3>
    <Stats min={190}>
      <Stat value={f.night.maxCostUsd} format={(n) => `$${n.toFixed(2)}`} label="the most a night may spend on models" lead />
      <Stat value={f.night.maxLlmCalls} label="model calls, at most" lead />
      <Stat value={f.night.maxWallMinutes} unit="min" label="on the clock, at most" lead />
      <Stat value={f.night.maxToolsRepaired} label="broken tools repaired a night" lead />
    </Stats>
  </div>
</Band>

<Band ground="olive" label="The heartbeat">
  <Masthead kicker="The heartbeat" lines={['What runs,', 'and *when*']} strap={t(BACKLOG_COPY.heartbeat)} />
  <HeartbeatClock {acts} />
</Band>

<PageFoot />
</Layout></Wall>

<style>
  .stacked { display: grid; gap: 36px; }
  .told { padding-top: 24px; }
  .budget { margin-top: clamp(40px, 5vw, 72px); display: grid; gap: 28px; }
  .budget .title { --title: clamp(1.75rem, 3.6cqi, 3.5rem); }
</style>
