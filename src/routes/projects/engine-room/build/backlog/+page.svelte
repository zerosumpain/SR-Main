<script lang="ts">
  import Layout from '$lib/components/sr/Layout.svelte';
  // Backlog — one intake, the work stages, and the nightly run that works through it. Every
  // stage, phase, cap and schedule is read from the feature (selfimprove/board.ts,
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
  import { BUILD_COPY as C, PHASE_COPY, SOURCE_COPY, ACTIVITY_COPY, BACKLOG_COPY, CHAT_BUILD_COPY as K, NEVER_AUTOBUILD_COPY } from '../../lib/build';
  import { app } from '../../lib/appState.svelte';
  import { words } from '../../lib/format';
  import type { PhaseName } from '$lib/selfimprove/types';
  import type { IdeaSource } from '$lib/selfimprove/board';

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
  let stage = $state<string>('proposed');
  const stageInfo = $derived(f.workStages.find((s) => s.id === stage) ?? f.workStages[0]);
  const night = $derived(f.activities.find((a) => a.name === 'daydream-improve'));
  const waits = $derived(f.commissions.neverAutobuild.map((s) => ({ id: s, label: NEVER_AUTOBUILD_COPY[s] ?? SOURCE_COPY[s as IdeaSource] ?? s })));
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
<Band ground="cream" label="The board">
  <Masthead kicker="The board" lines={['What happens', 'to an *idea*']} strap={t(BACKLOG_COPY.board)} />
  <Steps items={f.workStages.map((s) => ({ id: s.id, label: s.label }))} selected={stage} onselect={(id) => (stage = id)} />
  <p class="say told" aria-live="polite"><b>{stageInfo.label}</b> {stageInfo.question}.</p>
</Band>

<Band ground="petrol" label="What waits for my yes">
  <Split top>
    {#snippet intro()}
      <div class="stacked">
        <Masthead stack kicker="Not built yet" lines={['Asked for,', 'and *waiting*']} strap={t(K.gaps)} />
        <Stat value={f.commissions.gapDrainMinutes} unit="min" label="between sweeps for any ask a restart left behind" lead />
      </div>
    {/snippet}
    <p class="say">{t(K.tap)}</p>
    <ul class="er-list">{#each waits as w (w.id)}<li><b>{w.label}</b></li>{/each}</ul>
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
      <Stat value={f.night.maxDeliveries} label="new deliveries started a night" lead />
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
