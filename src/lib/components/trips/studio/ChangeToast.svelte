<script lang="ts">
  /** What just changed, where you are, with the way back. The full list is under To decide. */
  import type { ChangeCard } from '$lib/trips/decisions-view';
  import type { DecisionDesk } from '$lib/trips/decisions-desk.svelte';

  let { card, desk, onMore }: { card: ChangeCard; desk: DecisionDesk; onMore: () => void } = $props();
  // It leaves by itself: what changed, and Undo, stay under To decide.
  const STAYS_MS = 20_000;
  let held = $state(false);
  $effect(() => {
    const id = card.id;
    if (held) return;
    const t = setTimeout(() => desk.change?.id === id && desk.dismissChange(), STAYS_MS);
    return () => clearTimeout(t);
  });
  const n = $derived(card.days.reduce((s, d) => s + d.rows.length, 0) || card.lines.length);
</script>

<div class="toast" role="status" onpointerenter={() => (held = true)} onpointerleave={() => (held = false)} onfocusin={() => (held = true)} onfocusout={() => (held = false)}>
  <p><strong>{card.title}</strong>{#if n}{' '}<button class="link" type="button" onclick={onMore}>{n === 1 ? 'One change' : `${n} changes`}</button>{:else}{' '}Nothing else moved.{/if}</p>
  {#if card.undoTo !== null}{@const to = card.undoTo}<button class="btn sm" type="button" disabled={!!desk.busy} onclick={() => desk.undo(to)}>{desk.busy === 'undo' ? 'Undoing…' : 'Undo'}</button>{/if}
  <button class="link" type="button" onclick={() => desk.dismissChange()}>Close</button>
  {#if desk.problem?.where === 'undo'}<p role="alert">{desk.problem.text}</p>{/if}
</div>

<style>
  .toast {
    position: fixed;
    left: 50%;
    transform: translateX(-50%);
    bottom: 20px;
    z-index: 31;
    display: flex;
    flex-wrap: wrap;
    align-items: center;
    gap: 8px 16px;
    box-sizing: border-box;
    max-width: min(560px, calc(100vw - 24px));
    padding: 12px 16px;
    border-radius: var(--radius-card);
    border: 1px solid var(--line-strong);
    background: var(--surface-elevated);
  }
  p {
    margin: 0;
    font-size: var(--fs-body-sm);
    line-height: 1.4;
  }
  .link {
    padding: 0;
    border: 0;
    background: none;
    color: inherit;
    font: inherit;
    font-size: var(--fs-label);
    text-decoration: underline;
    text-underline-offset: 3px;
    cursor: pointer;
  }
  @media (max-width: 1100px) {
    .toast {
      bottom: 76px;
    }
  }
  @media (max-width: 760px) {
    .toast {
      left: 12px;
      right: 12px;
      transform: none;
    }
  }
</style>
