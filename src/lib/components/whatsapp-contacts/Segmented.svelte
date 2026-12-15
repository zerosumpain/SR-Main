<script lang="ts">
  // A row of choices that submits with its form: real radio inputs drawn as
  // the board's segmented control (QueueBoard's `.seg`), with the chosen
  // option's help line under it so each choice explains itself.
  type Option = { value: string; label: string; help?: string };
  let {
    name,
    label,
    options,
    value = $bindable(),
  }: { name: string; label: string; options: readonly Option[]; value: string } = $props();

  const chosen = $derived(options.find((o) => o.value === value));
</script>

<fieldset class="segf">
  <legend class="sr-label-tight">{label}</legend>
  <div class="seg">
    {#each options as o (o.value)}
      <label class="seg-btn" class:on={value === o.value}>
        <input type="radio" {name} value={o.value} bind:group={value} />
        {o.label}
      </label>
    {/each}
  </div>
  {#if chosen?.help}<p class="seg-help">{chosen.help}</p>{/if}
</fieldset>

<style>
  .segf { border: 0; margin: 0; padding: 0; display: flex; flex-direction: column; gap: 0.35rem; min-width: 0; }
  .segf legend { padding: 0; margin-bottom: 0.35rem; }
  .seg { display: inline-flex; flex-wrap: wrap; border: 1px solid var(--line-strong); align-self: flex-start; max-width: 100%; }
  .seg-btn {
    position: relative;
    padding: 7px 12px;
    font-family: var(--font-mono);
    font-size: var(--fs-label-xs);
    letter-spacing: 0.1em;
    text-transform: uppercase;
    color: var(--text-muted);
    cursor: pointer;
  }
  .seg-btn + .seg-btn { border-left: 1px solid var(--line-strong); }
  .seg-btn:hover { color: var(--text-primary); }
  .seg-btn.on { background: var(--text-primary); color: var(--bg); }
  .seg-btn:has(input:focus-visible) { outline: 2px solid var(--accent); outline-offset: 1px; }
  .seg-btn input { position: absolute; opacity: 0; inset: 0; margin: 0; cursor: pointer; }
  .seg-help { margin: 0; font-size: var(--fs-body-sm); color: var(--text-secondary); }
</style>
