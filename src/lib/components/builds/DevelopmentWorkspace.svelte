<script lang="ts">
  import DevelopmentPreview from './DevelopmentPreview.svelte';
  import { previewAccess } from '$lib/builds/preview-access';
  import DevelopmentCodeContext from './DevelopmentCodeContext.svelte';
  import DevelopmentModelSelect from './DevelopmentModelSelect.svelte';
  import DevelopmentBriefCheck from './DevelopmentBriefCheck.svelte';
  import { acknowledgementKeys } from '$lib/jkai/development-brief';
  import type { BriefLint } from '$lib/constants/development';
  let modelId = $state('');
  // The shared ink cover orients the journey; the sticky rail keeps build
  // controls reachable while the paper workspace holds the current task.
  import { onMount } from 'svelte';
  import DevelopmentBuildProgress from './DevelopmentBuildProgress.svelte';
  import DevelopmentBuildActivity from './DevelopmentBuildActivity.svelte';
  import DaydreamShell from '$lib/components/jkai/daydream/hub/DaydreamShell.svelte';
  import SectionHead from '$lib/components/sr/SectionHead.svelte';
  import type { ShellTab } from '$lib/components/jkai/daydream/hub/types';
  import type { DevelopmentProgress } from '$lib/builds/development-progress';
  import { replaceState } from '$app/navigation';
  import { PRODUCT_AREAS, RELEASE_POLICIES, AUTOPILOT_ROUNDS, releaseBlocker, visibleDevelopmentStage, type DeliveryState, type ReleasePolicy } from '$lib/jkai/development';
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
    } catch { connection = 'Disconnected — saved work is retained'; }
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
  const stage = $derived(deliveryState && snapshot ? visibleDevelopmentStage(deliveryState, snapshot.build.status, snapshot.build.outcome) : 'loading');
  const openDecisions = $derived(deliveryState?.decisions.filter((d) => !d.answer).length ?? 0);
  // Two lines at most: the fold is a typographic decision everywhere else in
  // this system, and a build title is arbitrary length, so it is split on
  // whole words near the middle rather than at a fixed character count.
  const titleLines = $derived.by(() => {
    const words = (snapshot?.build.title ?? 'Development workspace').trim().split(/\s+/);
    if (words.length < 4) return [words.join(' ')];
    const half = Math.ceil(words.length / 2);
    return [words.slice(0, half).join(' '), words.slice(half).join(' ')];
  });
  // The API derives the build title FROM the outcome, so the two usually say
  // the same thing. Printing it twice — once at 44px, once as the standfirst —
  // is not a summary, so the standfirst falls back to what the page is for.
  const standfirst = $derived.by(() => {
    const outcome = deliveryState?.brief.outcome?.trim() ?? '';
    const title = (snapshot?.build.title ?? '').trim();
    if (!snapshot) return 'Loading the saved brief, decisions and instructions for this feature.';
    const same = outcome.toLowerCase().replace(/[.\s]+$/, '') === title.toLowerCase().replace(/[.\s]+$/, '');
    if (outcome && !same) return outcome;
    const routes = deliveryState?.brief.routes.filter(Boolean) ?? [];
    return routes.length ? `Try ${routes.join(', ')} and record what works or needs changing.` : 'Your brief, working version and test results stay together here.';
  });
  const tabs = $derived<ShellTab[]>([
    { id: 'Brief', label: 'Brief', tone: 'quiet' },
    { id: 'Build', label: 'Build', count: openDecisions, tone: 'action' },
    { id: 'Preview', label: 'Preview', tone: 'quiet' },
    { id: 'Delivery', label: 'Delivery', tone: 'quiet' },
  ]);
  const nextStep = $derived(!deliveryState?.brief.acceptedAt ? 'Review the brief, then start building.' : preparing ? 'Your preview is being prepared. Saved progress will appear here.' : expiredPreview ? 'Your preview access has expired. Refresh it to test the saved build.' : deliveryState?.preview.url ? 'Try the preview and record what should change.' : running ? 'Follow the first version as it builds. Answer any questions below.' : deliveryState?.candidate || canInspect ? 'Prepare the saved work as a preview and try it.' : 'Your brief is accepted. Build the first working page.');
  const shownLint = $derived(deliveryState && !deliveryState.brief.acceptedAt ? deliveryState.brief.lint ?? null : editLint);
  // Commissioned in another lane: an armed run here would otherwise wake up
  // later and push "needs you" about work that has already gone elsewhere.
  function disarmAfterCommission(label: string, href: string) {
    if (flying) void act('autopilot', { enabled: false, reason: `Commissioned as a ${label} instead: ${href}. The unattended run on this feature is off.` });
  }
  function preparePreview() { void act(deliveryState?.candidate ? 'preview' : 'inspect_preview'); }
</script>

<DaydreamShell
  path="/jkai/develop"
  kicker={deliveryState ? `${deliveryState.area} · Pi site development` : 'Pi site development'}
  title={titleLines}
  compactTitle
  compactCover
  {standfirst}
  readout={[
    { label: 'Stage', value: stage },
    { label: 'Worker', value: connection === 'Connected' ? (snapshot?.build.status ?? '—') : connection },
    { label: 'Iterations', value: String(snapshot?.build.iterationsCompleted ?? 0) },
    { label: 'Autopilot', value: flying ? `round ${pilot?.rounds ?? 0}/${pilot?.maxRounds ?? 0}` : pilot?.stopReason ? 'stopped' : 'off' },
  ]}
  {tabs}
  active={tab}
  ontab={selectTab}
  footer={[
    `strangeramblings.com/jkai/develop/${buildId.slice(0, 8)}`,
    snapshot ? `${snapshot.build.modelId} · ${snapshot.build.iterationsCompleted} iterations` : 'loading',
    deliveryState ? RELEASE_POLICY_LABELS[deliveryState.releasePolicy].toLowerCase() + ' · merging is CI\u2019s decision' : 'preview only',
  ]}
>
  {#snippet masthead()}
    <div class="wk-journey sr-grid" data-kind="cols" aria-label="Build journey">
      {#each ['Brief', 'Build', 'Preview', 'Delivery'] as step, index}
        <button aria-current={tab === step ? 'step' : undefined} onclick={() => selectTab(step)}><span>0{index + 1}</span><strong>{step === 'Preview' ? 'Try & refine' : step === 'Delivery' ? 'Accept' : step}</strong></button>
      {/each}
    </div>
    <div class="wk-next"><p>{nextStep}</p>
      {#if tab !== 'Preview' && deliveryState?.brief.acceptedAt && !running && !preparing && (deliveryState?.candidate || canInspect) && (!deliveryState.preview.url || expiredPreview || deliveryState.preview.lastError)}
        <button class="wk-run" disabled={busy} onclick={preparePreview}>{expiredPreview ? 'Refresh preview access' : deliveryState.preview.lastError ? 'Retry preview' : 'Prepare preview'}</button>
      {:else if tab !== 'Preview' && deliveryState?.preview.url && !expiredPreview}<button class="wk-run" onclick={() => selectTab('Preview')}>Test the preview →</button>{/if}
    </div>
  {/snippet}

  {#snippet actions()}
    <a class="wk-back" href="/jkai/develop">← Portfolio</a>
    <button class="wk-run" disabled={busy || running || preparing || !deliveryState?.brief.acceptedAt || openDecisions > 0} onclick={() => act(deliveryState?.session.id ? 'resume' : 'start')}>{deliveryState?.session.id || deliveryState?.candidate ? 'Continue building' : 'Build first working page'}</button>
    {#if running}<button class="wk-ghost" disabled={busy} onclick={() => act('pause')}>Pause</button>
    <button class="wk-ghost" disabled={busy} onclick={() => act('stop')}>Stop</button>{/if}
    <button
      class="wk-ghost"
      class:on={flying}
      disabled={busy || preparing}
      aria-pressed={flying}
      onclick={() => act('autopilot', { enabled: !flying, maxRounds: rounds })}
    >{flying ? 'Stop autopilot' : 'Autopilot'}</button>
  {/snippet}

  <div class="wk">
    {#if deliveryState && !deliveryState.brief.acceptedAt}
      <p class="wk-note">Accept the brief below to build the first working page. Remaining questions do not prevent acceptance.</p>
    {/if}
    {#if error}<p class="wk-alert wk-alert-bad" role="alert">{error}</p>{/if}
    {#if pilot?.stopReason}
      <div class="wk-alert wk-alert-act">
        <div><strong>Autopilot stopped</strong><p class="wk-muted">{pilot.stopReason}</p></div>
        <button class="wk-inline" disabled={busy} onclick={() => act('autopilot', { enabled: true, maxRounds: rounds })}>Run again →</button>
      </div>
    {/if}
    {#if openDecisions}
      <div class="wk-alert wk-alert-act">
        <strong>A decision is waiting</strong>
        <button class="wk-inline" onclick={() => selectTab('Build')}>Open decisions →</button>
      </div>
    {/if}

    {#if snapshot && deliveryState?.brief.acceptedAt}
      {#if snapshot.progress && tab === 'Build'}<DevelopmentBuildProgress {buildId} {busy} progress={snapshot.progress} build={snapshot.build} delivery={deliveryState} connected={connection === 'Connected'} navigate={selectTab} inspect={() => act('inspect_preview')} prepare={() => act('preview')} />{/if}
      {#if tab === 'Build'}{#key buildId}<DevelopmentBuildActivity {buildId} build={snapshot.build} needsOwner={openDecisions > 0} showOutput={true} />{/key}{/if}
    {/if}

    {#if !snapshot}
      <p class="wk-empty">{connection === 'Loading' ? 'Loading saved work…' : connection}</p>
    {:else if deliveryState}
      {#if tab === 'Build'}<details class="wk-fold"><summary>Code context for this build</summary><DevelopmentCodeContext {buildId} revision={deliveryState.candidate} /></details>{/if}
      {#if tab === 'Brief'}
        <SectionHead
          strapCh={44}
          kicker="01 / The brief"
          title={['What this', 'feature must do']}
          strap="The accepted brief records what the feature must achieve. Implementation, preview and release are three separate decisions."
        />
        {#if !deliveryState.brief.acceptedAt}
          <aside class="wk-groom" aria-busy={grooming}>
            <h2 class="wk-eyebrow">{deliveryState.grooming ? 'Proposed brief' : 'Let’s shape your ask'}</h2>
            <p class="wk-lede">{deliveryState.grooming?.summary ?? 'The model will propose acceptance criteria, scope, dependencies and a validation plan. Review its assumptions before accepting.'}</p>
            {#if deliveryState.grooming}<p class="wk-stamp">Proposed by {deliveryState.grooming.model} · {new Date(deliveryState.grooming.at).toLocaleString()}</p>{/if}
            {#if questions.trim()}
              <p class="wk-eyebrow">Questions to consider</p>
              <ul class="wk-questions">{#each questions.split('\n').filter(Boolean) as pending (pending)}<li>{pending}</li>{/each}</ul>
            {/if}
            <label class="wk-field"><span class="wk-label">Answers or changes for the model</span><textarea bind:value={feedback} rows="3" placeholder="Answer the questions below, or explain what you want changed." disabled={busy}></textarea></label>
            <button class="wk-run" disabled={busy || running} onclick={() => refine()}>{grooming ? 'Refining your brief…' : deliveryState.grooming ? 'Refine with my answers' : 'Propose a brief'}</button>
            {#if grooming}<p class="wk-stamp" role="status">Drafting criteria and checking the supplied site context. Your original ask is saved.</p>{/if}
          </aside>
        {/if}

        {#if shownLint}
          <DevelopmentBriefCheck lint={shownLint} ask={deliveryState.originalAsk ?? snapshot.build.prompt} title={snapshot.build.title} {busy} revision={deliveryState.brief.acceptedAt ? shownLint.revision : deliveryState.brief.revision} bind:overrideLane bind:overrideLint oncommissioned={disarmAfterCommission} />
        {/if}

        <details class="wk-fold"><summary>Original ask</summary><p class="wk-pre">{deliveryState.originalAsk ?? snapshot.build.prompt}</p></details>

        <form class="wk-form" onsubmit={(e) => { e.preventDefault(); void act('brief', { ...briefFields(), override: { lane: overrideLane, lint: overrideLint, acknowledged: shownLint && (overrideLane || overrideLint) ? acknowledgementKeys(shownLint) : [] } }); }}>
          <fieldset disabled={busy || running}>
            <div class="wk-cols wk-brief-options sr-grid" data-kind="cols"><label class="wk-field"><span class="wk-label">Product area</span><select aria-label="Product area" bind:value={area}>{#each PRODUCT_AREAS as value (value)}<option>{value}</option>{/each}</select></label>
            <DevelopmentModelSelect bind:value={modelId} disabled={busy || running} /></div>
            <label class="wk-field"><span class="wk-label">Intended outcome</span><textarea required bind:value={outcome} rows="4"></textarea></label>
            <div class="wk-cols sr-grid" data-kind="cols">
              <label class="wk-field"><span class="wk-label">Constraints</span><textarea bind:value={constraints} rows="4" placeholder="Behaviour, audience, design and data constraints"></textarea></label>
              <label class="wk-field"><span class="wk-label">Target routes</span><textarea bind:value={routes} rows="4" placeholder="Existing site paths this changes, one per line, for example /blog"></textarea></label>
            </div>
            <label class="wk-field"><span class="wk-label">New routes</span><textarea bind:value={newRoutes} rows="2" placeholder="Paths this feature creates, one per line. A target route that does not exist yet belongs here."></textarea></label>
            <label class="wk-field"><span class="wk-label">Acceptance criteria</span><textarea required bind:value={criteria} rows="5" placeholder="One observable outcome per line"></textarea></label>
            <label class="wk-field"><span class="wk-label">Scope and exclusions</span><textarea bind:value={scope} rows="3"></textarea></label>
            <div class="wk-cols sr-grid" data-kind="cols">
              <label class="wk-field"><span class="wk-label">Dependencies to verify</span><textarea bind:value={dependencies} rows="3"></textarea></label>
              <label class="wk-field"><span class="wk-label">Assumptions</span><textarea bind:value={assumptions} rows="3"></textarea></label>
            </div>
            <label class="wk-field"><span class="wk-label">Validation plan</span><textarea bind:value={validation} rows="4"></textarea></label>
            <label class="wk-field"><span class="wk-label">Open questions</span><textarea bind:value={questions} rows="3" placeholder="Answer these with the model, or accept the brief and retain them for the builder."></textarea></label>
            <p class="wk-muted">Accepting checks the brief first: the lane, that each target route exists, and that every criterion can be confirmed in the preview or the diff. Remaining questions travel with it; the builder will ask if a decision blocks implementation.</p>
            <div class="wk-actions">
              <button class="wk-run" disabled={busy || running || !outcome.trim() || !criteria.trim()}>{questions.trim() ? 'Accept brief with open questions' : 'Accept brief'}</button>
              <span class="wk-stamp">Revision {deliveryState.brief.revision}{deliveryState.brief.acceptedAt ? (deliveryState.brief.acceptedBy === 'autopilot' ? ' · accepted by autopilot' : ' · accepted') : ' · draft'}{deliveryState.brief.acceptedAt && deliveryState.brief.override ? ` · past ${[deliveryState.brief.override.lane ? 'the lane check' : '', deliveryState.brief.override.lint ? 'the brief check' : ''].filter(Boolean).join(' and ')}` : ''}</span>
            </div>
          </fieldset>
        </form>

        <details class="wk-fold"><summary>Verified repository knowledge</summary>{#each snapshot.lessons as item (item.id)}<p class="wk-lesson">{item.lesson}<span class="wk-stamp">{item.evidence} · {item.stale ? 'stale: the files it cites are gone · ' : ''}recheck after {new Date(item.expiresAt).toLocaleDateString()}</span></p>{:else}<p class="wk-muted">No accepted lessons for this product area yet.</p>{/each}</details>

      {:else if tab === 'Build'}
        <SectionHead
          strapCh={44}
          kicker="02 / Steering"
          title={['Guide the', 'worker mid-run']}
          strap="Instructions are saved before dispatch and survive a restart. {snapshot.build.modelId} is answering."
        />
        {#if deliveryState.session.recovery}<p class="wk-alert wk-alert-act">{deliveryState.session.recovery}</p>{/if}
        <form class="wk-form" onsubmit={async (e) => { e.preventDefault(); if (await act('steer', { content: instruction })) instruction = ''; }}>
          <label class="wk-field"><span class="wk-label">Guide this build</span><textarea bind:value={instruction} required rows="3" placeholder="For example: keep the date controls visible while scrolling."></textarea></label>
          <button class="wk-run" disabled={busy}>Send instruction</button>
        </form>
        <p class="wk-muted">Acknowledged means Pi queued the message; included means it reached the session. Acceptance checks prove the resulting behaviour.</p>
        {#if snapshot.instructions.length}
          <div class="wk-rows">
            {#each [...snapshot.instructions].reverse() as item (item.id)}
              <div class="wk-row">
                <p class="wk-row-mark">{item.cancelledAt ? 'Cancelled' : item.consumedAt ? 'Included in session' : item.acknowledgedAt ? 'Acknowledged by Pi' : item.dispatchedAt ? 'Dispatched · awaiting receipt' : 'Saved · waiting for Pi'}</p>
                <p class="wk-pre">{item.content}</p>
              </div>
            {/each}
          </div>
        {/if}

        <h2 class="wk-h2">Decisions</h2>
        {#each deliveryState.decisions as decision (decision.id)}
          <form class="wk-form" onsubmit={(e) => { e.preventDefault(); void act('answer', { decisionId: decision.id, answer: answers[decision.id] }); }}>
            <label class="wk-field"><span class="wk-label">{decision.question}</span>{#if decision.answer}<p class="wk-answer">{decision.answer}</p><span class="wk-stamp">{decision.answeredBy === 'autopilot' ? 'Answered by autopilot from the accepted brief' : 'Answered by you'}</span>{:else}<textarea required bind:value={answers[decision.id]} rows="2"></textarea>{/if}</label>
            {#if !decision.answer}<button class="wk-ghost" disabled={busy}>Save answer</button>{/if}
          </form>
        {:else}<p class="wk-muted">No pending decisions.</p>{/each}

        <details class="wk-fold"><summary>Record a decision or pin a constraint</summary>
          <form class="wk-form" onsubmit={async (e) => { e.preventDefault(); if (await act('decision', { question })) question = ''; }}><label class="wk-field"><span class="wk-label">Decision needed</span><input required bind:value={question} /></label><button class="wk-ghost" disabled={busy}>Record decision</button></form>
          <form class="wk-form" onsubmit={async (e) => { e.preventDefault(); if (await act('note', { content: note })) note = ''; }}><label class="wk-field"><span class="wk-label">Pinned constraint</span><input required bind:value={note} /></label><button class="wk-ghost" disabled={busy}>Pin constraint</button></form>
          {#each snapshot.notes as item (item.id)}<p class="wk-lesson">{item.content} <button class="wk-inline" disabled={busy} onclick={() => act('remove_note', { noteId: item.id })}>Remove</button></p>{/each}
        </details>
        <details class="wk-fold"><summary>Advanced build controls and logs</summary><p><a class="wk-link" href={`/jkai/builds/${buildId}`}>Open the existing build console →</a></p></details>

      {:else if tab === 'Preview'}
        <DevelopmentPreview delivery={deliveryState} {busy} pending={previewPending} {running} {canInspect} prepare={preparePreview} close={() => act('close_preview')} />

        <h2 class="wk-h2" id="preview-evidence">Your test results</h2>
        <p class="wk-muted">Test one criterion at a time. Record what you saw, or leave it untested for the automated reviewer. Your results refer to preview {judgedRevision?.slice(0, 12) ?? 'not prepared'}.</p>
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
                  <p class="wk-eyebrow">What the reviewer thought</p>
                  <p class="wk-verdict tone-{assessment.verdict === 'passed' ? 'good' : assessment.verdict === 'failed' ? 'urgent' : 'watch'}">{assessment.verdict} · {assessment.basis === 'observed' ? 'seen in the browser' : 'read from the diff'}</p>
                  <p>{assessment.evidence}</p>
                  <span class="wk-stamp">{assessment.independent ? 'Independent reviewer' : 'Same model that wrote the change'} · {assessment.model} · {new Date(assessment.at).toLocaleString()} · revision {assessment.revision.slice(0, 8)}{stale ? ' (an earlier revision)' : ''}{overruled ? ' · your verdict takes precedence' : ''}</span>
                  {#if assessment.independent === false}<p class="wk-warn">No separate adversary is pinned, so this is the build marking its own homework. Pin a Development adversary in the model settings.</p>{/if}
                </div>
              {:else}
                <p class="wk-stamp wk-none">Not assessed yet. Record your test result, or use Review and continue below.</p>
              {/if}
              <div class="wk-criterion-controls sr-grid" data-kind="split" data-ratio="rail">
                <label class="wk-field wk-narrow"><span class="wk-label">Verdict</span><select aria-label="Verdict for {criterion.text}" bind:value={verdicts[criterion.id]}><option value="unverified">Not exercised</option><option value="passed">Passed</option><option value="failed">Failed</option><option value="blocked">Blocked</option></select></label>
                <label class="wk-field"><span class="wk-label">Evidence</span><textarea aria-label="Evidence for {criterion.text}" bind:value={evidence[criterion.id]} rows="2" placeholder="What was tested, observed or blocked"></textarea></label>
              </div>
              <div class="wk-actions">
                <button class="wk-ghost" disabled={busy || !judgedRevision}>Save evidence</button>
                <span class="wk-stamp">Recorded: {criterion.verdict}{criterion.revision ? ` on ${criterion.revision.slice(0, 8)}` : ''}</span>
              </div>
            </form>
          {/each}
        </div>

        <h2 class="wk-h2">Anything else you want</h2>
        <p class="wk-muted">Add a follow-up here and it becomes an acceptance criterion on this feature: the build cannot be accepted until it is met, and the next instruction to the worker is built from it. Use it for what this feature should also do — a separate piece of work is a new commission.</p>
        <form class="wk-form" onsubmit={async (e) => { e.preventDefault(); if (await act('request', { request })) request = ''; }}>
          <label class="wk-field"><span class="wk-label">Feature request</span><textarea bind:value={request} required rows="2" placeholder="For example: remember the last comparison I looked at and open on it next time."></textarea></label>
          <button class="wk-run" disabled={busy || !deliveryState.brief.acceptedAt}>Add to this feature</button>
          {#if !deliveryState.brief.acceptedAt}<span class="wk-stamp">Accept the brief first.</span>{/if}
        </form>

        <div class="wk-review-next">
          <div><h2 class="wk-h2">Ready for another pass?</h2><p class="wk-muted">Save your observations, then let the reviewer check the brief and continue the build where work remains.</p></div>
          <button class="wk-run" disabled={busy || running || preparing || expiredPreview || deliveryState.preview.status !== 'ready' || deliveryState.preview.revision !== deliveryState.candidate || !!deliveryState.acceptedAt} onclick={continueAutomatically}>{busy ? 'Reviewing…' : 'Review and continue'}</button>
        </div>

      {:else}
        <SectionHead
          strapCh={44}
          kicker="04 / Delivery"
          title={['Into the', 'cumulative batch']}
          strap="The candidate joins previously accepted local work after integration checks. A pull request and a production release remain separate actions."
        />
        {#if deliveryState.changes}
          <details class="wk-fold"><summary>Review {deliveryState.changes.files.length} changed files</summary>
            <ul class="wk-files">{#each deliveryState.changes.files as file (file)}<li>{file}</li>{/each}</ul>
            <pre class="wk-patch">{deliveryState.changes.patch}</pre>
            <p class="wk-muted">Diff excerpt limited to 20,000 characters. The advanced build console provides the workspace files.</p>
          </details>
        {/if}
        <p class="wk-muted">Continue automatically to have the model assess unanswered criteria and choose the next step. Missing behaviour returns to the builder; a candidate with passing criteria and repository checks joins the batch.</p>
        <p class="wk-lede">{snapshot.blocker ?? 'The current candidate has the required acceptance evidence.'}</p>
        <div class="wk-actions">
          <button class="wk-run" disabled={busy || running || deliveryState.preview.status !== 'ready' || deliveryState.preview.revision !== deliveryState.candidate || !!deliveryState.acceptedAt} onclick={continueAutomatically}>{busy ? 'Inspecting and continuing…' : deliveryState.acceptedAt ? 'Accepted into batch' : 'Continue automatically'}</button>
          {#if deliveryState.batch}<span class="wk-stamp">Batch revision {deliveryState.batch.slice(0, 12)}</span>{/if}
        </div>

        <h2 class="wk-h2">Release</h2>
        <p class="wk-muted">Accepting joins the cumulative batch on this machine. Releasing replays the candidate's diff onto a fresh clone of master, pushes it as a branch and opens a pull request. Merging is CI's decision: a change touching authentication, secrets or the deploy path is classified high risk and waits for you.</p>
        <div class="wk-actions">
          <label class="wk-field wk-narrow"><span class="wk-label">Where it stops</span>
            <select aria-label="Where it stops" bind:value={policyDraft} disabled={busy || running}>
              {#each RELEASE_POLICIES as value (value)}<option {value}>{RELEASE_POLICY_LABELS[value]}</option>{/each}
            </select>
          </label>
          <button class="wk-ghost" disabled={busy || running || policyDraft === deliveryState.releasePolicy} onclick={() => act('release_policy', { policy: policyDraft })}>Save</button>
          <button class="wk-run" disabled={busy || running || !!blockedFromRelease} onclick={() => act('release')}>Release this candidate</button>
          {#if release?.prUrl}<button class="wk-ghost" disabled={busy} onclick={() => act('release_check')}>Check the release</button>{/if}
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
          <p class="wk-muted">The batch is a scratch integration area on the build host, not a record. Once a feature has been released, merged and deployed, the same change reaches the batch from both directions and the merge can conflict — after which every new candidate fails to prepare. Rebuilding it from the current site is the fix. Anything accepted but not yet released has to be accepted again.</p>
          <button class="wk-ghost" disabled={busy || running} onclick={() => act('reset_batch')}>Rebuild the batch from the current site</button>
        </details>

        <details class="wk-fold"><summary>Save a reusable repository lesson</summary>
          <form class="wk-form" onsubmit={(e) => { e.preventDefault(); void act('lesson', { lesson, evidence: lessonEvidence }); }}>
            <label class="wk-field"><span class="wk-label">Verified lesson</span><textarea required bind:value={lesson} rows="3"></textarea></label>
            <label class="wk-field"><span class="wk-label">Supporting evidence</span><textarea required bind:value={lessonEvidence} rows="3"></textarea></label>
            <button class="wk-ghost" disabled={busy || !deliveryState.acceptedAt}>Save lesson for 90 days</button>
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

<style>
  .wk-journey { display: grid; --cols: 4; --cols-phone: 4; border-top: 1px solid var(--on-ink-16); border-bottom: 1px solid var(--on-ink-16); gap: 0; }
  .wk-journey button { display: flex; gap: 12px; align-items: center; text-align: left; background: none; color: var(--on-ink-70); border: 0; padding: 14px 10px; cursor: pointer; }
  .wk-journey button[aria-current='step'] { color: var(--chrome-ink); background: var(--on-ink-08); }
  .wk-journey span { font: var(--fs-label) var(--font-code); color: var(--accent-on-dark); }
  .wk-journey strong { font-size: var(--fs-nav); font-weight: 600; }
  .wk-next { display: flex; align-items: center; justify-content: space-between; gap: 20px; margin-top: 16px; }
  .wk-next p { color: var(--on-ink-80); font-size: var(--fs-nav); line-height: 1.5; margin: 0; }
  .wk-brief-options { align-items: start; margin-bottom: 14px; }
  .wk-review-next { border-top: 2px solid var(--line-strong); margin-top: 28px; padding-top: 20px; display: flex; align-items: center; gap: 20px; justify-content: space-between; }
  .wk-review-next .wk-h2 { margin-top: 0; }
  #preview-evidence { scroll-margin-top: 90px; }

  /* The reviewer's own column, set apart from the owner's controls: a rule down
     the left says "this is a report", the way the alert bands do. */
  .wk-assessment {
    grid-column: 1 / -1;
    margin: 4px 0 12px;
    padding: 11px 0 11px 14px;
    border-left: 3px solid var(--accent-ink);
    background: var(--surface-sunken);
    font-size: var(--fs-nav);
    line-height: 1.5;
  }
  .wk-assessment.stale { border-left-color: var(--line-strong); opacity: 0.8; }
  .wk-assessment p { margin: 6px 0; }
  .wk-verdict {
    font-family: var(--font-mono);
    font-size: var(--fs-label);
    letter-spacing: 0.08em;
    text-transform: uppercase;
  }
  .wk-verdict.tone-good { color: var(--good); }
  .wk-verdict.tone-urgent { color: var(--error); }
  .wk-verdict.tone-watch { color: var(--warn); }
  .wk-none { display: block; margin: 4px 0 12px; }
  .wk-added {
    font-family: var(--font-mono);
    font-size: var(--fs-label-xs);
    letter-spacing: 0.1em;
    text-transform: uppercase;
    color: var(--accent-ink);
    margin-left: 10px;
  }
  .wk-warn { color: var(--warn); }
  .wk {
    max-width: 1500px;
    margin: 0 auto;
    padding: clamp(28px, 3.4vw, 52px) clamp(18px, 3vw, 44px) clamp(34px, 4vw, 60px);
    min-width: 0;
  }

  /* ——— rail controls ——— */
  .wk-back {
    font-family: var(--font-mono);
    font-size: var(--fs-label-xs);
    letter-spacing: 0.12em;
    text-transform: uppercase;
    color: var(--text-muted);
    text-decoration: none;
    white-space: nowrap;
    margin-right: 6px;
  }
  .wk-back:hover { color: var(--accent); }

  .wk-run,
  .wk-ghost {
    font-family: var(--font-mono);
    font-size: var(--fs-label-xs);
    letter-spacing: 0.12em;
    text-transform: uppercase;
    white-space: nowrap;
    padding: 8px 15px;
    border-radius: 0;
    cursor: pointer;
    transition:
      background-color var(--t-fast) var(--ease-out),
      border-color var(--t-fast) var(--ease-out),
      color var(--t-fast) var(--ease-out);
  }
  /* The committing action is the ink .cta (D5); accent is never a button
     fill. On the ink cover it is the cream fill, as the system's `.ink .cta`. */
  .wk-run {
    color: var(--bg);
    background: var(--text-primary);
    border: 1px solid var(--text-primary);
  }
  .wk-run:hover:not(:disabled) {
    background: var(--text-secondary);
    border-color: var(--text-secondary);
  }
  .wk-next .wk-run {
    color: var(--chrome-bg);
    background: var(--chrome-ink);
    border-color: var(--chrome-ink);
  }
  .wk-next .wk-run:hover:not(:disabled) {
    background: var(--on-ink-80);
    border-color: var(--on-ink-80);
  }
  .wk-ghost {
    color: var(--text-primary);
    background: transparent;
    border: 1px solid var(--line-strong);
  }
  .wk-ghost:hover:not(:disabled) {
    border-color: var(--accent);
    color: var(--accent);
  }
  .wk-run:disabled,
  .wk-ghost:disabled {
    opacity: 0.45;
    cursor: default;
  }

  /* ——— notices ——— */
  .wk-note,
  .wk-alert {
    font-size: var(--fs-nav);
    line-height: 1.5;
    margin: 0 0 16px;
  }
  .wk-note { color: var(--text-secondary); }
  .wk-alert {
    display: flex;
    align-items: center;
    justify-content: space-between;
    gap: 18px;
    flex-wrap: wrap;
    border-left: 3px solid var(--accent-ink);
    background: var(--surface-sunken);
    padding: 13px 16px;
  }
  .wk-alert-act { border-left-color: var(--accent); }
  .wk-alert-bad { border-left-color: var(--error); color: var(--error); }
  .wk-alert p { margin: 5px 0 0; }

  /* ——— type ——— */
  .wk-h2 {
    font-family: var(--font-display);
    font-size: var(--fs-display-xs);
    line-height: 1.05;
    letter-spacing: -0.01em;
    text-transform: uppercase;
    margin: 34px 0 14px;
  }
  .wk-eyebrow {
    font-family: var(--font-mono);
    font-size: var(--fs-label-xs);
    letter-spacing: 0.15em;
    text-transform: uppercase;
    color: var(--text-muted);
    margin: 0 0 9px;
  }
  .wk-lede {
    font-size: var(--fs-body-sm);
    line-height: 1.55;
    color: var(--text-secondary);

    text-wrap: pretty;
    margin: 0 0 12px;
  }
  .wk-muted,
  .wk-empty {
    font-size: var(--fs-nav);
    line-height: 1.5;
    color: var(--text-secondary);

    margin: 10px 0;
  }
  .wk-stamp {
    display: inline-block;
    font-family: var(--font-mono);
    font-size: var(--fs-label-xs);
    letter-spacing: 0.08em;
    color: var(--text-muted);
  }
  .wk-link { color: var(--accent-ink); font-size: var(--fs-nav); }
  .wk-inline {
    font-family: var(--font-mono);
    font-size: var(--fs-label-xs);
    letter-spacing: 0.1em;
    text-transform: uppercase;
    color: var(--accent);
    background: none;
    border: 0;
    padding: 0;
    cursor: pointer;
  }
  .wk-pre { white-space: pre-wrap; overflow-wrap: anywhere; font-size: var(--fs-nav); line-height: 1.5; margin: 0; }
  .wk-answer { font-size: var(--fs-nav); color: var(--text-secondary); margin: 4px 0 0; white-space: pre-wrap; }

  /* ——— grooming ——— */
  .wk-groom {
    border-left: 3px solid var(--accent);
    background: var(--surface-sunken);
    padding: 18px 20px;
    margin: 0 0 22px;
  }
  .wk-questions {
    font-size: var(--fs-nav);
    line-height: 1.55;
    color: var(--text-secondary);
    margin: 0 0 14px;
    padding-left: 20px;
  }

  /* ——— forms ——— */
  .wk-form { margin: 0 0 18px; }
  fieldset { border: 0; padding: 0; margin: 0; min-width: 0; }
  .wk-field {
    display: flex;
    flex-direction: column;
    gap: 8px;
    margin-bottom: 14px;
    min-width: 0;
  }
  .wk-narrow { max-width: 280px; }
  .wk-label {
    font-family: var(--font-mono);
    font-size: var(--fs-label-xs);
    letter-spacing: 0.15em;
    text-transform: uppercase;
    color: var(--text-muted);
  }
  input,
  textarea,
  select {
    font: inherit;
    font-size: var(--fs-body);
    color: var(--text-primary);
    background: var(--surface-elevated);
    border: 1px solid var(--line-strong);
    border-radius: 0;
    padding: 10px 12px;
    width: 100%;
    box-sizing: border-box;
    line-height: 1.5;
  }
  textarea { resize: vertical; }
  select { min-height: 48px; }
  .wk-cols { display: grid; --cols: 2; gap: 0 22px; }
  .wk-actions {
    display: flex;
    align-items: center;
    gap: 14px;
    flex-wrap: wrap;
    margin: 12px 0;
  }

  /* ——— ledgers: one hairline between rows, drawn as the container's ground ——— */
  .wk-rows {
    display: flex;
    flex-direction: column;
    gap: 1px;
    background: var(--card-border);
    border: 1px solid var(--card-border);
    margin: 14px 0;
  }
  .wk-row {
    background: var(--bg);
    padding: 16px 18px;
    min-width: 0;
    overflow-wrap: anywhere;
  }
  .wk-row-mark {
    font-family: var(--font-mono);
    font-size: var(--fs-label-xs);
    letter-spacing: 0.12em;
    text-transform: uppercase;
    color: var(--text-muted);
    margin: 0 0 8px;
  }
  .wk-event {
    display: flex;
    align-items: baseline;
    justify-content: space-between;
    gap: 16px;
    font-size: var(--fs-nav);
    color: var(--text-secondary);
  }
  .wk-event time { font-family: var(--font-mono); font-size: var(--fs-label-xs); color: var(--text-muted); }
  .wk-criterion-text {
    font-family: var(--font-display);
    font-size: var(--fs-body-sm);
    line-height: 1.25;
    text-transform: uppercase;
    margin: 0 0 12px;
  }
  .wk-criterion-controls { display: grid; --split-aside: 280px; gap: 0 22px; align-items: start; }
  .wk-criterion .wk-actions { margin-bottom: 0; }
  .wk-lesson { font-size: var(--fs-nav); line-height: 1.5; margin: 0 0 12px; }
  .wk-lesson .wk-stamp { display: block; margin-top: 5px; }

  /* ——— folds ——— */
  .wk-fold {
    border-top: 1px solid var(--line);
    padding: 12px 0;
    margin: 14px 0;
    font-size: var(--fs-nav);
  }
  summary {
    font-family: var(--font-mono);
    font-size: var(--fs-label-xs);
    letter-spacing: 0.12em;
    text-transform: uppercase;
    color: var(--text-muted);
    cursor: pointer;
  }
  summary:hover { color: var(--accent); }
  .wk-fold > :not(summary) { margin-top: 12px; }
  .wk-files { font-family: var(--font-code); font-size: var(--fs-label); color: var(--text-secondary); padding-left: 20px; }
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

  a:focus-visible,
  button:focus-visible,
  input:focus-visible,
  select:focus-visible,
  textarea:focus-visible,
  summary:focus-visible {
    outline: 2px solid var(--accent);
    outline-offset: 3px;
  }

  /* ——— the release ladder ——— */
  .wk-ladder {
    list-style: none;
    margin: 16px 0;
    padding: 0;
    display: flex;
    flex-direction: column;
    gap: 1px;
    background: var(--card-border);
    border: 1px solid var(--card-border);
  }
  .wk-ladder li {
    background: var(--bg);
    display: flex;
    align-items: baseline;
    justify-content: space-between;
    gap: 16px;
    padding: 13px 18px;
    font-size: var(--fs-nav);
    color: var(--text-ghost);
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
    font-family: var(--font-mono);
    font-size: var(--fs-label-xs);
    letter-spacing: 0.06em;
    font-style: normal;
    color: var(--text-muted);
  }
  .wk-ladder a {
    color: var(--accent-ink);
  }
  .wk-ghost.on {
    border-color: var(--accent);
    color: var(--accent);
  }

  @media (max-width: 760px) {
    .wk-journey button { flex-direction: column; align-items: start; gap: 6px; }
    .wk-next, .wk-review-next { flex-direction: column; align-items: stretch; }

    /* The rail's controls take one row on a phone and the four of them are
       430px wide against a 390px screen. The way back is the first thing to
       go: jkai's own header already carries `← Develop` two rows above this. */
    .wk-back { display: none; }
    .wk-cols,
    .wk-criterion-controls { grid-template-columns: 1fr; --cols: 1; gap: 0; }
    .wk-narrow { max-width: none; }
    .wk-event { flex-direction: column; gap: 4px; }
  }
</style>
