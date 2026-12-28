<script lang="ts">
  // The two quick answers, and what is left of them once pressed: what he
  // said, why in one tap, and the other answer if he pressed the wrong one.
  import { noteState } from '$lib/daydream/think/lead';
  import type { FeedNote } from '$lib/daydream/think/notes';
  import { REASON_LABEL, REASONS_AFTER, type Reason } from '$lib/daydream/reasons';

  interface Props {
    n: FeedNote;
    busy?: string | null;
    /** Answered on this visit: offer the reasons and the way back. */
    fresh?: boolean;
    onrate: (v: 'useful' | 'not_useful') => void;
    onreason: (r: Reason) => void;
  }
  let { n, busy = null, fresh = false, onrate, onreason }: Props = $props();

  const mine = $derived(!!busy && busy.startsWith(n.id));
  const said = $derived(noteState(n));
  const reasons = $derived(fresh && !n.reason && (n.verdict === 'useful' || n.verdict === 'not_useful') ? REASONS_AFTER[n.verdict] : []);
</script>

{#if said}
  <div class="said" role="group" aria-label="Your answer">
    <span class="state" class:good={n.verdict === 'useful'}>{said}{n.reason ? `, ${REASON_LABEL[n.reason].toLowerCase()}` : ''}</span>
    {#each reasons as r (r)}<button type="button" class="chip" disabled={mine} onclick={() => onreason(r)}>{REASON_LABEL[r]}</button>{/each}
    {#if fresh && (n.verdict === 'useful' || n.verdict === 'not_useful')}
      {@const other = n.verdict === 'useful' ? 'not_useful' : 'useful'}
      <button type="button" class="turn" disabled={mine} onclick={() => onrate(other)}>{other === 'useful' ? 'Worth knowing after all' : 'Not this one after all'}</button>
    {/if}
  </div>
{:else}
  <div class="acts" role="group" aria-label="Your answer to: {n.title}">
    <button type="button" class="btn yes" disabled={mine} onclick={() => onrate('useful')}>{busy === `${n.id}:useful` ? 'Saving…' : 'Worth knowing'}</button>
    <button type="button" class="btn" disabled={mine} onclick={() => onrate('not_useful')}>{busy === `${n.id}:not_useful` ? 'Saving…' : 'Not this one'}</button>
  </div>
{/if}

<style>
  .acts,
  .said {
    display: flex;
    flex-wrap: wrap;
    align-items: center;
    gap: 8px;
  }
  button:disabled {
    opacity: 0.55;
    cursor: default;
  }
  /* The keeping answer carries a green edge; the words do the rest. */
  .btn.yes:not(:hover) {
    border-color: var(--good-line);
  }
  .state {
    font-size: var(--fs-body-sm);
    font-weight: 600;
    color: var(--text-secondary);
  }
  .state.good {
    color: var(--good);
  }
  .turn {
    padding: 4px 0;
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
  .turn:hover:not(:disabled) {
    color: var(--accent-text);
  }
  .turn:focus-visible {
    outline: 2px solid var(--accent);
    outline-offset: 2px;
  }
  @media (max-width: 760px) {
    .acts {
      width: 100%;
    }
    .btn {
      flex: 1 1 0;
      justify-content: center;
    }
    .btn,
    .chip,
    .turn {
      min-height: 44px;
    }
  }
</style>
