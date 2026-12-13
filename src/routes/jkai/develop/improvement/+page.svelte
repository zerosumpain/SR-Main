<script lang="ts">
  // Is the loop closing? Two dashboards showed a great deal about the
  // self-improvement engine — runs, phases, budget, generated code — and
  // neither showed whether anything it built was ever used. On the day the
  // merge started: 33 tools shipped in a fortnight, none ever called.
  import { mayFollow } from '$lib/member-view';
  import type { PageData } from './$types';
  import DaydreamShell from '$lib/components/jkai/daydream/hub/DaydreamShell.svelte';
  import DsVocab from '$lib/components/jkai/daydream/hub/DsVocab.svelte';
  import SectionHead from '$lib/components/sr/SectionHead.svelte';
  import NightTimeline from '$lib/components/builds/improvement/NightTimeline.svelte';
  import LoopScoreboard from '$lib/components/builds/improvement/LoopScoreboard.svelte';
  import { developRoomRail } from '$lib/builds/develop-nav';
  import RollupGrid from '$lib/components/jkai/daydream/hub/RollupGrid.svelte';
  import type { RollupCell } from '$lib/components/jkai/daydream/hub/types';
  import ImprovementPanel from '$lib/components/builds/improvement/ImprovementPanel.svelte';
  import ImprovementControls from '$lib/components/builds/improvement/ImprovementControls.svelte';

  let { data }: { data: PageData } = $props();

  // The loop as five even cells, in the order the work flows. A zero is a
  // fact and stays quiet; the first non-zero stage after a zero is where the
  // loop is currently stuck.
  const story = $derived(data.story);
  // Since D3 (2026-09-26) every
  // producer — the think loop's build notes, the workflow doctor, the nightly
  // question-miner, the owner — writes to ONE backlog, deduped at intake, and
  // nothing costly is built until the owner accepts an item's brief.
  const channelLine = $derived(
    Object.entries(story.intake.byChannel)
      .sort((a, b) => b[1] - a[1])
      .map(([c, n]) => `${n} ${c}`)
      .join(' · '),
  );
  const cells = $derived<RollupCell[]>([
    {
      key: 'intake',
      mark: '1',
      label: 'Ideas in, 7 days',
      value: String(story.intake.week),
      sub: channelLine || 'nothing new queued this week',
      tone: story.intake.week ? 'steady' : 'quiet',
      href: '/jkai/develop/backlog',
    },
    {
      key: 'tap',
      mark: '2',
      label: 'Waiting for your tap',
      value: String(story.awaitingTap),
      sub: 'a build or watch starts only once you accept its brief',
      tone: story.awaitingTap ? 'action' : 'quiet',
      href: '/jkai/develop/backlog',
    },
    {
      key: 'ideas',
      mark: '3',
      label: 'Deliverables queued',
      value: String(story.backlog.open),
      sub: `${story.backlog.engine} about the engine itself · ${story.backlog.shipped} shipped all time`,
      tone: story.backlog.open ? 'steady' : 'quiet',
      // The queue is its own room. The ledger below explains what changed;
      // Backlog is where waiting work is managed.
      href: '/jkai/develop/backlog',
    },
    {
      key: 'tools',
      mark: '4',
      label: `Tools built, ${data.loop.tools.windowDays}d`,
      value: String(data.loop.tools.shippedRecently),
      sub: `${data.loop.tools.shippedRecentlyCalled} of them called`,
      tone: data.loop.tools.shippedRecently ? (data.loop.tools.shippedRecentlyCalled ? 'good' : 'watch') : 'quiet',
    },
    {
      key: 'thoughts',
      mark: '5',
      label: 'Thoughts, 7 days',
      value: String(story.thoughts7d),
      sub: 'notes the think loop wrote',
      tone: story.thoughts7d ? 'steady' : 'quiet',
      // The daydream inbox is the owner's; a member's tile links nowhere.
      href: mayFollow('/jkai/daydreams', 'memberReach' in data ? data.memberReach : undefined) ? '/jkai/daydreams' : undefined,
    },
  ]);

</script>

<svelte:head><title>Improvement — jkai</title></svelte:head>

<DaydreamShell
  path="/jkai/develop/improvement"
  kicker="jkai · Build process · Improvement"
  title={['What it built', 'overnight']}
  standfirst="The nightly self-improvement run: what fired in the window and what it cost, whether anything it built is being used, and the loop from an idea arriving on the backlog to something shipped."
  readout={[
    { label: 'Ideas in, 7d', value: String(story.intake.week) },
    { label: 'Waiting for you', value: String(story.awaitingTap) },
    { label: 'Queued', value: String(story.backlog.open) },
  ]}
  tabs={developRoomRail()}
  active="improvement"
  footer={[
    'strangeramblings.com/jkai/develop/improvement',
    'ideas → your tap → build → verify → live',
    'switches and budget: the owner controls on this page',
  ]}
>
<DsVocab>
<nav class="improvement-actions" aria-label="Improvement actions">
  <a class="cta" href="/jkai/develop/doctor">Open Doctor →</a>
  {#if data.controls}<a class="btn" href="#controls">Controls ↓</a>{/if}
  <a class="btn" href="/jkai/develop/backlog">Epic backlog →</a>
</nav>

{#if !data.member && data.controls}
  <div class="improvement-controls">
    <ImprovementControls {...data.controls} />
  </div>
{:else if !data.member}
  <div class="improvement-controls"><div class="card t-urgent"><p class="card-body">The engine controls could not be read.</p></div></div>
{/if}

<!-- The night, before anything it produced. One window, one budget: a night
     that overruns is a night that stops rather than a night that spends, so
     what ran and what it cost is the frame for every count below. -->
<section class="band improvement-room" id="overnight">
  <div class="inner">
    <SectionHead
      strapCh={44}
      kicker="A / The overnight"
      title={['What it did while', 'you were asleep']}
      strap="One window, every activity that fired in it, one budget. The engine is scheduled by the heartbeat, so a pass that was scheduled and did not fire shows as a gap here rather than as a silence."
    />
    <NightTimeline night={data.night} />
  </div>
</section>

<section class="band improvement-room">
  <div class="inner">
    <SectionHead
      strapCh={44}
      kicker="B / Is the loop closing?"
      title={['What it built,', 'and what it used']}
      strap="Two dashboards showed everything about the self-improvement engine except whether a single thing it built was ever called. On the day this merged: 33 tools shipped, none used."
    />
    <LoopScoreboard health={data.loop} verdict={data.loopVerdict} />
  </div>
</section>


<section class="band improvement-room">
  <div class="inner">
    <SectionHead
      strapCh={44}
      kicker="C / The loop, end to end"
      title={['What it was asked for,', 'and what that built']}
      strap="Five stages in the order the work flows: ideas arriving on the one backlog (think-loop build notes, doctor escalations, questions you asked, your own entries), the ones waiting for your tap, the queue, the tools it keeps running, the notes the think loop writes. The first zero after a non-zero is where the loop is stuck."
    />
    {#if story.error}<p class="err">{story.error}</p>{/if}
    <RollupGrid {cells} min={190} />
    {#if data.improvement}
      <div class="ledger" id="improvement-ledger">
        <ImprovementPanel data={data.improvement} embedded />
      </div>
    {:else if data.member}
      <div class="card"><p class="card-body">The improvement ledger is John's: it is read from his own questions.</p></div>
    {:else}
      <div class="card t-urgent"><p class="card-body">The improvement ledger could not be read.</p></div>
    {/if}
  </div>
</section>
</DsVocab>
</DaydreamShell>

<style>
  .improvement-controls { padding: 18px clamp(20px, 3vw, 44px) 0; }
  .improvement-actions { display: flex; flex-wrap: wrap; gap: 8px; padding: 18px clamp(20px, 3vw, 44px); border-bottom: 1px solid var(--line); background: var(--surface-rail); }

  .ledger {
    margin-top: clamp(28px, 4vw, 56px);
    padding-top: clamp(24px, 3vw, 40px);
    border-top: 2px solid var(--text-primary);
  }
  .improvement-room { padding-block: clamp(20px, 2.5vw, 32px); }
  /* SectionHead is an .sr-grid cols: two here, side by side down to 640px. */
  .improvement-room :global(.sh.sr-grid) { align-items: start; display: grid; --cols: 2; --cols-phone: 2; gap: 20px; padding-bottom: 16px; border-bottom: 2px solid var(--line-strong); margin-bottom: 20px; }
  .improvement-room :global(.sh-title) { font-size: clamp(22px, 2.2vw, 30px); line-height: 1.05; }
  .improvement-room :global(.sh-kicker) { color: var(--accent-ink); margin-bottom: 8px; }
  .improvement-room :global(.sh-strap) { font-size: var(--fs-nav); }
  @media (max-width: 640px) { .improvement-room :global(.sh.sr-grid) { --cols-phone: 1; gap: 12px; } }
</style>
