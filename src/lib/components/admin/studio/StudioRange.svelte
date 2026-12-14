<script lang="ts">
  // A small labelled slider for the design studio's Theme, Type and Colour
  // tabs. `value` is null while the setting is inherited (from every page, or
  // the stock design); "Use the default" clears it again.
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
    onchange: (v: number | null) => void;
    /** Thumb released: one undo step. */
    oncommit: () => void;
  }
  let { label, help, value, fallback, min, max, step = 1, format, onchange, oncommit }: Props = $props();
  const id = `r-${Math.random().toString(36).slice(2, 8)}`;
</script>

<div class="rg">
  <div class="hd">
    <label for={id}>{label}</label>
    <output for={id} class:set={value !== null}>{format(value ?? fallback)}</output>
  </div>
  {#if help}<p class="help">{help}</p>{/if}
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
  {#if value !== null}
    <button type="button" class="link" onclick={() => { onchange(null); oncommit(); }}>Use the default</button>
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
    color: var(--accent);
  }
  .help {
    margin: 0;
    font-size: var(--fs-label);
    color: var(--text-muted);
    line-height: 1.45;
  }
  input {
    width: 100%;
    accent-color: var(--accent);
  }
  .link {
    justify-self: start;
    font: inherit;
    font-size: var(--fs-label);
    background: none;
    border: 0;
    padding: 0;
    color: var(--accent);
    cursor: pointer;
    text-decoration: underline;
    text-underline-offset: 3px;
  }
</style>
