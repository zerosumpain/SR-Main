<script lang="ts">
  import { onMount } from 'svelte';
  let { value = $bindable(''), disabled = false }: { value?: string; disabled?: boolean } = $props();
  let models = $state<Array<{ id: string; name: string; provider: string }>>([]);
  let defaultId = $state(''); let error = $state('');
  async function load() {
    error = '';
    try {
      const response = await fetch('/api/jkai/development/models');
      if (!response.ok) throw new Error('The list of models did not load. Your choice is kept.');
      const result = await response.json(); models = result.models; defaultId = result.defaultModel.modelId;
    } catch (e) { error = (e as Error).message; }
  }
  onMount(() => { void load(); });
</script>
<div class="model-choice">
  <label>
    <span class="field-label">Build model</span>
    <select class="text-input" aria-label="Build model" bind:value {disabled}>
      <option value="">Builder default{defaultId ? ` (${defaultId})` : ''}</option>
      {#if value && !models.some(m => m.id === value)}<option value={value}>{value} (saved choice)</option>{/if}
      {#each ['codex', 'openrouter'] as provider}
        <optgroup label={provider === 'codex' ? 'Codex' : 'OpenRouter'}>
          {#each models.filter(m => m.provider === provider) as model}<option value={model.id}>{model.name}</option>{/each}
        </optgroup>
      {/each}
    </select>
  </label>
  {#if error}<p role="status">{error} <button type="button" class="btn sm" onclick={load} {disabled}>Try again</button></p>{/if}
</div>
<style>
  /* Wears the design system's field: it renders inside an `.sr-page`. */
  .model-choice { min-width: 0; max-width: 100%; }
  .field-label { margin-bottom: 8px; }
  select { width: 100%; min-width: 0; min-height: 44px; box-sizing: border-box; text-overflow: ellipsis; }
  .text-input:focus-visible { outline: 2px solid var(--accent); outline-offset: 2px; }
  p { font-size: var(--fs-body-sm); line-height: 1.5; margin: 8px 0 0; color: var(--text-secondary); }
</style>
