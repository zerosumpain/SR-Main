<script lang="ts">
  import Layout from '$lib/components/sr/Layout.svelte';
  // Develop — a delivery's stages, its release policies and the unattended limits. The stage
  // list is the DeliveryStage type itself: DELIVERY_COPY is checked against it, so a stage
  // the builder grows appears here or the type check fails.
  //
  // Bands: the assembly line under the headline, the brief lanes, how far it may travel,
  // autopilot's limits as a strip of rounds, then asking for a build in chat (where an ask may
  // come from, the card and its guards) and how it reports back. Commission sources, caps and push budget come from $lib/jkai/commission
  // and $lib/jkai/delivery-push through facts.server.ts.
  import LeafHead from '../../components/LeafHead.svelte';
  import PageFoot from '../../components/PageFoot.svelte';
  import Band from '../../components/kit/Band.svelte';
  import Masthead from '../../components/kit/Masthead.svelte';
  import Split from '../../components/kit/Split.svelte';
  import Wall from '../../components/kit/Wall.svelte';
  import Stat from '../../components/viz/Stat.svelte';
  import Stats from '../../components/viz/Stats.svelte';
  import AssemblyLine from '../../components/art/build/AssemblyLine.svelte';
  import ReleaseTrack from '../../components/art/build/ReleaseTrack.svelte';
  import { BUILD_COPY as C, DELIVERY_COPY, POLICY_COPY, BRIEF_LANE_COPY, DEVELOP_COPY, COMMISSION_SOURCE_COPY, CHAT_BUILD_COPY as K } from '../../lib/build';
  import { app } from '../../lib/appState.svelte';
  import type { DeliveryStage, ReleasePolicy, BriefLaneKind, CommissionSource } from '$lib/constants/development';

  let { data } = $props();
  const f = $derived(data.facts.build);
  const eli = $derived(app.narrative === 'eli5');
  const t = (x: { plain: string; eng: string }) => (eli ? x.plain : x.eng);

  // The stages that block on me rather than on the builder.
  const MINE = new Set<DeliveryStage>(['needs_input', 'review']);
  const stations = $derived(
    (Object.keys(DELIVERY_COPY) as DeliveryStage[]).map((s) => ({ id: s, label: DELIVERY_COPY[s].label, text: t(DELIVERY_COPY[s]), mine: MINE.has(s) })),
  );
  let policy = $state<string>('pull_request');
  const LANE_NAME: Record<BriefLaneKind, string> = { site: 'This site', studio: 'The studio', 'other-repo': 'Another repo' };

  const k = $derived(f.commissions);
  const live = $derived(data.live.build?.commissions ?? null);
  let source = $state<CommissionSource>('chat');
  const LANE_GROUND = ['petrol', 'olive', 'ink'];
</script>
<svelte:head><title>Develop — Build — The Engine Room</title></svelte:head>
<Wall><Layout>
{#snippet head()}
<LeafHead part="build" title="Develop" line={C.develop.line.eng} lineEli5={C.develop.line.plain}>
  {#snippet art()}
    <p class="sub hint">{t(DEVELOP_COPY.line)}</p>
    <AssemblyLine {stations} />
  {/snippet}
</LeafHead>
{/snippet}
<Band ground="cream" label="Which lane a brief belongs in">
  <Masthead kicker="Before anything is built" lines={['Which lane', 'does it *belong* in?']} strap={t(DEVELOP_COPY.lanes)} />
  <ul class="d-lanes">
    {#each f.briefLanes as l, i (l)}
      <li data-ground={LANE_GROUND[i % LANE_GROUND.length]}>
        <svg viewBox="0 0 100 90" aria-hidden="true"><path d="M30 0H70V44H100L50 90L0 44H30Z" fill="var(--p-mark)" /></svg>
        <h3 class="title">{LANE_NAME[l as BriefLaneKind] ?? l}</h3><p class="say">{BRIEF_LANE_COPY[l as BriefLaneKind]}</p>
      </li>
    {/each}
  </ul>
</Band>

<Band ground="ink" label="Release policy">
  <Masthead kicker="Release policy" lines={['How far may', 'it *travel*?']} strap={t(DEVELOP_COPY.track)} />
  <ReleaseTrack policies={f.releasePolicies} selected={policy} onselect={(id) => (policy = id)} text={t(POLICY_COPY[policy as ReleasePolicy])} />
</Band>

<Band ground="pale" label="Autopilot">
  <Masthead kicker="Unattended" lines={['Autopilot', 'on a *short lead*']} strap={t(C.develop.autopilot)} />
  <div class="rounds" role="img" aria-label="{f.autopilotRounds.default} rounds by default, {f.autopilotRounds.max} at most">
    {#each Array(f.autopilotRounds.max) as _, i (i)}<span class:def={i < f.autopilotRounds.default}>{i + 1}</span>{/each}
  </div>
  <p class="sub r-key">{t(DEVELOP_COPY.rounds)}</p>
  <Stats min={190}>
    <Stat value={f.autopilotRounds.default} label="rounds by default before it stops and asks" lead />
    <Stat value={f.autopilotRounds.max} label="rounds at most, whatever I set" lead />
    <Stat value={f.budget.maxIterations} label="agent iterations per build" lead />
    <Stat value={f.budget.maxMinutes} unit="min" label="per build, at most" lead />
    <Stat value={f.budget.maxIdleIterations} label="idle iterations before it gives up" lead />
  </Stats>
</Band>

<Band ground="petrol" id="chat" label="Asking for a build in chat" fade>
  <Split top>
    {#snippet intro()}<Masthead stack kicker="In conversation" lines={['Ask for it', 'in *chat*']} strap={t(K.line)} />{/snippet}
    <div class="stacked">
      <div class="er-chips" role="group" aria-label="Where a build can be asked for">
        {#each k.sources as s (s)}
          <button class="er-btn quiet" aria-pressed={source === s} onclick={() => (source = s as CommissionSource)}>{COMMISSION_SOURCE_COPY[s as CommissionSource].label}</button>
        {/each}
      </div>
      <p class="say asked" aria-live="polite"><b>{COMMISSION_SOURCE_COPY[source].label}.</b> {t(COMMISSION_SOURCE_COPY[source])}</p>
      <p class="sub">{t(K.card)}</p>
      <p class="sub">{t(K.refuse)}</p>
    </div>
  </Split>
</Band>

<Band ground="ink" label="What the card checks">
  <Masthead size="md" lines={['What the card checks', 'before it may start']} strap={t(K.guards)} />
  <Stats min={240}>
    <Stat value={live?.running ?? null} label="of my commissioned builds running right now" lead />
    <Stat value={k.maxLive} label="running at once, at most" lead />
    <Stat value={k.quotaCeiling.fiveHourPct} unit="%" label="of the five-hour ChatGPT window, and it won’t start" lead />
    <Stat value={k.quotaCeiling.weeklyPct} unit="%" label="of the ChatGPT week, and it won’t start" lead />
    <Stat value={k.budget.maxIterations} label="rounds a commissioned build may take" lead />
    <Stat value={k.budget.maxMinutes} unit="min" label="on the clock, at most" lead />
    <Stat value={k.budget.maxCostUsd} format={(n) => `$${n}`} label="the most it may spend" lead />
    <Stat value={live?.fromChat ?? null} label="builds I’ve asked for in chat so far" lead />
  </Stats>
</Band>

<Band ground="cream" label="How a commissioned build reports back">
  <Split top>
    {#snippet intro()}<Masthead stack kicker="Back in the thread" lines={['It tells me', 'how it’s *going*']} strap={t(K.back)} />{/snippet}
    <div class="stacked">
      <Stats min={190}>
        <Stat value={k.pushesPerDay} label="phone buzzes a day about builds, at most" lead />
        <Stat value={k.pushGapMinutes} unit="min" label="between buzzes about the same build" lead />
      </Stats>
      <p class="sub">{t(K.same)}</p>
    </div>
  </Split>
</Band>

<PageFoot />
</Layout></Wall>

<style>
  .stacked { display: grid; gap: 24px; }
  .hint { padding-bottom: 24px; }
  .d-lanes { list-style: none; margin: 0; padding: 0; display: flex; flex-wrap: wrap; gap: 14px; }
  .d-lanes li { --title: clamp(1.75rem, 3.4cqi, 3.25rem); flex: 1 1 280px; min-width: 0; padding: 0 24px 28px; display: grid; align-content: start; gap: 12px; }
  .d-lanes svg { width: 90px; margin-bottom: 14px; }
  .rounds { display: flex; flex-wrap: wrap; gap: 6px; }
  .rounds span { flex: 1 1 44px; max-width: 110px; aspect-ratio: 1; display: grid; place-items: center; background: var(--p-line); font-family: var(--font-display); font-weight: var(--font-display-weight); font-size: clamp(1.25rem, 2.4cqi, 2.25rem); letter-spacing: var(--tracking-title); }
  .rounds .def { background: var(--c-ink); color: var(--c-cream); }
  .r-key { padding: 16px 0 36px; }
  .asked { min-height: 4.5em; }
</style>
