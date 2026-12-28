<script lang="ts">
  import Layout from '$lib/components/sr/Layout.svelte';
  // Verification — the chain a repo build walks, and the gates it runs. Phases come from the
  // RepoVerificationPhase type (VERIFY_COPY is checked against it) and gate names from
  // ../../lib/codegraph.ts.
  //
  // Bands: the proof chain under the headline, the gates, and the hands-off rules beside a
  // drawing of the one door the builder can't open.
  import LeafHead from '../../components/LeafHead.svelte';
  import PageFoot from '../../components/PageFoot.svelte';
  import Band from '../../components/kit/Band.svelte';
  import Masthead from '../../components/kit/Masthead.svelte';
  import Split from '../../components/kit/Split.svelte';
  import Wall from '../../components/kit/Wall.svelte';
  import HandsOff from '../../components/art/build/HandsOff.svelte';
  import ProofChain from '../../components/art/build/ProofChain.svelte';
  import { BUILD_COPY as C, VERIFY_COPY, GATE_COPY, VERIFY_EXTRA as X } from '../../lib/build';
  import { app } from '../../lib/appState.svelte';
  import type { RepoVerificationPhase } from '$lib/verification/repo';
  import type { GateName } from '../../lib/codegraph';

  let { data } = $props();
  const f = $derived(data.facts.build);
  const eli = $derived(app.narrative === 'eli5');
  const t = (x: { plain: string; eng: string }) => (eli ? x.plain : x.eng);

  const phases = Object.keys(VERIFY_COPY) as RepoVerificationPhase[];
  const links = $derived(phases.map((p) => ({ id: p, label: VERIFY_COPY[p].label, text: t(VERIFY_COPY[p]) })));
  let phase = $state<string>('feedback_gate');
  let snapped = $state<string | null>(null);
  const status = $derived.by(() => {
    if (!snapped) return t(X.whole);
    const i = phases.indexOf(snapped as RepoVerificationPhase), j = phases.indexOf(phase as RepoVerificationPhase);
    return j > i ? 'This step never runs, because an earlier link is broken.' : j === i ? t(X.snapped) : 'This step passed before the break.';
  });
</script>
<svelte:head><title>Verification — Build — The Engine Room</title></svelte:head>
<Wall><Layout>
{#snippet head()}
<LeafHead part="build" title="Verification" line={C.verify.line.eng} lineEli5={C.verify.line.plain}>
  {#snippet art()}
    <p class="sub hint">{t(X.chain)}</p>
    <ProofChain {links} {snapped} selected={phase} onselect={(id) => (phase = id)} onsnap={(id) => (snapped = id)} />
    <div class="detail" data-ground={snapped ? 'ink' : 'cream'} aria-live="polite">
      <p class="title">{VERIFY_COPY[phase as RepoVerificationPhase].label}</p>
      <div><p class="say">{t(VERIFY_COPY[phase as RepoVerificationPhase])}</p><p class="say"><b>{status}</b></p></div>
    </div>
  {/snippet}
</LeafHead>
{/snippet}
<Band ground="ink" label="The gate">
  <Masthead kicker="The gate" lines={['What “passing”', '*means*']} strap={t(X.gates)} />
  <ul class="gates sr-grid" data-kind="tiles">
    {#each f.gates as g (g)}
      <li>
        <svg viewBox="0 0 60 60" aria-hidden="true"><rect width="60" height="60" fill="var(--p-mark)" /><path d="M14 31L26 43L47 18" fill="none" stroke="var(--c-ink)" stroke-width="10" /></svg>
        <p class="er-name">{GATE_COPY[g as GateName]}</p><code>{g}</code>
      </li>
    {/each}
  </ul>
</Band>

<Band ground="cream" label="Hands off" fade>
  <Split>
    {#snippet intro()}<Masthead stack kicker="Hands off" lines={['What it may', 'never touch', '*alone*']} strap={t(C.verify.rails)} /><p class="sub rev">{t(X.reviewer)}</p>{/snippet}
    <HandsOff />
  </Split>
</Band>

<PageFoot />
</Layout></Wall>

<style>
  .hint { padding-bottom: 24px; }
  .detail { margin-top: 28px; display: flex; flex-wrap: wrap; gap: 14px 40px; padding: clamp(20px, 2.6cqi, 36px); }
  .detail .title { --title: clamp(2rem, 4.2cqi, 4rem); flex: 1 1 260px; }
  .detail > div { flex: 1.7 1 320px; display: grid; gap: 10px; align-content: start; }
  .gates { --layout-tile-min: var(--layout-figure-min); list-style: none; margin: 0; padding: 0; gap: 32px 28px; }
  .gates li { display: grid; gap: 6px; align-content: start; }
  .gates svg { width: 60px; margin-bottom: 8px; }
  .gates p { margin: 0; font-size: clamp(1.375rem, 2.2cqi, 2rem); }
  .gates code { font-family: var(--font-mono); font-size: var(--fs-body-sm); color: var(--p-soft); }
  .rev { padding-top: 20px; }
</style>
