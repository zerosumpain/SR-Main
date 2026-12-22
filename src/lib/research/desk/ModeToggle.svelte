<!-- src/lib/research/desk/ModeToggle.svelte -->
<script lang="ts">
  let {
    mode,
    synthesising = false,
    disabled = false,
    dark = false,
    onmode,
  }: {
    mode: 'gather' | 'synthesize';
    synthesising?: boolean;
    disabled?: boolean;
    dark?: boolean;
    onmode: (next: 'gather' | 'synthesize') => void;
  } = $props();

  function pick(next: 'gather' | 'synthesize') {
    if (disabled) return;
    if (next === mode) return;
    onmode(next);
  }
</script>

<div class="mode-toggle" role="radiogroup" aria-label="Desk mode" class:disabled class:dark>
  <button
    type="button"
    role="radio"
    aria-checked={mode === 'gather'}
    class="mt-seg"
    class:active={mode === 'gather'}
    onclick={() => pick('gather')}
    {disabled}
  >
    <span class="dot gather" class:pulse={mode === 'gather' && !synthesising}></span>
    GATHER
  </button>
  <button
    type="button"
    role="radio"
    aria-checked={mode === 'synthesize'}
    class="mt-seg"
    class:active={mode === 'synthesize'}
    class:busy={synthesising}
    onclick={() => pick('synthesize')}
    {disabled}
  >
    <span class="dot synth" class:pulse={synthesising}></span>
    {synthesising ? 'SYNTHESISING…' : 'SYNTHESIZE'}
  </button>
</div>

<style>
  .mode-toggle {
    display: inline-flex;
    align-items: stretch;
    gap: 0;
    border: 1px solid var(--card-border);
    border-radius: var(--radius-pill);
    background: var(--surface-elevated);
    padding: 3px;
  }
  .mode-toggle.disabled { opacity: 0.55; }
  .mode-toggle.dark { padding: 0; border-color: var(--on-ink-16); border-radius: 0; background: var(--on-ink-05); }
  .mt-seg {
    display: inline-flex;
    align-items: center;
    gap: 7px;
    font-family: var(--font-mono);
    font-size: var(--fs-label);
    font-weight: 600;
    letter-spacing: 0.06em;
    text-transform: uppercase;
    color: var(--text-muted);
    background: transparent;
    border: 0;
    border-radius: var(--radius-pill);
    padding: 8px 16px;
    cursor: pointer;
    transition: background 160ms ease, color 160ms ease;
    white-space: nowrap;
  }
  .mt-seg:hover:not(:disabled) { color: var(--text-primary); }
  .dark .mt-seg { padding: 6px 10px; border-radius: 0; color: var(--on-ink-55); }
  .dark .mt-seg:hover:not(:disabled) { color: var(--chrome-ink); }
  .mt-seg:disabled { cursor: default; }
  .mt-seg.active {
    color: var(--text-primary);
    background: var(--surface-elevated);
    outline: 1px solid var(--card-border);
    outline-offset: -1px;
  }
  .dark .mt-seg.active { color: var(--chrome-bg); background: var(--chrome-ink); outline-color: var(--chrome-ink); }
  .mt-seg.busy { color: var(--accent-text); }
  .dark .mt-seg.busy { color: var(--accent-on-dark); }
  .dot {
    width: 8px;
    height: 8px;
    border-radius: 50%;
    flex: 0 0 auto;
    background: var(--text-ghost);
  }
  .dot.gather { background: var(--success); }
  .dot.synth { background: var(--accent); }
  .dark .dot.gather { background: var(--good-on-dark); }
  .dark .dot.synth { background: var(--accent-on-dark); }
  .mt-seg:not(.active) .dot { opacity: 0.45; }
  .pulse { animation: pulse 1.4s ease-in-out infinite; }
  @keyframes pulse {
    0%, 100% { transform: scale(1); opacity: 1; }
    50% { transform: scale(1.5); opacity: 0.5; }
  }
  @media (prefers-reduced-motion: reduce) {
    .pulse { animation: none; }
  }
</style>
