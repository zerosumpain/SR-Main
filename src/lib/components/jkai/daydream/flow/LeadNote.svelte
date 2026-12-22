<script lang="ts">
  // The one note at the top of the page: full width, whole, in the words the
  // note was written in, with the answers right under it. Everything else the
  // full card holds (sources, sign-off, drafts) is one press away.
  import AreaGlyph from './AreaGlyph.svelte';
  import NoteAnswer from './NoteAnswer.svelte';
  import { invalidateAll } from '$app/navigation';
  import { pressSolution } from '$lib/daydream/feed-client';
  import { ago, stamp } from '$lib/daydream/format';
  import { feedWaiting } from '$lib/daydream/think/lead';
  import type { WaitingReason } from '$lib/daydream/think/relevance';
  import type { FeedNote } from '$lib/daydream/think/notes';
  import type { Reason } from '$lib/daydream/reasons';

  interface Props {
    n: FeedNote;
    /** Why it leads, or null. */
    reason: string | null;
    checksOn: boolean;
    busy?: string | null;
    onrate: (v: 'useful' | 'not_useful') => void;
    onreason: (r: Reason) => void;
    onprepare: () => void;
    /** Swap this for the full card. */
    onopen: () => void;
  }
  let { n, reason, checksOn, busy = null, onrate, onreason, onprepare, onopen }: Props = $props();

  // A note that waits for more than a yes or no is decided on the full card.
  const OPEN: Record<WaitingReason, string> = {
    commission_needs_ok: 'See what it would check',
    report_back: 'Read the report',
    draft_waiting: 'See the follow-up',
  };
  const waits = $derived(feedWaiting(n));
  const paras = $derived(n.summary.split(/\n{2,}/).map((p) => p.trim()).filter(Boolean));
  const sol = $derived(n.solution && n.solution.state === 'ready' ? n.solution : null);
  const canCheck = $derived(checksOn && n.checkable && !n.commission);

  let pressing = $state(false);
  let went = $state<string | null>(null);
  async function press() {
    pressing = true;
    went = await pressSolution(n, 'solve');
    if (!went) await invalidateAll();
    pressing = false;
  }
</script>

<article class="lead" id="note-{n.id}" aria-labelledby="lead-{n.id}">
  <p class="top">
    <span class="area"><AreaGlyph area={n.channel} size={17} />{n.channelLabel}</span>
    <span title={stamp(n.createdAt)}>{ago(n.createdAt)}</span>
    {#if reason}<span class="why">{reason}</span>{/if}
  </p>
  <h2 id="lead-{n.id}">{n.title}</h2>
  {#each paras as p, i (i)}<p class="body">{p}</p>{/each}
  {#if n.next}<p class="next"><strong>It suggests</strong> {n.next}</p>{/if}

  <div class="row">
    {#if waits}<button type="button" class="cta" onclick={onopen}>{OPEN[waits]}</button>{/if}
    {#if sol}<button type="button" class={waits ? 'btn' : 'cta'} disabled={pressing || !!busy} onclick={press}>{pressing ? 'Working…' : sol.label}</button>{/if}
    <NoteAnswer {n} {busy} {onrate} {onreason} />
    <span class="gap"></span>
    {#if canCheck}<button type="button" class="quiet" disabled={!!busy} onclick={onprepare}>{busy === `${n.id}:prepare` ? 'Preparing…' : 'Double-check it first'}</button>{/if}
    <button type="button" class="quiet" onclick={onopen}>How it knows, and more</button>
  </div>
  {#if sol}<p class="explain">{sol.label}: {sol.explain}</p>{/if}
  {#if went}<p class="went" role="alert">{went}</p>{/if}
</article>

<style>
  .lead {
    padding: clamp(18px, 2vw, 28px) clamp(16px, 2.2vw, 32px);
    background: var(--card-fill, var(--surface-card));
    border: var(--border-w) solid var(--card-line, var(--line-strong));
    border-top: var(--card-edge) solid var(--accent);
    border-radius: var(--radius-card);
    box-shadow: var(--card-shadow, none);
    scroll-margin-top: 90px;
  }
  .top {
    display: flex;
    flex-wrap: wrap;
    align-items: center;
    gap: 4px 16px;
    margin: 0;
    font-size: var(--fs-body-sm);
    color: var(--text-secondary);
  }
  .area {
    display: inline-flex;
    align-items: center;
    gap: 7px;
    font-weight: 600;
    color: var(--text-primary);
  }
  .why {
    color: var(--accent-text);
  }
  h2 {
    margin: 10px 0 10px;
    font-family: var(--font-display);
    font-weight: var(--font-display-weight);
    font-size: clamp(1.5rem, 2.4vw, 2.125rem);
    line-height: 1.12;
    letter-spacing: var(--tracking-display);
    overflow-wrap: anywhere;
    text-wrap: pretty;
  }
  .body,
  .next {
    margin: 0 0 10px;
    font-size: var(--fs-body);
    line-height: 1.6;
    overflow-wrap: anywhere;
  }
  .next strong {
    margin-right: 4px;
  }
  .row {
    display: flex;
    flex-wrap: wrap;
    align-items: center;
    gap: 10px 12px;
    margin-top: 16px;
  }
  .gap {
    flex: 1 1 auto;
  }
  .quiet {
    padding: 6px 0;
    margin-left: 8px;
    border: 0;
    background: none;
    font: inherit;
    font-size: var(--fs-body-sm);
    color: var(--text-secondary);
    text-decoration: underline;
    text-decoration-color: var(--line-strong);
    text-underline-offset: 4px;
    cursor: pointer;
  }
  .quiet:hover:not(:disabled) {
    color: var(--accent-text);
  }
  .quiet:focus-visible {
    outline: 2px solid var(--accent);
    outline-offset: 2px;
  }
  .explain {
    margin: 12px 0 0;
    font-size: var(--fs-body-sm);
    color: var(--text-secondary);
  }
  .went {
    margin: 10px 0 0;
    color: var(--error);
  }
  @media (max-width: 760px) {
    .row {
      align-items: stretch;
    }
    .row :is(.cta, .btn) {
      flex: 1 1 100%;
      justify-content: center;
      min-height: 44px;
    }
    .gap {
      display: none;
    }
    .quiet {
      min-height: 44px;
      margin: 0 12px 0 0;
    }
  }
</style>
