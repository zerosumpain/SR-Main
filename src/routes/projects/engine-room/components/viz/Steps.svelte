<script lang="ts">
  // Steps — a run of stages you can select. A row of slabs, as many across as fit; the ones
  // already passed carry the mark's colour along their top. Selection is a callback prop.
  export type StepState = 'idle' | 'running' | 'done' | 'failed' | 'skipped';
  interface Item { id: string; label: string; sub?: string; state?: StepState }
  interface Props {
    items: Item[];
    selected?: string | null;
    onselect?: (id: string) => void;
    /** Whether the order means anything. Off for an unordered set. */
    railed?: boolean;
  }
  let { items, selected = null, onselect, railed = true }: Props = $props();
  const at = $derived(items.findIndex((i) => i.id === selected));
</script>

<ol class="steps">
  {#each items as it, i (it.id)}
    <li class:past={railed && at >= 0 && i <= at} data-state={it.state ?? 'idle'}>
      <button disabled={!onselect} onclick={() => onselect?.(it.id)} aria-pressed={onselect ? selected === it.id : undefined}>
        <span class="s-no" aria-hidden="true">{it.state === 'done' ? '✓' : it.state === 'failed' ? '✕' : it.state === 'skipped' ? '–' : i + 1}</span>
        <b>{it.label}</b>
        {#if it.sub}<span class="s-sub">{it.sub}</span>{/if}
      </button>
    </li>
  {/each}
</ol>

<style>
  .steps { list-style: none; margin: 0; padding: 0; display: flex; flex-wrap: wrap; gap: 14px 8px; }
  li { flex: 1 1 130px; min-width: 0; border-top: 12px solid var(--p-line); transition: border-color 0.3s; }
  .past { border-color: var(--p-mark); }
  button { width: 100%; height: 100%; box-sizing: border-box; display: grid; align-content: start; gap: 8px; padding: 14px 12px 18px; border: 0; background: none; color: inherit; font: inherit; text-align: left; cursor: pointer; }
  button:disabled { cursor: default; }
  button:not(:disabled):hover { background: var(--wash); }
  button[aria-pressed='true'] { background: var(--p-text); color: var(--p-ground); }
  .s-no { font-family: var(--font-display); font-weight: var(--font-display-weight); font-size: clamp(2.5rem, 4.4cqi, 4.25rem); line-height: 0.86; letter-spacing: var(--tracking-title); }
  b { font-weight: 700; font-size: var(--fs-body); line-height: 1.25; }
  .s-sub { font-size: var(--fs-body-sm); line-height: 1.35; }
  [data-state='skipped'] b { text-decoration: line-through; }
</style>
