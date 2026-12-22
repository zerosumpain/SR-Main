<script lang="ts">
  // A small labelled slider for the design studio's panels. `value` is null
  // while the setting is inherited (from every page, or the stock design), and
  // the tick on the track marks where that is; "Use the default" goes back to
  // it. Given its setting's id, it also says when nothing on the page in the
  // preview follows it.
  import type { FamilyId } from '$lib/design/score';
  import Follows from './Follows.svelte';
  import OwnNote from './OwnNote.svelte';
  import { useStudio } from './studio.svelte';

  interface Props {
    label: string;
    help?: string;
    value: number | null;
    /** Where the thumb sits, and what it reads, while inherited. */
    fallback: number;
    min: number;
    max: number;
    step?: number;
    format: (v: number) => string;
    /** What clearing it is called. */
    resetLabel?: string;
    onchange: (v: number | null) => void;
    /** Thumb released: one undo step. */
    oncommit: () => void;
    /** The setting it moves ($lib/design/settings). */
    setting?: string;
    /** Drawn beside other rows, as in the inspector: no help, no note. */
    small?: boolean;
    /** The family Check measures it under, to say how much it moves. */
    family?: FamilyId;
  }
  let { label, help, value, fallback, min, max, step = 1, format, resetLabel = 'Use the default', onchange, oncommit, setting, small = false, family }: Props = $props();
  const id = `r-${Math.random().toString(36).slice(2, 8)}`;
  const studio = useStudio();
  const idle = $derived(!small && !!setting && !!studio?.moves && !studio.moves.has(setting));
  const mark = $derived((fallback - min) / (max - min));
</script>

<div class="rg" class:small>
  <div class="hd">
    <label for={id}>{label}</label>
    <output for={id} class:set={value !== null}>{format(value ?? fallback)}</output>
  </div>
  {#if help && !small}<p class="help">{help}</p>{/if}
  {#if family}<Follows {family} />{/if}
  <div class="track">
  <span class="mark" style="--at: {mark}" aria-hidden="true"></span>
  <input
    {id}
    type="range"
    {min}
    {max}
    {step}
    value={value ?? fallback}
    oninput={(e) => onchange(Number(e.currentTarget.value))}
    onchange={oncommit}
  />
  </div>
  {#if idle}<p class="idle">Nothing on this page follows it.</p>{/if}
  {#if setting}<OwnNote ids={[setting]} />{/if}
  {#if value !== null}
    <button type="button" class="link" onclick={() => { onchange(null); oncommit(); }}>{resetLabel}</button>
  {/if}
</div>

<style>
  .rg {
    display: grid;
    gap: 6px;
    padding: 12px 0;
  }
  .hd {
    display: flex;
    justify-content: space-between;
    align-items: baseline;
    gap: 10px;
    font-size: var(--fs-label);
    font-weight: 600;
  }
  output {
    font-family: var(--font-mono);
    font-size: var(--fs-label-xs);
    font-weight: 400;
    color: var(--text-muted);
  }
  output.set {
    color: var(--accent-text);
  }
  .help {
    margin: 0;
    font-size: var(--fs-label);
    color: var(--text-muted);
    line-height: 1.45;
  }
  .rg.small {
    padding: 4px 0;
    gap: 2px;
  }
  .idle {
    margin: 0;
    font-size: var(--fs-label);
    font-style: italic;
    color: var(--text-muted);
  }
  .track {
    position: relative;
  }
  /* Where it sits untouched. The thumb is 16px wide, so its centre runs from 8px in. */
  .mark {
    position: absolute;
    left: calc(8px + var(--at) * (100% - 16px) - 1px);
    top: 0;
    width: 2px;
    height: 100%;
    background: var(--text-ghost);
    pointer-events: none;
  }
  input {
    position: relative;
    display: block;
    width: 100%;
    height: 20px;
    margin: 0;
    accent-color: var(--accent);
    cursor: pointer;
  }
  .link {
    justify-self: start;
    font: inherit;
    font-size: var(--fs-label);
    background: none;
    border: 0;
    padding: 0;
    color: var(--accent-text);
    cursor: pointer;
    text-decoration: underline;
    text-underline-offset: 3px;
  }
</style>
