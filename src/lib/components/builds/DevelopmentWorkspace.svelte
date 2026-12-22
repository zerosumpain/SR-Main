<script lang="ts">
  import DevelopmentPreview from './DevelopmentPreview.svelte';
  import { previewAccess } from '$lib/builds/preview-access';
  import DevelopmentCodeContext from './DevelopmentCodeContext.svelte';
  import DevelopmentModelSelect from './DevelopmentModelSelect.svelte';
  import DevelopmentBriefCheck from './DevelopmentBriefCheck.svelte';
  import { acknowledgementKeys } from '$lib/jkai/development-brief';
  import type { BriefLint } from '$lib/constants/development';
  let modelId = $state('');
  // The cover says the one next thing to do; the sticky rail keeps the build
  // controls reachable. A question the builder is stuck on comes before
  // everything else on whichever tab is open.
  // Inside `SrScope` for the design system's fields and buttons, unthemed: the
  // /jkai layout owns day and night here.
  import { onMount } from 'svelte';
  import DevelopmentBuildProgress from './DevelopmentBuildProgress.svelte';
  import DevelopmentBuildActivity from './DevelopmentBuildActivity.svelte';
  import DaydreamShell from '$lib/components/jkai/daydream/hub/DaydreamShell.svelte';
  import SrScope from '$lib/components/sr/SrScope.svelte';
  import { developStep } from '$lib/builds/develop-rows';
  import type { ShellTab } from '$lib/components/jkai/daydream/hub/types';
  import type { DevelopmentProgress } from '$lib/builds/development-progress';
  import { replaceState } from '$app/navigation';
  import { PRODUCT_AREAS, RELEASE_POLICIES, AUTOPILOT_ROUNDS, releaseBlocker, type DeliveryState, type ReleasePolicy } from '$lib/jkai/development';
  import { RELEASE_POLICY_LABELS } from '$lib/constants/development';
  let { buildId }: { buildId: string } = $props();
  type Snapshot = {
    progress?: DevelopmentProgress;
    delivery: { revision: number; state: DeliveryState };
    build: { outcome?: string | null; heartbeatAt?: string | null; updatedAt?: string; failure?: { message?: string; kind?: string } | null; prompt: string; title: string; status: string; modelId: string; modelProvider?: string; iterationsCompleted: number; costUsd: string | null; budgetConfig: { maxCostUsd?: number; maxTotalMinutes?: number; maxIterations?: number; maxTokensPerIteration?: number } };
    instructions: Array<{ id: number; content: string; consumedAt: string | null; acknowledgedAt: string | null; dispatchedAt: string | null; cancelledAt: string | null }>;
    notes: Array<{ id: number; content: string }>;
    events: Array<{ id: number; kind: string; createdAt: string }>;
    lessons: Array<{ id: string; lesson: string; evidence: string; expiresAt: string; stale?: boolean }>;
    blocker: string | null;
  };
  let snapshot = $state<Snapshot | null>(null);
  let tab = $state('Brief'); let busy = $state(false); let error = $state(''); let connection = $state('Loading');
  let previewPending = $state(false);
  let outcome = $state(''); let constraints = $state(''); let routes = $state(''); let newRoutes = $state(''); let criteria = $state(''); let area = $state('Platform');
  let overrideLane = $state(false); let overrideLint = $state(false);
  // The check of an edit to an ACCEPTED brief, which the server refuses without
  // saving — so it never reaches the stored state, and lives here instead.
  let editLint = $state<BriefLint | null>(null);
  let scope = $state(''); let dependencies = $state(''); let assumptions = $state(''); let questions = $state(''); let validation = $state('');
  let feedback = $state(''); let grooming = $state(false);
  const briefFields = () => ({ outcome, constraints, routes, newRoutes, criteria, area, scope, dependencies, assumptions, questions, validation, modelId });
  let instruction = $state(''); let question = $state(''); let answers = $state<Record<string, string>>({});
  let evidence = $state<Record<string, string>>({}); let verdicts = $state<Record<string, string>>({});
  let lesson = $state(''); let lessonEvidence = $state(''); let note = $state('');
  let now = $state(Date.now());
  let requestedTab: string | null = null;
  const TAB_NAMES = ['Brief', 'Build', 'Preview', 'Delivery'];
  function selectTab(id: string) {
    if (!TAB_NAMES.includes(id)) return;
    tab = id;
    const url = new URL(location.href); url.searchParams.set('tab', id.toLowerCase());
    replaceState(url, {});
  }
  let policyDraft = $state<ReleasePolicy>('preview_only');
  let rounds = $state<number>(AUTOPILOT_ROUNDS.default);
  let evidenceCandidate: string | null = null; let briefRevision = 0; let loadedBrief = ''; let initialized = false; let refreshing = false;
  const deliveryState = $derived(snapshot?.delivery.state);
  const expiredPreview = $derived(previewAccess(deliveryState?.preview.url ?? null, now).expired);
  const preparing = $derived(previewPending || deliveryState?.preview.status === 'starting');
  const canInspect = $derived(!!snapshot?.progress?.iterations.some(i => i.tokensUsed > 0) && !!deliveryState?.brief.acceptedAt && !deliveryState?.acceptedAt);
  const running = $derived(snapshot?.build.status === 'running' || snapshot?.build.status === 'queued');
  const pilot = $derived(deliveryState?.autopilot);
  const flying = $derived(Boolean(pilot?.enabled && !pilot.stopReason));
  const release = $derived(deliveryState?.release);
  const blockedFromRelease = $derived(deliveryState ? releaseBlocker(deliveryState) : 'Loading.');
  /**
   * The revision a verdict is about: the one the preview is serving, which is
   * what the owner is actually looking at. It is deliberately NOT always the
   * newest candidate — a working preview is retained while the next revision is
   * checked — and judging the thing on screen is the only honest reading.
   */
  const judgedRevision = $derived(deliveryState?.preview.revision ?? deliveryState?.candidate ?? null);
  const previewIsBehind = $derived(Boolean(judgedRevision && deliveryState?.candidate && judgedRevision !== deliveryState.candidate));
  let request = $state('');
  async function refresh() {
    if (refreshing) return; refreshing = true;
    try {
      const response = await fetch(`/api/jkai/development/${buildId}`);
      if (!response.ok) throw new Error('Workspace unavailable');
      snapshot = await response.json(); connection = 'Connected';
      if (!initialized && snapshot) tab = requestedTab ?? (snapshot.delivery.state.preview.url || ['failed', 'starting'].includes(snapshot.delivery.state.preview.status) ? 'Preview' : snapshot.delivery.state.brief.acceptedAt ? 'Build' : 'Brief');
      if (snapshot && (!initialized || (snapshot.delivery.state.brief.revision !== briefRevision && JSON.stringify(briefFields()) === loadedBrief))) {
        const s = snapshot.delivery.state; briefRevision = s.brief.revision; outcome = s.brief.outcome; constraints = s.brief.constraints; routes = s.brief.routes.join('\n'); newRoutes = (s.brief.newRoutes ?? []).join('\n');
        overrideLane = false; overrideLint = false;
        scope = s.brief.scope ?? ''; dependencies = s.brief.dependencies ?? ''; assumptions = s.brief.assumptions ?? ''; questions = s.brief.questions ?? ''; validation = s.brief.validation ?? '';
        modelId = snapshot.build.modelId;
        criteria = s.criteria.map((c) => c.text).join('\n'); area = s.area;
        policyDraft = s.releasePolicy; rounds = s.autopilot?.maxRounds ?? AUTOPILOT_ROUNDS.default;
        for (const c of s.criteria) { evidence[c.id] = c.evidence; verdicts[c.id] = c.verdict; }
        evidenceCandidate = s.candidate;
        loadedBrief = JSON.stringify(briefFields());
        initialized = true;
      }
      if (snapshot && snapshot.delivery.state.candidate !== evidenceCandidate) {
        // Keep what is in the boxes. Under an unattended run the candidate
        // advances every round, and clearing the fields threw away observations
        // the owner was in the middle of typing — which is most of why saving
        // evidence "did not work". A verdict is recorded against the revision
        // actually on screen, so a moving candidate does not invalidate it.
        evidenceCandidate = snapshot.delivery.state.candidate;
        for (const c of snapshot.delivery.state.criteria) {
          if (evidence[c.id] === undefined) evidence[c.id] = c.evidence;
          if (verdicts[c.id] === undefined) verdicts[c.id] = c.verdict;
        }
      }
    } catch { connection = 'The connection dropped. What you saved is safe, and this page keeps trying.'; }
    finally { refreshing = false; }
  }
  onMount(() => { void (async () => {
    const url = new URL(location.href);
    requestedTab = TAB_NAMES.find(name => name.toLowerCase() === url.searchParams.get('tab')) ?? null;
    const auto = url.searchParams.get('refine') === '1';
    if (auto) { url.searchParams.delete('refine'); replaceState(url, {}); }
    await refresh();
    if (auto && snapshot && !snapshot.delivery.state.grooming && !snapshot.delivery.state.brief.acceptedAt) await refine();
  })(); const timer = setInterval(() => { now = Date.now(); void refresh(); }, 3000); return () => clearInterval(timer); });
  async function act(action: string, fields: Record<string, unknown> = {}) {
    if (!snapshot) return false;
    const previewAction = action === 'inspect_preview' || action === 'preview';
    if (previewAction && preparing) return false;
    if (previewAction) previewPending = true;
    else busy = true;
    error = '';
    if (action === 'inspect_preview' || action === 'preview') selectTab('Preview');
    try {
      const response = await fetch(`/api/jkai/development/${buildId}`, { method: 'POST', headers: { 'content-type': 'application/json' },
        body: JSON.stringify({ action, revision: snapshot.delivery.revision, briefRevision, candidate: snapshot.delivery.state.candidate, ...fields }) });
      const result = await response.json();
      // A brief that fails its check is saved as a draft with the findings, so
      // reload the fields from it: the revision moved, and the boxes already
      // hold exactly what was saved.
      if (!response.ok) { if (result.lint) { if (result.saved) initialized = false; else editLint = result.lint; } throw new Error(result.error ?? 'Operation failed'); }
      if (action === 'brief') editLint = null;
      if (action === 'inspect_preview' || action === 'preview') selectTab('Preview');
      if (action === 'start' || action === 'resume' || result.next === 'building') selectTab('Build');
      if (result.next === 'accepted') selectTab('Delivery');
      if (action === 'brief' || action === 'groom') initialized = false;
      await refresh();
      if (action === 'brief') selectTab('Build');
      return true;
    } catch (e) { error = e instanceof Error ? e.message : 'Operation failed'; await refresh(); return false; }
    finally { if (previewAction) previewPending = false; else busy = false; }
  }
  async function continueAutomatically() {
    if (!snapshot) return;
    // Save any observations typed into this page before delegating the rest.
    for (const criterion of snapshot.delivery.state.criteria) {
      const verdict = verdicts[criterion.id] ?? 'unverified';
      const observation = evidence[criterion.id] ?? '';
      if (verdict !== criterion.verdict || observation !== criterion.evidence) {
        if (!await act('criterion', { criterionId: criterion.id, verdict, evidence: observation, judgedRevision })) return;
      }
    }
    await act('continue');
  }
  async function refine() {
    grooming = true;
    try { if (await act('groom', { ...briefFields(), message: feedback })) feedback = ''; }
    finally { grooming = false; }
  }

  // ── the chrome's copy ───────────────────────────────────────────────────
  const place = $derived(deliveryState && snapshot ? developStep({ state: deliveryState, status: snapshot.build.status, outcome: snapshot.build.outcome ?? null }, now) : null);
  const undecided = $derived(deliveryState?.decisions.filter((d) => !d.answer) ?? []);
  const openDecisions = $derived(undecided.length);
  const tabs = $derived<ShellTab[]>([
    { id: 'Brief', label: 'Brief', tone: 'quiet' },
    { id: 'Build', label: 'Build' },
    { id: 'Preview', label: 'Preview', tone: 'quiet' },
    { id: 'Delivery', label: 'Delivery', tone: 'quiet' },
  ]);
  /** The one line under the title: what to do now, or what is happening. */
  const nextStep = $derived.by(() => {
    if (!snapshot || !deliveryState) return connection === 'Loading' ? 'Loading the saved work.' : connection;
    if (openDecisions) return openDecisions === 1 ? 'It has a question for you before it can go on.' : `It has ${openDecisions} questions for you before it can go on.`;
    if (deliveryState.stage === 'deployed') return 'It is live on the site.';
    if (!deliveryState.brief.acceptedAt) return deliveryState.grooming ? 'Read the brief below. Accept it when it is right, then start the build.' : 'Write the brief below, or let jkai propose one. Nothing is built until you accept it.';
    if (preparing) return 'Your preview is being prepared. It will open here.';
    if (deliveryState.acceptedAt) return 'You accepted this. Releasing it is a separate step, under Delivery.';
    if (expiredPreview) return 'The preview link has run out. Refresh it to go on testing.';
    if (deliveryState.preview.url) return 'Try the preview, then say what should change.';
    if (running) return 'It is building. The first preview opens here when its checks pass.';
    if (deliveryState.candidate || canInspect) return 'There is a saved version. Prepare a preview and try it.';
    return 'The brief is accepted. Build the first working page.';
  });
  const canPrepare = $derived(tab !== 'Preview' && !!deliveryState?.brief.acceptedAt && !running && !preparing && (!!deliveryState?.candidate || canInspect) && (!deliveryState?.preview.url || expiredPreview || !!deliveryState?.preview.lastError));
  const canTry = $derived(tab !== 'Preview' && !!deliveryState?.preview.url && !expiredPreview);
  const shownLint = $derived(deliveryState && !deliveryState.brief.acceptedAt ? deliveryState.brief.lint ?? null : editLint);
  // Commissioned in another lane: an armed run here would otherwise wake up
  // later and push "needs you" about work that has already gone elsewhere.
  function disarmAfterCommission(label: string, href: string) {
    if (flying) void act('autopilot', { enabled: false, reason: `Commissioned as a ${label} instead: ${href}. The unattended run on this feature is off.` });
  }
  /**
   * The screen has one filled button: the next step. The masthead holds it
   * when there is a preview to prepare or try; a question outranks that; and
   * under Preview and Delivery the page's own button is the step.
   */
  const mastheadFirst = $derived((canPrepare || canTry) && !openDecisions && tab !== 'Delivery');
  const canContinue = $derived(!busy && !running && !preparing && !!deliveryState?.brief.acceptedAt && !openDecisions);
  const continueFirst = $derived(canContinue && !canPrepare && !canTry && (tab === 'Brief' || tab === 'Build'));
  const canReview = $derived(!busy && !running && !preparing && !expiredPreview && deliveryState?.preview.status === 'ready' && deliveryState.preview.revision === deliveryState.candidate && !deliveryState.acceptedAt);
  function preparePreview() { void act(deliveryState?.candidate ? 'preview' : 'inspect_preview'); }
</script>

{#snippet ask(decision: DeliveryState['decisions'][number])}
  <form class="wk-ask" onsubmit={(e) => { e.preventDefault(); void act('answer', { decisionId: decision.id, answer: answers[decision.id] }); }}>
    <label><span class="wk-q">{decision.question}</span><textarea class="text-input area" required bind:value={answers[decision.id]} rows="2" placeholder="Your answer goes straight to the builder."></textarea></label>
    <button class={decision.id === undecided[0]?.id ? 'cta' : 'btn'} disabled={busy || !answers[decision.id]?.trim()}>Save answer</button>
  </form>
{/snippet}

{#snippet nextButton()}
  <div class="wk-next ink">
    {#if canPrepare}<button class={mastheadFirst ? 'cta' : 'btn'} disabled={busy} onclick={preparePreview}>{expiredPreview ? 'Refresh preview access' : deliveryState?.preview.lastError ? 'Retry preview' : 'Prepare preview'}</button>
    {:else}<button class={mastheadFirst ? 'cta' : 'btn'} onclick={() => selectTab('Preview')}>Test the preview</button>{/if}
  </div>
{/snippet}

<svelte:head><title>{snapshot?.build.title ?? 'Build'} · Develop</title></svelte:head>

<SrScope themed={false} type="workbench">
<DaydreamShell
  path="/jkai/develop"
  kicker={deliveryState ? `Develop · ${deliveryState.area}` : 'Develop'}
  title={[snapshot?.build.title ?? 'Build']}
  compactCover
  standfirst={nextStep}
  readout={place ? [
    { label: 'Now', value: place.step },
    { label: 'Rounds', value: String(snapshot?.build.iterationsCompleted ?? 0) },
    { label: 'Autopilot', value: flying ? `round ${pilot?.rounds ?? 0} of ${pilot?.maxRounds ?? 0}` : pilot?.stopReason ? 'stopped' : 'off' },
  ] : []}
  {tabs}
  active={snapshot ? tab : ''}
  ontab={selectTab}
  masthead={canPrepare || canTry ? nextButton : undefined}
  footer={[
    `strangeramblings.com/jkai/develop/${buildId.slice(0, 8)}`,
    snapshot?.build.modelId ?? 'Loading',
    deliveryState ? RELEASE_POLICY_LABELS[deliveryState.releasePolicy] : 'Preview only',
  ]}
>
  {#snippet actions()}
    <button class="{continueFirst ? 'cta' : 'btn'} sm" disabled={!canContinue} onclick={() => act(deliveryState?.session.id ? 'resume' : 'start')}>{deliveryState?.session.id || deliveryState?.candidate ? 'Continue building' : 'Build first working page'}</button>
    {#if running}<button class="btn sm" disabled={busy} onclick={() => act('pause')}>Pause</button>
    <button class="btn sm danger" disabled={busy} onclick={() => act('stop')}>Stop</button>{/if}
    <button
      class="btn sm"
      disabled={busy || preparing}
      aria-pressed={flying}
      onclick={() => act('autopilot', { enabled: !flying, maxRounds: rounds })}
    >{flying ? 'Stop autopilot' : 'Autopilot'}</button>
  {/snippet}

  <div class="wk">
    {#if error}<p class="wk-alert wk-alert-bad" role="alert">{error}</p>{/if}
    {#if pilot?.stopReason}
      <div class="wk-alert wk-alert-act">
        <div><strong>Autopilot stopped</strong><p class="wk-muted">{pilot.stopReason}</p></div>
        <button class="btn sm" disabled={busy} onclick={() => act('autopilot', { enabled: true, maxRounds: rounds })}>Run again</button>
      </div>
    {/if}
    {#if snapshot && connection !== 'Connected'}<p class="wk-alert wk-alert-act" role="status">{connection}</p>{/if}
    {#if openDecisions}
      <section class="wk-stuck" aria-label="Questions for you">
        {#each undecided as decision (decision.id)}{@render ask(decision)}{/each}
      </section>
    {/if}

    {#if !snapshot}
      <p class="wk-empty">{connection === 'Loading' ? 'Loading saved work…' : connection}</p>
    {:else if deliveryState}
      {#if tab === 'Brief'}
        <h2 class="wk-h2">The brief</h2>
        <p class="wk-muted">What it must do, and how you will know it does. The builder works from this and nothing else.</p>
        {#if !deliveryState.brief.acceptedAt}
          <aside class="wk-groom" aria-busy={grooming}>
            <h3 class="wk-h3">{deliveryState.grooming ? 'What jkai proposes' : 'Let jkai write it'}</h3>
            <p class="wk-lede">{deliveryState.grooming?.summary ?? 'It proposes what to check, what is in and out, and how to test it. Read what it assumed before you accept.'}</p>
            {#if deliveryState.grooming}<p class="wk-stamp">Proposed by {deliveryState.grooming.model} · {new Date(deliveryState.grooming.at).toLocaleString()}</p>{/if}
            {#if questions.trim()}
              <p class="wk-q">Questions to consider</p>
              <ul class="wk-questions">{#each questions.split('\n').filter(Boolean) as pending (pending)}<li>{pending}</li>{/each}</ul>
            {/if}
            <label class="wk-field"><span class="field-label">Answers or changes for the model</span><textarea class="text-input area" bind:value={feedback} rows="3" placeholder={questions.trim() ? 'Answer the questions above, or say what you want changed.' : 'Anything it should know first. You can leave this empty.'} disabled={busy}></textarea></label>
            <button class={outcome.trim() && criteria.trim() ? 'btn' : 'cta'} disabled={busy || running} onclick={() => refine()}>{grooming ? 'Refining your brief…' : deliveryState.grooming ? 'Refine with my answers' : 'Propose a brief'}</button>
            {#if grooming}<p class="wk-stamp" role="status">Drafting criteria and checking the supplied site context. Your original ask is saved.</p>{/if}
          </aside>
        {/if}

        {#if shownLint}
          <DevelopmentBriefCheck lint={shownLint} ask={deliveryState.originalAsk ?? snapshot.build.prompt} title={snapshot.build.title} {busy} revision={deliveryState.brief.acceptedAt ? shownLint.revision : deliveryState.brief.revision} bind:overrideLane bind:overrideLint oncommissioned={disarmAfterCommission} />
        {/if}

        <details class="wk-fold"><summary>Original ask</summary><p class="wk-pre">{deliveryState.originalAsk ?? snapshot.build.prompt}</p></details>

        <form class="wk-form" onsubmit={(e) => { e.preventDefault(); void act('brief', { ...briefFields(), override: { lane: overrideLane, lint: overrideLint, acknowledged: shownLint && (overrideLane || overrideLint) ? acknowledgementKeys(shownLint) : [] } }); }}>
          <fieldset disabled={busy || running}>
            <div class="wk-cols wk-brief-options sr-grid" data-kind="cols"><label class="wk-field"><span class="field-label">Product area</span><select class="text-input" aria-label="Product area" bind:value={area}>{#each PRODUCT_AREAS as value (value)}<option>{value}</option>{/each}</select></label>
            <DevelopmentModelSelect bind:value={modelId} disabled={busy || running} /></div>
            <label class="wk-field"><span class="field-label">Intended outcome</span><textarea class="text-input area" required bind:value={outcome} rows="4"></textarea></label>
            <div class="wk-cols sr-grid" data-kind="cols">
              <label class="wk-field"><span class="field-label">Constraints</span><textarea class="text-input area" bind:value={constraints} rows="4" placeholder="Behaviour, audience, design and data constraints"></textarea></label>
              <label class="wk-field"><span class="field-label">Target routes</span><textarea class="text-input area" bind:value={routes} rows="4" placeholder="Existing site paths this changes, one per line, for example /blog"></textarea></label>
            </div>
            <label class="wk-field"><span class="field-label">New routes</span><textarea class="text-input area" bind:value={newRoutes} rows="2" placeholder="Paths this feature creates, one per line. A target route that does not exist yet belongs here."></textarea></label>
            <label class="wk-field"><span class="field-label">Acceptance criteria</span><textarea class="text-input area" required bind:value={criteria} rows="5" placeholder="One observable outcome per line"></textarea></label>
            <label class="wk-field"><span class="field-label">Scope and exclusions</span><textarea class="text-input area" bind:value={scope} rows="3"></textarea></label>
            <div class="wk-cols sr-grid" data-kind="cols">
              <label class="wk-field"><span class="field-label">Dependencies to verify</span><textarea class="text-input area" bind:value={dependencies} rows="3"></textarea></label>
              <label class="wk-field"><span class="field-label">Assumptions</span><textarea class="text-input area" bind:value={assumptions} rows="3"></textarea></label>
            </div>
            <label class="wk-field"><span class="field-label">Validation plan</span><textarea class="text-input area" bind:value={validation} rows="4"></textarea></label>
            <label class="wk-field"><span class="field-label">Open questions</span><textarea class="text-input area" bind:value={questions} rows="3" placeholder="Answer these with the model, or accept the brief and retain them for the builder."></textarea></label>
            <p class="wk-muted">Accepting checks the brief first: the lane, that each target route exists, and that every criterion can be confirmed in the preview or the diff. Remaining questions travel with it; the builder will ask if a decision blocks implementation.</p>
            <div class="wk-actions">
              <button class={!deliveryState.brief.acceptedAt && outcome.trim() && criteria.trim() ? 'cta' : 'btn'} disabled={busy || running || !outcome.trim() || !criteria.trim()}>{questions.trim() ? 'Accept brief with open questions' : 'Accept brief'}</button>
              <span class="wk-stamp">Revision {deliveryState.brief.revision}{deliveryState.brief.acceptedAt ? (deliveryState.brief.acceptedBy === 'autopilot' ? ' · accepted by autopilot' : ' · accepted') : ' · draft'}{deliveryState.brief.acceptedAt && deliveryState.brief.override ? ` · past ${[deliveryState.brief.override.lane ? 'the lane check' : '', deliveryState.brief.override.lint ? 'the brief check' : ''].filter(Boolean).join(' and ')}` : ''}</span>
            </div>
          </fieldset>
        </form>

        <details class="wk-fold"><summary>What earlier builds learned about this area</summary>{#each snapshot.lessons as item (item.id)}<p class="wk-lesson">{item.lesson}<span class="wk-stamp">{item.evidence} · {item.stale ? 'stale: the files it cites are gone · ' : ''}recheck after {new Date(item.expiresAt).toLocaleDateString()}</span></p>{:else}<p class="wk-muted">No accepted lessons for this product area yet.</p>{/each}</details>

      {:else if tab === 'Build'}
        <h2 class="wk-h2">Guide this build</h2>
        <p class="wk-muted">Say what to do differently. It is saved first, so a restart cannot lose it. {running ? `${snapshot.build.modelId} is building now.` : 'It is not building now, and picks this up when it next does.'}</p>
        {#if deliveryState.session.recovery}<p class="wk-alert wk-alert-act">{deliveryState.session.recovery}</p>{/if}
        <form class="wk-form" onsubmit={async (e) => { e.preventDefault(); if (await act('steer', { content: instruction })) instruction = ''; }}>
          <label class="wk-field"><span class="sr-only">Guide this build</span><textarea class="text-input area" bind:value={instruction} required rows="3" placeholder="For example: keep the date controls visible while scrolling."></textarea></label>
          <button class="btn" disabled={busy}>Send instruction</button>
        </form>
        {#if snapshot.instructions.length}
          <div class="wk-rows">
            {#each [...snapshot.instructions].reverse() as item (item.id)}
              <div class="wk-row">
                <p class="wk-row-mark">{item.cancelledAt ? 'Cancelled' : item.consumedAt ? 'The builder has it' : item.acknowledgedAt ? 'Queued by the builder' : item.dispatchedAt ? 'Sent, waiting for a receipt' : 'Saved, waiting for the builder'}</p>
                <p class="wk-pre">{item.content}</p>
              </div>
            {/each}
          </div>
        {/if}

        {#if deliveryState.decisions.length > openDecisions}
          <h2 class="wk-h2">What you decided</h2>
          <div class="wk-rows">
            {#each deliveryState.decisions.filter((d) => d.answer) as decision (decision.id)}
              <div class="wk-row"><p class="wk-q">{decision.question}</p><p class="wk-answer">{decision.answer}</p>{#if decision.answeredBy === 'autopilot'}<span class="wk-stamp">Answered by autopilot from the accepted brief</span>{/if}</div>
            {/each}
          </div>
        {/if}

        {#if deliveryState.brief.acceptedAt}
          {#if snapshot.progress}<DevelopmentBuildProgress {buildId} {busy} progress={snapshot.progress} build={snapshot.build} delivery={deliveryState} connected={connection === 'Connected'} navigate={selectTab} inspect={() => act('inspect_preview')} prepare={() => act('preview')} />{/if}
          {#key buildId}<DevelopmentBuildActivity {buildId} build={snapshot.build} needsOwner={openDecisions > 0} showOutput={true} />{/key}
        {/if}

        <details class="wk-fold"><summary>Code context for this build</summary><DevelopmentCodeContext {buildId} revision={deliveryState.candidate} /></details>
        <details class="wk-fold"><summary>Record a decision or pin a constraint</summary>
          <form class="wk-form" onsubmit={async (e) => { e.preventDefault(); if (await act('decision', { question })) question = ''; }}><label class="wk-field"><span class="field-label">Decision needed</span><input class="text-input" required bind:value={question} /></label><button class="btn" disabled={busy}>Record decision</button></form>
          <form class="wk-form" onsubmit={async (e) => { e.preventDefault(); if (await act('note', { content: note })) note = ''; }}><label class="wk-field"><span class="field-label">Pinned constraint</span><input class="text-input" required bind:value={note} /></label><button class="btn" disabled={busy}>Pin constraint</button></form>
          {#each snapshot.notes as item (item.id)}<p class="wk-lesson">{item.content} <button class="btn sm" disabled={busy} onclick={() => act('remove_note', { noteId: item.id })}>Remove</button></p>{/each}
        </details>
        <details class="wk-fold"><summary>Advanced build controls and logs</summary><p><a class="wk-link" href={`/jkai/builds/${buildId}`}>Open the build console</a></p></details>

      {:else if tab === 'Preview'}
        <DevelopmentPreview delivery={deliveryState} {busy} pending={previewPending} {running} {canInspect} prepare={preparePreview} close={() => act('close_preview')} />

        <h2 class="wk-h2" id="preview-evidence">Your test results</h2>
        <p class="wk-muted">Try one thing at a time and write down what you saw, or leave it for jkai to check. {judgedRevision ? `What you write is about version ${judgedRevision.slice(0, 12)}.` : 'There is no preview to try yet.'}</p>
        {#if previewIsBehind}
          <p class="wk-stamp">You are judging revision {judgedRevision?.slice(0, 8)}, which is what the preview is serving. The worker has since produced {deliveryState.candidate?.slice(0, 8)}; your verdict is recorded against what you looked at and will be reassessed when that revision gets a preview.</p>
        {/if}
        <div class="wk-rows">
          {#each deliveryState.criteria as criterion (criterion.id)}
            <form class="wk-row wk-criterion" onsubmit={(e) => { e.preventDefault(); void act('criterion', { criterionId: criterion.id, verdict: verdicts[criterion.id] ?? 'unverified', evidence: evidence[criterion.id] ?? '', judgedRevision }); }}>
              <p class="wk-criterion-text">{criterion.text}{#if criterion.addedBy === 'owner'}<span class="wk-added">added by you</span>{/if}</p>
              <!-- What the run thought, kept whether or not it is current and
                   whether or not the owner has overruled it. It used to be
                   hidden the moment the candidate moved on and erased the moment
                   a verdict was saved, which left the owner judging with the
                   reasoning taken away. -->
              {#if criterion.assessment}
                {@const assessment = criterion.assessment}
                {@const stale = assessment.revision !== deliveryState.candidate}
                {@const overruled = criterion.revision === deliveryState.candidate && criterion.verdict !== 'unverified'}
                <div class="wk-assessment" class:stale>
                  <p class="wk-q">What the reviewer thought</p>
                  <p class="wk-verdict tone-{assessment.verdict === 'passed' ? 'good' : assessment.verdict === 'failed' ? 'urgent' : 'watch'}">{assessment.verdict} · {assessment.basis === 'observed' ? 'seen in the browser' : 'read from the diff'}</p>
                  <p>{assessment.evidence}</p>
                  <span class="wk-stamp">{assessment.independent ? 'Independent reviewer' : 'Same model that wrote the change'} · {assessment.model} · {new Date(assessment.at).toLocaleString()} · revision {assessment.revision.slice(0, 8)}{stale ? ' (an earlier revision)' : ''}{overruled ? ' · your verdict takes precedence' : ''}</span>
                  {#if assessment.independent === false}<p class="wk-warn">No separate adversary is pinned, so this is the build marking its own homework. Pin a Development adversary in the model settings.</p>{/if}
                </div>
              {:else}
                <p class="wk-stamp wk-none">Not assessed yet. Record your test result, or use Review and continue below.</p>
              {/if}
              <div class="wk-criterion-controls sr-grid" data-kind="split" data-ratio="rail">
                <label class="wk-field wk-narrow"><span class="field-label">Verdict</span><select class="text-input" aria-label="Verdict for {criterion.text}" bind:value={verdicts[criterion.id]}><option value="unverified">Not tried</option><option value="passed">Passed</option><option value="failed">Failed</option><option value="blocked">Blocked</option></select></label>
                <label class="wk-field"><span class="field-label">Evidence</span><textarea class="text-input area" aria-label="Evidence for {criterion.text}" bind:value={evidence[criterion.id]} rows="2" placeholder="What was tested, observed or blocked"></textarea></label>
              </div>
              <div class="wk-actions">
                <button class="btn" disabled={busy || !judgedRevision}>Save evidence</button>
                <span class="wk-stamp">Recorded: {criterion.verdict}{criterion.revision ? ` on ${criterion.revision.slice(0, 8)}` : ''}</span>
              </div>
            </form>
          {/each}
        </div>

        <h2 class="wk-h2">Anything else you want</h2>
        <p class="wk-muted">Say what this feature should also do. It cannot be accepted until that works too. For something separate, ask for a new build.</p>
        <form class="wk-form" onsubmit={async (e) => { e.preventDefault(); if (await act('request', { request })) request = ''; }}>
          <label class="wk-field"><span class="field-label">Feature request</span><textarea class="text-input area" bind:value={request} required rows="2" placeholder="For example: remember the last comparison I looked at and open on it next time."></textarea></label>
          <button class="btn" disabled={busy || !deliveryState.brief.acceptedAt}>Add to this feature</button>
          {#if !deliveryState.brief.acceptedAt}<span class="wk-stamp">Accept the brief first.</span>{/if}
        </form>

        <div class="wk-review-next">
          <div><h2 class="wk-h2">Ready for another pass?</h2><p class="wk-muted">Save what you saw, then let jkai check the brief and carry on with what is left.</p></div>
          <button class={canReview ? 'cta' : 'btn'} disabled={!canReview} onclick={continueAutomatically}>{busy ? 'Reviewing…' : 'Review and continue'}</button>
        </div>

      {:else}
        <h2 class="wk-h2">Accept it</h2>
        <p class="wk-muted">Accepting puts this version in with the other work you have accepted on this machine. A pull request and a release are separate steps.</p>
        {#if deliveryState.changes}
          <details class="wk-fold"><summary>Review {deliveryState.changes.files.length} changed files</summary>
            <ul class="wk-files">{#each deliveryState.changes.files as file (file)}<li>{file}</li>{/each}</ul>
            <pre class="wk-patch">{deliveryState.changes.patch}</pre>
            <p class="wk-muted">Only the first 20,000 characters are shown. The build console has every file.</p>
          </details>
        {/if}
        <p class="wk-muted">Continue automatically and jkai checks what you have not. Anything missing goes back to the builder. When everything passes, this joins the other work you have accepted.</p>
        <p class="wk-lede">{snapshot.blocker ?? 'Everything asked for has been shown to work.'}</p>
        <div class="wk-actions">
          <button class={canReview ? 'cta' : 'btn'} disabled={busy || running || deliveryState.preview.status !== 'ready' || deliveryState.preview.revision !== deliveryState.candidate || !!deliveryState.acceptedAt} onclick={continueAutomatically}>{busy ? 'Inspecting and continuing…' : deliveryState.acceptedAt ? 'Accepted into batch' : 'Continue automatically'}</button>
          {#if deliveryState.batch}<span class="wk-stamp">Batch revision {deliveryState.batch.slice(0, 12)}</span>{/if}
        </div>

        <h2 class="wk-h2">Release</h2>
        <p class="wk-muted">Releasing sends the change off as a pull request against the current site. The checks decide whether it goes live. A change to sign in, secrets or how the site is deployed always waits for you.</p>
        <div class="wk-actions">
          <label class="wk-field wk-narrow"><span class="field-label">Where it stops</span>
            <select class="text-input" aria-label="Where it stops" bind:value={policyDraft} disabled={busy || running}>
              {#each RELEASE_POLICIES as value (value)}<option {value}>{RELEASE_POLICY_LABELS[value]}</option>{/each}
            </select>
          </label>
          <button class="btn" disabled={busy || running || policyDraft === deliveryState.releasePolicy} onclick={() => act('release_policy', { policy: policyDraft })}>Save</button>
          <button class={!canReview && !blockedFromRelease ? 'cta' : 'btn'} disabled={busy || running || !!blockedFromRelease} onclick={() => act('release')}>Release this version</button>
          {#if release?.prUrl}<button class="btn" disabled={busy} onclick={() => act('release_check')}>Check the release</button>{/if}
        </div>
        {#if blockedFromRelease && !release?.prUrl}<p class="wk-stamp">{blockedFromRelease}</p>{/if}
        {#if pilot?.veto}
          <div class="wk-alert wk-alert-bad">
            <div><strong>The reviewer vetoed this release</strong><p>{pilot.veto.reason}</p><p class="wk-muted">{pilot.veto.evidence}</p><span class="wk-stamp">{pilot.veto.model} · revision {pilot.veto.revision.slice(0, 12)}</span></div>
          </div>
        {/if}
        {#if release}
          <ol class="wk-ladder">
            <li class:done={!!deliveryState.acceptedAt}><span>Accepted into the batch</span><em>{deliveryState.batch ? deliveryState.batch.slice(0, 12) : 'not yet'}</em></li>
            <li class:done={!!release.prUrl}><span>Pull request</span><em>{#if release.prUrl}<a href={release.prUrl} target="_blank" rel="noopener noreferrer">#{release.prNumber} ↗</a>{:else}not opened{/if}</em></li>
            <li class:done={release.ci === 'success'} class:bad={release.ci === 'failure'}><span>Checks and merge</span><em>{release.ci === 'success' ? (release.mergeSha ? `merged ${release.mergeSha.slice(0, 8)}` : 'merged') : release.ci === 'failure' ? 'closed without merging' : 'waiting on CI'}</em></li>
            <li class:done={!!release.deployedAt}><span>Serving in production</span><em>{release.deployedSha ? release.deployedSha.slice(0, 8) : 'not verified'}</em></li>
          </ol>
          {#if release.detail}<p class="wk-stamp">{release.detail}</p>{/if}
          {#if release.blocker}<p class="wk-alert wk-alert-bad" role="alert">{release.blocker}</p>{/if}
        {/if}

        <details class="wk-fold"><summary>The cumulative batch is stuck</summary>
          <p class="wk-muted">The batch is a scratch integration area on the build host, not a record. Once a feature has been released, merged and deployed, the same change reaches the batch from both directions and the merge can conflict. After that, every new candidate fails to prepare. Rebuilding it from the current site is the fix. Anything accepted but not yet released has to be accepted again.</p>
          <button class="btn" disabled={busy || running} onclick={() => act('reset_batch')}>Rebuild the batch from the current site</button>
        </details>

        <details class="wk-fold"><summary>Save a reusable repository lesson</summary>
          <form class="wk-form" onsubmit={(e) => { e.preventDefault(); void act('lesson', { lesson, evidence: lessonEvidence }); }}>
            <label class="wk-field"><span class="field-label">Verified lesson</span><textarea class="text-input area" required bind:value={lesson} rows="3"></textarea></label>
            <label class="wk-field"><span class="field-label">Supporting evidence</span><textarea class="text-input area" required bind:value={lessonEvidence} rows="3"></textarea></label>
            <button class="btn" disabled={busy || !deliveryState.acceptedAt}>Save lesson for 90 days</button>
          </form>
        </details>

        <h2 class="wk-h2">Delivery history</h2>
        <div class="wk-rows">
          {#each snapshot.events as event (event.id)}
            <div class="wk-row wk-event"><span>{event.kind.replaceAll('_', ' ')}</span><time>{new Date(event.createdAt).toLocaleString()}</time></div>
          {:else}<div class="wk-row"><p class="wk-muted">Nothing recorded yet.</p></div>{/each}
        </div>
      {/if}
    {/if}
  </div>
</DaydreamShell>
</SrScope>

<style>
  .wk {
    max-width: 1500px;
    margin: 0 auto;
    padding: 28px clamp(18px, 3vw, 44px) clamp(34px, 4vw, 60px);
    min-width: 0;
  }
  .wk-next {
    display: flex;
  }

  /* ——— type ——— */
  .wk-h2 {
    font-family: var(--font-display);
    font-weight: var(--font-display-weight);
    font-size: var(--fs-display-xs);
    line-height: 1.2;
    letter-spacing: var(--tracking-display);
    margin: 34px 0 6px;
  }
  .wk > .wk-h2:first-child {
    margin-top: 0;
  }
  .wk-h3 {
    font-family: inherit;
    font-size: var(--fs-body);
    font-weight: 600;
    letter-spacing: 0;
    text-transform: none;
    margin: 0 0 6px;
  }
  .wk-lede,
  .wk-muted,
  .wk-empty {
    font-size: var(--fs-body-sm);
    line-height: 1.55;
    color: var(--text-secondary);
    text-wrap: pretty;
    margin: 0 0 14px;
  }
  .wk-lede {
    color: var(--text-primary);
  }
  .wk-stamp {
    display: inline-block;
    font-size: var(--fs-label);
    color: var(--text-muted);
  }
  .wk-q {
    display: block;
    font-size: var(--fs-body);
    font-weight: 600;
    line-height: 1.4;
    margin: 0 0 8px;
    overflow-wrap: anywhere;
  }
  .wk-link {
    color: var(--accent-ink);
    font-size: var(--fs-body-sm);
  }
  .wk-pre {
    white-space: pre-wrap;
    overflow-wrap: anywhere;
    font-size: var(--fs-body-sm);
    line-height: 1.5;
    margin: 0;
  }
  .wk-answer {
    font-size: var(--fs-body-sm);
    color: var(--text-secondary);
    margin: 0 0 4px;
    white-space: pre-wrap;
  }
  .wk-warn {
    color: var(--warn);
  }

  /* ——— notices ——— */
  .wk-alert {
    display: flex;
    align-items: center;
    justify-content: space-between;
    gap: 18px;
    flex-wrap: wrap;
    font-size: var(--fs-body-sm);
    line-height: 1.5;
    border-left: 3px solid var(--accent-ink);
    background: var(--surface-sunken);
    margin: 0 0 16px;
    padding: 13px 16px;
  }
  .wk-alert-act {
    border-left-color: var(--accent);
  }
  .wk-alert-bad {
    border-left-color: var(--error);
    color: var(--error);
  }
  .wk-alert p {
    margin: 5px 0 0;
  }

  /* What the builder is stuck on: first on the page, whichever tab is open. */
  .wk-stuck,
  .wk-groom {
    border-top: 3px solid var(--accent);
    background: var(--surface-card);
    padding: 20px 22px;
    margin: 0 0 26px;
  }
  .wk-ask {
    display: grid;
    gap: 12px;
    justify-items: start;
  }
  .wk-ask label {
    width: 100%;
  }
  .wk-ask + .wk-ask {
    border-top: 1px solid var(--line);
    margin-top: 18px;
    padding-top: 18px;
  }
  .wk-questions {
    font-size: var(--fs-body-sm);
    line-height: 1.55;
    color: var(--text-secondary);
    margin: 0 0 14px;
    padding-left: 20px;
  }

  /* ——— forms ——— */
  .wk-form {
    margin: 0 0 18px;
  }
  fieldset {
    border: 0;
    padding: 0;
    margin: 0;
    min-width: 0;
  }
  .wk-field {
    display: flex;
    flex-direction: column;
    margin-bottom: 16px;
    min-width: 0;
  }
  .field-label {
    margin-bottom: 8px;
  }
  .wk-narrow {
    max-width: 280px;
  }
  .text-input {
    width: 100%;
    box-sizing: border-box;
  }
  select.text-input,
  input.text-input {
    min-height: 44px;
  }
  .wk-cols {
    display: grid;
    --cols: 2;
    gap: 0 22px;
  }
  .wk-brief-options {
    align-items: start;
    margin: 18px 0 16px;
  }
  .wk-brief-options .wk-field {
    margin-bottom: 0;
  }
  .wk-actions {
    display: flex;
    align-items: center;
    gap: 14px;
    flex-wrap: wrap;
    margin: 12px 0;
  }
  .wk-actions .wk-field {
    margin-bottom: 0;
  }
  /* A field in the row has a label above it: line the buttons up with the box. */
  .wk-actions:has(.wk-field) {
    align-items: flex-end;
  }
  .wk-stamp + .wk-fold {
    margin-top: 16px;
  }

  /* ——— lists: hairline rules, as on the build list ——— */
  .wk-rows {
    margin: 10px 0 14px;
    border-top: 1px solid var(--line-strong);
  }
  .wk-row {
    padding: 14px 0;
    border-bottom: 1px solid var(--line);
    min-width: 0;
    overflow-wrap: anywhere;
  }
  .wk-row-mark {
    font-size: var(--fs-label);
    color: var(--text-muted);
    margin: 0 0 4px;
  }
  .wk-event {
    display: flex;
    align-items: baseline;
    justify-content: space-between;
    gap: 16px;
    padding: 10px 0;
    font-size: var(--fs-body-sm);
    color: var(--text-secondary);
  }
  .wk-event span::first-letter {
    text-transform: uppercase;
  }
  .wk-event time {
    font-size: var(--fs-label);
    color: var(--text-muted);
  }
  .wk-criterion-text {
    font-size: var(--fs-body);
    font-weight: 600;
    line-height: 1.35;
    margin: 0 0 12px;
  }
  .wk-criterion-controls {
    display: grid;
    --split-aside: 280px;
    gap: 0 22px;
    align-items: start;
  }
  .wk-criterion .wk-actions {
    margin-bottom: 0;
  }
  .wk-added {
    font-size: var(--fs-label);
    font-weight: 400;
    color: var(--accent-ink);
    margin-left: 10px;
  }
  .wk-none {
    display: block;
    margin: 4px 0 12px;
  }
  .wk-lesson {
    font-size: var(--fs-body-sm);
    line-height: 1.5;
    margin: 0 0 12px;
  }
  .wk-lesson .wk-stamp {
    display: block;
    margin-top: 5px;
  }

  /* The reviewer's words, set apart from the owner's controls: a rule down the
     left says "this is a report", the way the notices do. */
  .wk-assessment {
    margin: 4px 0 14px;
    padding: 11px 14px;
    border-left: 3px solid var(--accent-ink);
    background: var(--surface-sunken);
    font-size: var(--fs-body-sm);
    line-height: 1.5;
  }
  .wk-assessment.stale {
    border-left-color: var(--line-strong);
  }
  .wk-assessment p {
    margin: 6px 0;
  }
  .wk-verdict::first-letter {
    text-transform: uppercase;
  }
  .wk-verdict.tone-good {
    color: var(--good);
  }
  .wk-verdict.tone-urgent {
    color: var(--error);
  }
  .wk-verdict.tone-watch {
    color: var(--warn);
  }
  .wk-review-next {
    border-top: 1px solid var(--line-strong);
    margin-top: 28px;
    padding-top: 20px;
    display: flex;
    align-items: center;
    gap: 20px;
    justify-content: space-between;
  }
  .wk-review-next .wk-h2 {
    margin-top: 0;
  }
  #preview-evidence {
    scroll-margin-top: 90px;
  }

  /* ——— folds ——— */
  .wk-fold {
    border-top: 1px solid var(--line);
    font-size: var(--fs-body-sm);
  }
  .wk-fold + .wk-fold {
    margin-top: 0;
  }
  summary {
    padding: 12px 0;
    font-size: var(--fs-body-sm);
    color: var(--text-secondary);
    cursor: pointer;
  }
  summary:hover {
    color: var(--accent-text);
  }
  .wk-fold > :last-child:not(summary) {
    margin-bottom: 16px;
  }
  .wk-files {
    font-family: var(--font-code);
    font-size: var(--fs-label);
    color: var(--text-secondary);
    padding-left: 20px;
    overflow-wrap: anywhere;
  }
  .wk-patch {
    max-height: 500px;
    overflow: auto;
    white-space: pre;
    font-family: var(--font-code);
    font-size: var(--fs-label);
    padding: 14px;
    background: var(--surface-sunken);
    border: 1px solid var(--line);
  }

  :is(a, .text-input, summary):focus-visible {
    outline: 2px solid var(--accent);
    outline-offset: 2px;
  }

  /* ——— the release ladder ——— */
  .wk-ladder {
    list-style: none;
    margin: 16px 0;
    padding: 0;
    border-top: 1px solid var(--line-strong);
  }
  .wk-ladder li {
    display: flex;
    align-items: baseline;
    justify-content: space-between;
    gap: 16px;
    padding: 12px 0 12px 14px;
    font-size: var(--fs-body-sm);
    color: var(--text-muted);
    border-bottom: 1px solid var(--line);
    border-left: 3px solid transparent;
  }
  .wk-ladder li.done {
    color: var(--text-primary);
    border-left-color: var(--good);
  }
  .wk-ladder li.bad {
    color: var(--error);
    border-left-color: var(--error);
  }
  .wk-ladder em {
    font-style: normal;
    font-size: var(--fs-label);
    color: var(--text-muted);
  }
  .wk-ladder a {
    color: var(--accent-ink);
  }

  .sr-only {
    position: absolute;
    width: 1px;
    height: 1px;
    overflow: hidden;
    clip-path: inset(50%);
  }

  @media (max-width: 760px) {
    .wk-review-next {
      flex-direction: column;
      align-items: stretch;
    }
    .wk-cols,
    .wk-criterion-controls {
      grid-template-columns: 1fr;
      --cols: 1;
      gap: 0;
    }
    .wk-brief-options {
      gap: 16px;
    }
    .wk-narrow {
      max-width: none;
    }
    .wk-event {
      flex-direction: column;
      gap: 4px;
    }
    /* The rail is stuck to the top, so its buttons stay a little shorter. */
    :is(.cta, .btn).sm {
      min-height: 40px;
    }
    /* A thumb's height for every button on the page. */
    :is(.wk, .wk-next) :is(.cta, .btn) {
      min-height: 44px;
      justify-content: center;
    }
    :is(.wk-ask, .wk-next, .wk-form > .cta, .wk-groom > .cta) {
      width: 100%;
    }
    .wk-ask .cta,
    .wk-next .cta {
      width: 100%;
    }
    .wk-stuck,
    .wk-groom {
      padding: 16px;
    }
  }
</style>
