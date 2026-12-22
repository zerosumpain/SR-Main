<svelte:head><title>Research — jkai</title></svelte:head>
<script lang="ts">
  import { goto } from '$app/navigation';
  import type { PageData } from './$types';
  import PageFrame from '$lib/components/sr/PageFrame.svelte';
  import TitleBand from '$lib/components/sr/TitleBand.svelte';
  import SectionHead from '$lib/components/sr/SectionHead.svelte';
  import ScopeEditor from '$lib/components/research/ScopeEditor.svelte';
  import type { ScopeDraft } from '$lib/components/research/ScopeEditor.svelte';
  import { GROUNDING_OPTIONS, groundingOption, type Grounding } from '$lib/deepdive/grounding';

  let { data }: { data: PageData } = $props();

  type Run = (typeof data.runs)[number];

  let topic = $state('');
  let depth = $state<string>('brief');
  /**
   * Whether an `instant` answer may look things up, and at what price. The
   * default stays 'off' so the cheap tier stays cheap unless asked otherwise —
   * see $lib/deepdive/grounding for the measured trade-off.
   */
  let grounding = $state<Grounding>('off');
  let goals = $state('');
  let showDefinition = $state(false);
  let scope = $state<ScopeDraft>({
    mode: 'open',
    includeDomains: '',
    excludeDomains: '',
    seedUrls: '',
    recencyDays: '',
  });

  let starting = $state(false);
  let error = $state<string | null>(null);
  let runs = $state<Run[]>(data.runs);
  let deleteState = $state<Record<string, 'confirming' | 'deleting'>>({});

  const tier = $derived(data.tiers.find((t) => t.depth === depth) ?? data.tiers[0]);
  const activeRuns = $derived(
    runs.filter((run) => !['complete', 'failed'].includes(run.status)),
  );
  const archivedRuns = $derived(
    runs.filter((run) => ['complete', 'failed'].includes(run.status)),
  );
  const completedRuns = $derived(runs.filter((run) => run.status === 'complete').length);
  const runGroups = $derived([
    {
      key: 'active',
      eyebrow: 'Live work',
      title: 'On the desk',
      note: 'Running, paused and drafted investigations',
      runs: activeRuns,
    },
    {
      key: 'archive',
      eyebrow: 'Archive',
      title: 'Past enquiries',
      note: 'Completed and stopped research',
      runs: archivedRuns,
    },
  ]);
  // The definition stage only earns its space on tiers that actually search.
  const canScope = $derived(!!tier?.searches);

  function splitList(s: string): string[] {
    return s
      .split(/[\n,]/)
      .map((x) => x.trim())
      .filter(Boolean);
  }

  function fmtMs(ms: number | null | undefined): string {
    if (ms == null) return '—';
    const s = Math.round(ms / 1000);
    if (s < 60) return `${s}s`;
    const m = Math.floor(s / 60);
    return s % 60 ? `${m}m ${s % 60}s` : `${m}m`;
  }

  /**
   * What the picker prints under each tier. A measured p50 from this machine's
   * own completed runs beats a number in a blurb — but with no history yet,
   * saying "typically 50s" would be an invention, so an unmeasured tier shows
   * its ceiling instead and says which it is.
   */
  function timingLabel(d: string, budgetMs: number | null): string {
    const t = data.timings[d];
    if (t?.p50Ms != null && t.n > 0) return `~${fmtMs(t.p50Ms)} measured · ${t.n} run${t.n === 1 ? '' : 's'}`;
    if (budgetMs != null) return `under ${fmtMs(budgetMs)}`;
    return 'no fixed limit';
  }

  async function start() {
    const t = topic.trim();
    if (!t) {
      error = 'Enter a topic first.';
      return;
    }
    error = null;
    starting = true;
    try {
      const res = await fetch('/api/research', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          topic: t,
          depth,
          grounding,
          goals: splitList(goals),
          scope: canScope
            ? {
                mode: scope.mode,
                includeDomains: splitList(scope.includeDomains),
                excludeDomains: splitList(scope.excludeDomains),
                seedUrls: splitList(scope.seedUrls),
                recency: scope.recencyDays ? { days: Number(scope.recencyDays) } : null,
              }
            : null,
        }),
      });
      if (!res.ok) {
        const body = await res.json().catch(() => ({}));
        error = body.error ?? `Could not start research (${res.status})`;
        return;
      }
      const session = await res.json();
      await goto(`/research/${session.id}`);
    } catch (e: any) {
      error = e?.message ?? 'Network error';
    } finally {
      starting = false;
    }
  }

  function startConfirm(e: MouseEvent, id: string) {
    e.preventDefault();
    e.stopPropagation();
    deleteState = { ...deleteState, [id]: 'confirming' };
  }
  function cancelConfirm(e: MouseEvent, id: string) {
    e.preventDefault();
    e.stopPropagation();
    const next = { ...deleteState };
    delete next[id];
    deleteState = next;
  }
  async function confirmDelete(e: MouseEvent, id: string) {
    e.preventDefault();
    e.stopPropagation();
    deleteState = { ...deleteState, [id]: 'deleting' };
    const prev = runs;
    runs = runs.filter((r) => r.id !== id);
    try {
      const res = await fetch('/api/research', {
        method: 'DELETE',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ ids: [id] }),
      });
      if (!res.ok) {
        runs = prev;
        error = `Delete failed (${res.status})`;
      }
    } catch (err: any) {
      runs = prev;
      error = err?.message ?? 'Network error during delete';
    } finally {
      const next = { ...deleteState };
      delete next[id];
      deleteState = next;
    }
  }

  function statusColor(status: string): string {
    if (status === 'complete') return 'var(--success)';
    if (status === 'failed') return 'var(--error)';
    if (status === 'draft') return 'var(--text-ghost)';
    // Paused is a state somebody chose, not a problem — the counter-accent
    // separates it from the orange of a run that is genuinely working.
    if (status === 'paused') return 'var(--accent-ink)';
    return 'var(--accent)';
  }
  // The desk's state of play, in the title band's cells.
  const summaryTiles = $derived([
    { label: 'On the desk', value: String(activeRuns.length).padStart(2, '0'), sub: 'Running, paused or drafted', tone: activeRuns.length ? ('lit' as const) : null },
    { label: 'Completed', value: String(completedRuns).padStart(2, '0'), sub: 'Reports ready to reopen' },
    { label: 'Depths', value: String(data.tiers.length).padStart(2, '0'), sub: 'Instant to investigation' },
  ]);

  function formatDate(iso: string): string {
    return new Date(iso).toLocaleDateString('en-GB', {
      day: 'numeric',
      month: 'short',
      year: 'numeric',
    });
  }
</script>

<!-- A WORKBENCH (decision 1): you operate it — commission an enquiry, then
     reopen or remove runs — so it opens under the slim title band, with plain
     kickers on its panels. -->
<PageFrame
  type="workbench"
  path="/research"
  footer={[
    'strangeramblings.com/research · evidence desk',
    `${completedRuns} completed investigations`,
    `${data.tiers.length} research depths`,
  ]}
>
  {#snippet head()}
    <TitleBand
      kicker="jkai · source-aware enquiry"
      title={['Ask wider.', 'Know what holds.']}
      strap="Fast answers through full investigations, with traceable sources, extracted facts and deliberate challenge."
      summary={summaryTiles}
    />
  {/snippet}

  <section class="band commission" aria-labelledby="commission-title">
    <div class="inner">
      <SectionHead
        kicker="Commission"
        title={['Start an enquiry']}
        id="commission-title"
        strap="Ask the question, then choose how hard the desk should work."
      />

      <div class="launch">
        <div class="launch-block question-block sr-grid" data-kind="split" data-ratio="rail">
          <div class="block-label">
            <span class="step-no">01</span>
            <label for="research-topic">The question</label>
          </div>
          <input
            id="research-topic"
            type="text"
            bind:value={topic}
            class="prompt-input"
            placeholder="What do you need to know?"
            onkeydown={(e) => {
              if (e.key === 'Enter' && !e.shiftKey && !starting) {
                e.preventDefault();
                start();
              }
            }}
          />
        </div>

        <div class="launch-block depth-block sr-grid" data-kind="split" data-ratio="rail">
          <div class="block-label">
            <span class="step-no">02</span>
            <span>Depth of enquiry</span>
          </div>
          <div class="tiers sr-grid" data-kind="cols" role="radiogroup" aria-label="Research depth">
            {#each data.tiers as t, i (t.depth)}
              <button
                type="button"
                class="tier"
                class:on={depth === t.depth}
                role="radio"
                aria-checked={depth === t.depth}
                onclick={() => (depth = t.depth)}
              >
                <span class="tier-index">0{i + 1}</span>
                <span class="tier-name">{t.label}</span>
                <span class="tier-time">{timingLabel(t.depth, t.budgetMs)}</span>
                <span class="tier-blurb">{t.blurb}</span>
              </button>
            {/each}
          </div>

          <!-- Only for `instant`. Every other tier searches with Tavily as part of
               what it is; offering a second search here would be an unasked bill on
               top of the one the tier already runs. -->
          {#if depth === 'instant'}
            <div class="grounding sr-grid" data-kind="cols" role="radiogroup" aria-label="Web search">
              <span class="gnd-label">Web search</span>
              {#each GROUNDING_OPTIONS as g (g.mode)}
                <button
                  type="button"
                  class="gnd"
                  class:on={grounding === g.mode}
                  role="radio"
                  aria-checked={grounding === g.mode}
                  onclick={() => (grounding = g.mode)}
                >
                  <span class="gnd-name">{g.label}</span>
                  <span class="gnd-cost">
                    ~{g.seconds}s · {g.costUsd === 0 ? 'no cash cost' : `~$${g.costUsd.toFixed(2)}`}
                  </span>
                </button>
              {/each}
            </div>
            <p class="gnd-why">{groundingOption(grounding).blurb}</p>
          {/if}
        </div>

        <div class="launch-block scope-block sr-grid" data-kind="split" data-ratio="rail">
          <div class="define-row">
            <div class="block-label">
              <span class="step-no">03</span>
              <button
                type="button"
                class="define-toggle"
                aria-expanded={showDefinition}
                onclick={() => (showDefinition = !showDefinition)}
              >
                {showDefinition ? '−' : '+'} Define scope &amp; goals
              </button>
            </div>
            <!-- The view's one committing action (decision 5). -->
            <button type="button" class="cta go-btn" disabled={starting || !topic.trim()} onclick={start}>
              {starting ? 'Starting…' : 'Start research →'}
            </button>
          </div>

          {#if showDefinition}
            <div class="definition">
              <label class="fld">
                <span class="field-label">Goals — one per line</span>
                <textarea class="text-input area" bind:value={goals} rows="3" placeholder="What should this answer?"></textarea>
              </label>

              {#if canScope}
                <ScopeEditor bind:scope />
              {:else}
                <p class="scope-note">
                  <strong>{tier?.label}</strong> doesn't search the web, so source scoping doesn't apply.
                </p>
              {/if}
            </div>
          {/if}
        </div>

        {#if error}<p class="err" role="alert">{error}</p>{/if}
      </div>
    </div>
  </section>

  <section class="band tint recent" aria-labelledby="recent-title">
    <div class="inner">
      <SectionHead
        kicker="Library"
        title={['Research record']}
        id="recent-title"
        strap={`${runs.length} ${runs.length === 1 ? 'run' : 'runs'}, grouped by working state.`}
      />

      {#if runs.length === 0}
        <div class="empty">
          <p class="kicker">Nothing yet</p>
          <p>No research runs yet. Commission the first enquiry above.</p>
        </div>
      {:else}
        <div class="run-groups">
          {#each runGroups as group (group.key)}
            {#if group.runs.length}
              <section class="run-group" aria-labelledby="group-{group.key}">
                <header class="group-head">
                  <div>
                    <p>{group.eyebrow}</p>
                    <h3 id="group-{group.key}">{group.title}</h3>
                  </div>
                  <span>{group.runs.length} · {group.note}</span>
                </header>
                <div class="run-list">
                  {#each group.runs as r, i (r.id)}
                    {@const ds = deleteState[r.id]}
                    <article class="run-row">
                      <a class="run-link" href="/research/{r.id}">
                        <span class="run-index">{String(i + 1).padStart(2, '0')}</span>
                        <span class="run-depth">{r.depth}</span>
                        <span class="run-main">
                          <strong>{r.topic}</strong>
                          <span class="run-meta">
                            <span style:color={statusColor(r.status)}>{r.status}</span>
                            <!-- Named, not colour-coded: a run that says `phase2` while nothing
                                 is working on it looks healthy, and one sat like that for four
                                 months before anybody spotted it. -->
                            {#if r.stalled}<span class="dot">·</span><span class="stalled">stalled — open to resume</span>{/if}
                            {#if r.durationMs}<span class="dot">·</span><span>{fmtMs(r.durationMs)}</span>{/if}
                            <span class="dot">·</span><span>{formatDate(r.createdAt)}</span>
                          </span>
                        </span>
                        <span class="run-arrow" aria-hidden="true">→</span>
                      </a>
                      <div class="run-actions">
                        {#if ds === 'confirming'}
                          <span class="del-confirm-row" role="group" aria-label="Confirm delete">
                            <button type="button" class="del-btn del-confirm" onclick={(e) => confirmDelete(e, r.id)}>Delete</button>
                            <button type="button" class="del-btn del-cancel" onclick={(e) => cancelConfirm(e, r.id)} aria-label="Cancel delete">Cancel</button>
                          </span>
                        {:else if ds === 'deleting'}
                          <span class="del-spinner" aria-label="Deleting…">Deleting…</span>
                        {:else}
                          <button
                            type="button"
                            class="del-btn del-trash"
                            onclick={(e) => startConfirm(e, r.id)}
                            aria-label="Delete this run"
                            title="Delete run"
                          >Remove</button>
                        {/if}
                      </div>
                    </article>
                  {/each}
                </div>
              </section>
            {/if}
          {/each}
        </div>
      {/if}
    </div>
  </section>
</PageFrame>

<style>
  /* Layout and the page's own instruments only; controls, type and bands come
     from the design-system vocabulary under PageFrame's `.sr-page`. */
  .launch { border-top: 1px solid var(--line-strong); border-bottom: 1px solid var(--line-strong); }
  .launch-block { display: grid; --split-aside: 160px; gap: 22px; padding: 18px 0; border-bottom: 1px solid var(--line); }
  .launch-block:last-of-type { border-bottom: 0; }
  .block-label { display: flex; align-items: baseline; gap: 12px; font-family: var(--font-mono); font-size: var(--fs-label-xs); font-weight: 500; letter-spacing: var(--tracking-label); text-transform: uppercase; color: var(--text-muted); }
  .step-no { color: var(--accent-text); font-variant-numeric: tabular-nums; }
  .prompt-input { width: 100%; padding: 0 0 8px; border: 0; border-bottom: 2px solid var(--text-primary); border-radius: 0; outline: 0; background: transparent; color: var(--text-primary); font-family: var(--font-display); font-size: clamp(1.55rem, 2.8vw, 2.65rem); font-weight: var(--font-display-weight); line-height: 1.05; letter-spacing: var(--tracking-display); }
  .prompt-input::placeholder { color: var(--text-ghost); }
  .prompt-input:focus { border-bottom-color: var(--accent); }

  .depth-block { align-items: start; }
  /* Four tiers as one joined grid; the picked one is an ink fill (decision 4). */
  .tiers { display: grid; --cols: 4; --cols-phone: 2; border-top: 1px solid var(--line-strong); border-left: 1px solid var(--line-strong); gap: 0; }
  .tier { position: relative; display: grid; grid-template-rows: auto auto auto 1fr; gap: 5px; min-height: 150px; padding: 14px; border: 0; border-radius: 0; border-right: 1px solid var(--line-strong); border-bottom: 1px solid var(--line-strong); background: transparent; color: var(--text-primary); font-family: var(--font-body); text-align: left; cursor: pointer; transition: background-color var(--t-fast) var(--ease-out), color var(--t-fast) var(--ease-out); }
  .tier:hover { background: var(--surface-sunken); }
  .tier:focus-visible, .gnd:focus-visible, .define-toggle:focus-visible, .run-link:focus-visible, .del-btn:focus-visible { outline: 2px solid var(--accent); outline-offset: -2px; }
  .tier.on { background: var(--text-primary); color: var(--bg); }
  .tier-index { justify-self: end; font-family: var(--font-mono); font-size: var(--fs-label-xs); color: var(--text-ghost); }
  .tier.on .tier-index { color: color-mix(in srgb, var(--bg) 80%, transparent); }
  .tier-name { font-family: var(--font-display); font-weight: var(--font-display-weight); font-size: clamp(1.1rem, 1.7vw, 1.45rem); line-height: 1; text-transform: var(--case-title); }
  .tier-time { font-family: var(--font-mono); font-size: var(--fs-label-xs); line-height: 1.35; color: var(--text-secondary); }
  .tier.on .tier-time { color: color-mix(in srgb, var(--bg) 80%, transparent); }
  .tier-blurb { align-self: end; font-size: var(--fs-label); line-height: 1.45; color: var(--text-muted); }
  .tier.on .tier-blurb { color: color-mix(in srgb, var(--bg) 80%, transparent); }

  .grounding { grid-column: 2; display: flex; flex-wrap: wrap; align-items: stretch; gap: 0; margin-top: 10px; }
  .gnd-label { display: flex; align-items: center; padding: 0 12px; border: 1px solid var(--line-strong); border-right: 0; font-family: var(--font-mono); font-size: var(--fs-label-xs); letter-spacing: var(--tracking-label); text-transform: uppercase; color: var(--text-muted); }
  .gnd { display: grid; gap: 2px; min-width: 142px; padding: 8px 12px; border: 1px solid var(--line-strong); border-right: 0; border-radius: 0; background: transparent; color: var(--text-primary); text-align: left; cursor: pointer; }
  .gnd:last-child { border-right: 1px solid var(--line-strong); }
  .gnd:hover { background: var(--surface-sunken); }
  .gnd.on { background: var(--text-primary); color: var(--bg); }
  .gnd-name { font-family: var(--font-mono); font-size: var(--fs-label); }
  .gnd-cost { font-family: var(--font-mono); font-size: var(--fs-label-xs); color: var(--text-ghost); }
  .gnd.on .gnd-cost { color: color-mix(in srgb, var(--bg) 65%, transparent); }
  .gnd-why { grid-column: 2; margin: 7px 0 0; font-size: var(--fs-label); line-height: 1.45; color: var(--text-muted); }

  .scope-block { display: block; }
  .define-row { display: flex; justify-content: space-between; align-items: center; gap: 24px; }
  .define-toggle { padding: 0; border: 0; background: transparent; color: var(--text-primary); font: inherit; letter-spacing: inherit; text-transform: inherit; cursor: pointer; }
  .define-toggle:hover { color: var(--accent-text); }
  .go-btn { padding: 13px 22px; }
  .definition { display: grid; gap: 16px; margin-top: 18px; padding: 18px; border: var(--border-w) solid var(--card-line, var(--line-strong)); background: var(--card-fill, var(--surface-sunken)); border-radius: var(--radius-card); box-shadow: var(--card-shadow, none); }
  .fld { display: block; }
  .scope-note { margin: 0; font-size: var(--fs-nav); color: var(--text-secondary); }
  .launch .err { margin: 0 0 14px; }

  .run-groups { display: grid; gap: 30px; }
  .group-head { display: flex; align-items: flex-end; justify-content: space-between; gap: 20px; padding-bottom: 9px; border-bottom: 1px solid var(--line-strong); }
  .group-head p { margin: 0 0 5px; font-family: var(--font-mono); font-size: var(--fs-label-xs); letter-spacing: var(--tracking-label); text-transform: uppercase; color: var(--text-secondary); }
  .group-head h3 { margin: 0; font-family: var(--font-display); font-weight: var(--font-display-weight); font-size: var(--fs-display-xs); line-height: 1; text-transform: var(--case-title); }
  .group-head > span { font-family: var(--font-mono); font-size: var(--fs-label-xs); color: var(--text-ghost); text-align: right; }
  .run-list { border-bottom: 1px solid var(--line-strong); }
  .run-row { position: relative; display: grid; grid-template-columns: minmax(0, 1fr) auto; align-items: stretch; border-bottom: 1px solid var(--line-hair); }
  .run-row:last-child { border-bottom: 0; }
  .run-link { display: grid; grid-template-columns: 34px 118px minmax(0, 1fr) 18px; align-items: center; gap: 14px; min-width: 0; padding: 12px 10px 12px 0; color: var(--text-primary); text-decoration: none; transition: padding-left var(--t-base) var(--ease-out), background-color var(--t-base) var(--ease-out); }
  .run-link:hover { padding-left: 12px; background: var(--surface-sunken); }
  .run-index { font-family: var(--font-mono); font-size: var(--fs-label-xs); color: var(--text-ghost); font-variant-numeric: tabular-nums; }
  .run-depth { font-family: var(--font-mono); font-size: var(--fs-label-xs); letter-spacing: var(--tracking-label); text-transform: uppercase; color: var(--accent-ink); }
  .run-main { display: grid; gap: 4px; min-width: 0; }
  .run-main strong { overflow: hidden; font-size: var(--fs-body); font-weight: 600; line-height: 1.25; text-overflow: ellipsis; white-space: nowrap; }
  .run-meta { display: flex; flex-wrap: wrap; align-items: center; gap: 5px; font-family: var(--font-mono); font-size: var(--fs-label-xs); letter-spacing: 0.05em; text-transform: uppercase; color: var(--text-muted); }
  .run-meta .dot { color: var(--text-ghost); }
  .run-meta .stalled { color: var(--warn); }
  .run-arrow { font-family: var(--font-mono); color: var(--text-ghost); transition: color var(--t-fast) var(--ease-out), transform var(--t-fast) var(--ease-out); }
  .run-link:hover .run-arrow { color: var(--accent-text); transform: translateX(3px); }
  .run-actions { display: flex; align-items: center; justify-content: flex-end; min-width: 72px; border-left: 1px solid var(--line-hair); }
  .del-confirm-row { display: flex; align-items: stretch; height: 100%; }
  .del-btn { padding: 0 12px; border: 0; border-radius: 0; background: transparent; font-family: var(--font-mono); font-size: var(--fs-label-xs); letter-spacing: var(--tracking-control); text-transform: uppercase; cursor: pointer; }
  .del-trash { color: var(--text-ghost); opacity: 0; transition: opacity var(--t-fast) var(--ease-out), color var(--t-fast) var(--ease-out); }
  .run-row:hover .del-trash, .del-trash:focus-visible { opacity: 1; }
  .del-trash:hover { color: var(--error); }
  .del-confirm { color: var(--error); }
  .del-confirm:hover { background: var(--error); color: var(--bg); }
  .del-cancel { border-left: 1px solid var(--line-hair); color: var(--text-muted); }
  .del-cancel:hover { background: var(--surface-sunken); color: var(--text-primary); }
  .del-spinner { padding: 0 12px; font-family: var(--font-mono); font-size: var(--fs-label-xs); color: var(--text-ghost); }
  .empty { padding: 32px 20px; border: 1px dashed var(--line-strong); color: var(--text-muted); }
  .empty p:last-child { margin: 0; }

  @media (max-width: 900px) {
    .tiers { --cols: 2; }
    .tier { min-height: 138px; }
  }
  @media (max-width: 720px) {
    .launch-block { grid-template-columns: 1fr; gap: 12px; padding: 16px 0; }
    .grounding, .gnd-why { grid-column: 1; }
    .define-row { align-items: stretch; flex-direction: column; }
    .go-btn { width: 100%; justify-content: center; }
    .group-head { align-items: flex-start; flex-direction: column; gap: 8px; }
    .group-head > span { text-align: left; }
    .run-link { grid-template-columns: 30px minmax(0, 1fr) 18px; gap: 10px; padding: 16px 8px 16px 0; }
    .run-depth { grid-column: 2; grid-row: 1; }
    .run-main { grid-column: 2; grid-row: 2; }
    .run-index { grid-row: 1 / span 2; }
    .run-arrow { grid-column: 3; grid-row: 1 / span 2; }
    .run-main strong { display: -webkit-box; white-space: normal; -webkit-box-orient: vertical; -webkit-line-clamp: 2; }
    .run-actions { min-width: 56px; }
    .del-btn { padding: 0 8px; }
    .del-confirm-row { flex-direction: column; }
    .del-cancel { border-top: 1px solid var(--line-hair); border-left: 0; }
  }
  @media (max-width: 480px) {
    .tier { min-height: 132px; padding: 12px; }
    .grounding { display: grid; --cols: 2; --cols-phone: 2; }
    .gnd-label { grid-column: 1 / -1; padding: 9px 12px; border-right: 1px solid var(--line-strong); border-bottom: 0; }
    .gnd { min-width: 0; border-right: 0; }
    .gnd:nth-child(3) { border-right: 1px solid var(--line-strong); }
    .run-meta .dot, .run-meta .dot + span { display: none; }
    .del-trash { opacity: 1; }
  }
  @media (max-width: 360px) {
    .tiers { grid-template-columns: 1fr; --cols: 1; }
    .tier { min-height: 118px; }
  }
</style>
