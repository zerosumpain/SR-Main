<script lang="ts">
  import { formatGbp } from '$lib/utils/cost-format';
  import type { CodexMeter } from '$lib/llm/usage-meter';
  import { usageWindows, ensureUsageWindows } from '$lib/jkai/usage-windows.svelte';

  let {
    tokensToday,
    spendUsd,
    budgetUsd,
    credit = null,
    codexWindows = [],
    contextTokens = null,
    contextFraction = null,
    liveRuns = 0,
    bpm = null,
    variant = 'desktop',
  }: {
    tokensToday: number;
    spendUsd: number;
    budgetUsd: number;
    /** Live OpenRouter credit position. When present, `budgetUsd` IS
     *  `credit.remainingUsd` and the strip says so; when null the strip has
     *  fallen back to the static app_settings budget. */
    credit?: { remainingUsd: number; totalUsd: number; usedUsd: number } | null;
    /** Every rate-limit window the subscription reports, tightest first — set
     *  only while a `codex/` model is answering. Non-empty REPLACES the spend
     *  chunk: that turn spends subscription quota, not credit, so a pound
     *  figure would be describing money the turn will never touch. Clicking the
     *  chunk walks this list. */
    codexWindows?: CodexMeter[];
    contextTokens?: number | null;
    contextFraction?: number | null;
    liveRuns?: number;
    bpm?: number | null;
    /** `mobile` drops spend (it is promoted to the header pill) and never hides
     *  a chunk — the phone strip scrolls horizontally instead. */
    variant?: 'desktop' | 'mobile';
  } = $props();

  /** Header-local token formatter: `128.4K`, `34.2K`, `1.2M`. Deliberately not
   *  $lib/utils/cost-format's formatTokens — that renders a lowercase
   *  `128k` for the stats tables, and this strip is set in uppercase mono where
   *  the tenth matters (it is the number that moves during a turn). */
  function compactTokens(v: number): string {
    if (v < 1000) return String(Math.round(v));
    if (v < 1_000_000) return `${(v / 1000).toFixed(1)}K`;
    return `${(v / 1_000_000).toFixed(1)}M`;
  }

  const isMobile = $derived(variant === 'mobile');

  // ── Click-to-widen windows ────────────────────────────────────────────────
  // Rolling, not calendar: "today" here has always meant the last 24 hours, and
  // the day figure comes from the layout load rather than from the lazy fetch so
  // that cycling back round to it lands on the number that was already there.
  const WINDOWS = [
    { key: 'day', label: 'today', long: 'the last 24 hours' },
    { key: 'week', label: '7d', long: 'the last 7 days' },
    { key: 'month', label: '30d', long: 'the last 30 days' },
  ] as const;

  let tokIdx = $state(0);
  let spendIdx = $state(0);
  let codexIdx = $state(0);

  const tokWin = $derived(WINDOWS[tokIdx]);
  const spendWin = $derived(WINDOWS[spendIdx]);
  /** Modulo on read, not on write: the window list can shrink under us when the
   *  active model changes mid-session. */
  const codex = $derived(
    codexWindows.length > 0 ? codexWindows[codexIdx % codexWindows.length] : null,
  );

  function cycleTokens() {
    tokIdx = (tokIdx + 1) % WINDOWS.length;
    ensureUsageWindows();
  }
  function cycleSpend() {
    if (codexWindows.length > 0) {
      codexIdx = (codexIdx + 1) % codexWindows.length;
      return;
    }
    spendIdx = (spendIdx + 1) % WINDOWS.length;
    ensureUsageWindows();
  }
  /** Warm the wider windows on hover so the first click is not a spinner. */
  function prefetch() {
    ensureUsageWindows();
  }

  /** null = we don't have this window yet (still loading, or the fetch failed). */
  const tokValue = $derived(
    tokWin.key === 'day' ? tokensToday : usageWindows.loaded ? usageWindows.tokens[tokWin.key] : null,
  );
  const spendValue = $derived(
    spendWin.key === 'day' ? spendUsd : usageWindows.loaded ? usageWindows.spendUsd[spendWin.key] : null,
  );
  /** `…` while a fetch is in flight, `—` when it failed. Never a zero: a zero
   *  is a claim about spend, and we don't have one. */
  const pending = $derived(usageWindows.failed ? '—' : '…');

  const budgetPct = $derived(
    budgetUsd > 0 ? Math.max(0, Math.min(100, (spendUsd / budgetUsd) * 100)) : 0,
  );

  const tokTitle = $derived(
    `Tokens in + out across every LLM call the site made in ${tokWin.long}. Click to switch window (today / 7d / 30d).`,
  );

  /** Hover detail for the spend chunk. With a live balance this is the whole
   *  picture — purchased, used, left — so the one-line strip doesn't have to
   *  carry three numbers. */
  const spendTitle = $derived(
    spendWin.key !== 'day'
      ? `Spent over ${spendWin.long}${
          credit ? ` · OpenRouter credit ${formatGbp(credit.remainingUsd)} left of ${formatGbp(credit.totalUsd)} purchased` : ''
        }. Click to switch window (today / 7d / 30d).`
      : credit
        ? `Spent today ${formatGbp(spendUsd)} · OpenRouter credit ${formatGbp(credit.remainingUsd)} left of ${formatGbp(credit.totalUsd)} purchased (${formatGbp(credit.usedUsd)} used). Click to switch window (today / 7d / 30d).`
        : `Spent today ${formatGbp(spendUsd)} of a ${formatGbp(budgetUsd)} daily budget — OpenRouter balance unavailable. Click to switch window (today / 7d / 30d).`,
  );
  const contextPct = $derived(
    contextFraction === null ? null : Math.max(0, Math.min(100, Math.round(contextFraction * 100))),
  );
  const showContext = $derived(contextTokens !== null && contextPct !== null);
</script>

<!-- The continuous ledger strip. Never wraps: on desktop chunks drop
     right-to-left as the viewport narrows (BPM → CTX → budget bar → RUNS), so
     TOK and spend are the last two standing. Each droppable chunk owns the
     separator that precedes it, so nothing ever leaves a dangling `/`. -->
<div class="strip" class:mobile={isMobile} aria-label="Usage ledger">
  <button
    type="button"
    class="chunk chunk-btn"
    onclick={cycleTokens}
    onpointerenter={prefetch}
    title={tokTitle}
  >
    <b>{tokValue === null ? pending : compactTokens(tokValue)}</b> tok
    <span class="win">{tokWin.label}</span>
  </button>

  {#if !isMobile}
    <span class="unit unit-spend">
      <span class="sep" aria-hidden="true">/</span>
      {#if codex}
        <button type="button" class="chunk chunk-btn spend" onclick={cycleSpend} title={codex.title}>
          <b class="accent" class:warn={codex.limitReached}
            >{Math.round(codex.remainingPercent)}%</b
          ><span class="of">
            {codex.windowLabel.toLowerCase()} left{codex.resetIn
              ? ` · ${codex.resetIn}`
              : ''}</span
          >
        </button>
      {:else}
        <button
          type="button"
          class="chunk chunk-btn spend"
          onclick={cycleSpend}
          onpointerenter={prefetch}
          title={spendTitle}
        >
          <b class="accent">{spendValue === null ? pending : formatGbp(spendValue)}</b>
          {#if spendWin.key === 'day'}
            <span class="of"> of {formatGbp(budgetUsd)}{credit ? ' credit' : ''}</span>
          {:else}
            <span class="of"> spent · {spendWin.label}</span>
          {/if}
        </button>
      {/if}
      <!-- Fill is what has been CONSUMED in both modes: spend against the
           balance, or the selected quota window against its ceiling. Only the
           day window has a ceiling to draw against — a 30-day total measured
           against today's remaining credit would be a made-up fraction. -->
      {#if codex || spendWin.key === 'day'}
        <span class="budget-bar" aria-hidden="true">
          <span
            class="budget-fill"
            class:warn={codex?.limitReached}
            style="width: {codex ? codex.usedPercent : budgetPct}%"
          ></span>
        </span>
      {/if}
    </span>
  {/if}

  {#if showContext}
    <span class="unit unit-ctx">
      <span class="sep" aria-hidden="true">/</span>
      <span class="chunk"><b>{compactTokens(contextTokens ?? 0)}</b> ctx <b>{contextPct}%</b></span>
    </span>
  {/if}

  {#if liveRuns > 0}
    <span class="unit unit-runs">
      <span class="sep" aria-hidden="true">/</span>
      <span class="chunk"
        ><span class="live-dot"></span><b>{liveRuns}</b> {liveRuns === 1 ? 'run' : 'runs'}</span
      >
    </span>
  {/if}

  {#if bpm !== null}
    <span class="unit unit-bpm">
      <span class="sep" aria-hidden="true">/</span>
      <span class="chunk"><b>{bpm}</b> bpm</span>
    </span>
  {/if}
</div>

<style>
  /* The ledger reads on the header's INK ground — the masthead band, not paper.
     Its one consumer is `HubHeader`, so this has a single register rather than
     a `dark` prop (`StatDeck` needs one because it renders in both on a page).
     Every colour here is the cream/lifted-accent partner of the paper token it
     replaced: --text-muted → cream at 62%, --accent → --accent-on-dark. */
  .strip {
    display: flex;
    align-items: center;
    gap: 13px;
    min-width: 0;
    font-family: var(--font-mono);
    font-size: var(--fs-label-xs);
    font-weight: 400;
    text-transform: uppercase;
    letter-spacing: 0.08em;
    color: var(--on-ink-55);
    white-space: nowrap;
  }
  .unit {
    display: inline-flex;
    align-items: center;
    gap: 13px;
  }
  .chunk {
    display: inline-flex;
    align-items: center;
    gap: 0.45ch;
    white-space: nowrap;
  }
  /* The two windowed chunks are controls, not labels. They inherit the strip's
     type entirely — the only affordance is the pointer and the hover lift, so
     the ledger still reads as one line rather than a row of buttons. */
  .chunk-btn {
    background: transparent;
    border: none;
    padding: 0;
    margin: 0;
    font: inherit;
    letter-spacing: inherit;
    text-transform: inherit;
    color: inherit;
    cursor: pointer;
  }
  .chunk-btn:hover {
    color: var(--chrome-ink);
  }
  .chunk-btn:focus-visible {
    outline: 1px solid var(--accent-on-dark);
    outline-offset: 2px;
  }
  /* The window this chunk is currently reporting. Quiet — it is the caption,
     not the figure. */
  .win {
    opacity: 0.6;
  }
  /* Every figure in the ledger ticks in place during a turn — tabular stops the
     strip shivering as digits change width. */
  .chunk b {
    font-weight: 500;
    font-variant-numeric: tabular-nums;
    color: var(--chrome-ink);
  }
  .chunk b.accent {
    color: var(--accent-on-dark);
  }
  /* Quota exhausted — calls are being refused, not merely running low. The
     paper --error sinks into #1a1008, so it lifts the way the accent does. */
  .chunk b.accent.warn {
    color: color-mix(in srgb, var(--error) 55%, var(--chrome-ink));
  }
  .spend .of {
    opacity: 0.75;
  }
  .sep {
    opacity: 0.35;
  }
  .budget-bar {
    display: inline-flex;
    width: 52px;
    height: 5px;
    flex: none;
    background: var(--on-ink-16);
  }
  .budget-fill {
    display: block;
    height: 100%;
    background: var(--accent-on-dark);
  }
  .budget-fill.warn {
    background: color-mix(in srgb, var(--error) 55%, var(--chrome-ink));
  }
  .live-dot {
    width: 6px;
    height: 6px;
    flex: none;
    border-radius: var(--radius-pill);
    background: var(--accent-on-dark);
    animation: hub-pulse 1.5s ease-in-out infinite;
  }
  @keyframes hub-pulse {
    0%,
    100% {
      opacity: 1;
    }
    50% {
      opacity: 0.35;
    }
  }
  @media (prefers-reduced-motion: reduce) {
    .live-dot {
      animation: none;
    }
  }

  .strip.mobile {
    font-size: var(--fs-label-xs);
  }

  /* Drop order as the header tightens — BPM first, spend last. Suspended for
     the phone strip, which scrolls. */
  @media (max-width: 1279px) {
    .strip:not(.mobile) .unit-bpm {
      display: none;
    }
  }
  @media (max-width: 1099px) {
    .strip:not(.mobile) .unit-ctx {
      display: none;
    }
  }
  @media (max-width: 979px) {
    .strip:not(.mobile) .budget-bar {
      display: none;
    }
  }
  @media (max-width: 859px) {
    .strip:not(.mobile) .unit-runs {
      display: none;
    }
  }
</style>
