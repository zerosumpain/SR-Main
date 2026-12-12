<script lang="ts" module>
  /**
   * The definition stage's scope controls, as raw text fields.
   *
   * Kept as strings rather than arrays because these are textareas: splitting
   * on every keystroke fights the user mid-typing (a trailing comma becomes an
   * empty entry, backspacing across a newline drops a whole domain). The caller
   * splits once, on submit, and the server normalises properly in `coerceScope`.
   */
  export interface ScopeDraft {
    mode: 'open' | 'bounded' | 'exclusive';
    includeDomains: string;
    excludeDomains: string;
    seedUrls: string;
    recencyDays: string;
  }
</script>

<script lang="ts">
  let { scope = $bindable() }: { scope: ScopeDraft } = $props();

  const MODES: { value: ScopeDraft['mode']; label: string; hint: string }[] = [
    { value: 'open', label: 'Open', hint: 'Search anywhere on the web.' },
    {
      value: 'bounded',
      label: 'Prefer',
      hint: 'Rank these domains higher, but still allow others — a thin list cannot starve the run.',
    },
    {
      value: 'exclusive',
      label: 'Only',
      hint: 'Use these domains and nothing else. If nothing matches, the run says so rather than widening.',
    },
  ];

  const needsDomains = $derived(scope.mode !== 'open');
  const activeHint = $derived(MODES.find((m) => m.value === scope.mode)?.hint ?? '');
</script>

<div class="scope">
  <span class="field-label">Where to look</span>
  <div class="seg modes" role="radiogroup" aria-label="Scope mode">
    {#each MODES as m (m.value)}
      <button
        type="button"
        role="radio"
        aria-checked={scope.mode === m.value}
        onclick={() => (scope.mode = m.value)}
      >{m.label}</button>
    {/each}
  </div>
  <p class="hint">{activeHint}</p>

  {#if needsDomains}
    <label class="fld">
      <span class="field-label">Domains — one per line</span>
      <textarea
        bind:value={scope.includeDomains}
        class="text-input area"
        rows="2"
        placeholder="gov.uk&#10;ons.gov.uk"
      ></textarea>
    </label>
  {/if}

  <details class="more">
    <summary>More filters</summary>
    <label class="fld">
      <span class="field-label">Never use these domains</span>
      <textarea class="text-input area" bind:value={scope.excludeDomains} rows="2" placeholder="facebook.com"></textarea>
    </label>
    <label class="fld">
      <span class="field-label">Start from these pages</span>
      <textarea
        class="text-input area"
        bind:value={scope.seedUrls}
        rows="2"
        placeholder="https://example.gov.uk/report"
      ></textarea>
    </label>
    <label class="fld">
      <span class="field-label">Only material from the last N days</span>
      <input class="text-input" type="number" min="1" bind:value={scope.recencyDays} placeholder="e.g. 30" />
    </label>
  </details>
</div>

<style>
  /* Design-system vocabulary (`.seg`, `.text-input`, `.field-label`) from the
     host page's `.sr-page`; only the layout and the radio state are local. */
  .scope { display: grid; gap: 8px; }
  .field-label { margin-bottom: 6px; }
  .modes { width: fit-content; }
  /* `.seg` lights aria-pressed; these are radios, so they say aria-checked. */
  .modes button[aria-checked='true'] { background: var(--text-primary); color: var(--bg); }
  .hint { margin: 0; font-size: var(--fs-label); line-height: 1.4; color: var(--text-secondary); }
  .fld { display: block; }
  .fld .text-input { width: 100%; }
  .more summary { font-family: var(--font-mono); font-size: var(--fs-label-xs); text-transform: uppercase; letter-spacing: var(--tracking-label); color: var(--accent-ink); cursor: pointer; padding: 4px 0; }
  .more > .fld { margin-top: 8px; }
</style>
