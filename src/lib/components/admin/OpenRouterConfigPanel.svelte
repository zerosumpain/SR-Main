<script lang="ts">
  let { configured, source, modelCount }:
    { configured: boolean; source: string; modelCount: number } = $props();

  let keyInput = $state('');
  let saving = $state(false);
  let errorMsg = $state<string | null>(null);
  let msg = $state<string | null>(null);

  async function saveKey() {
    saving = true; errorMsg = null; msg = null;
    try {
      const res = await fetch('/api/admin/models/settings', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ openrouterApiKey: keyInput }),
      });
      if (!res.ok) throw new Error(await res.text());
      msg = 'Key saved. Reload to see status.';
      keyInput = '';
    } catch (e: any) { errorMsg = e.message; }
    finally { saving = false; }
  }
</script>

<section class="card plain">
  <h2 class="card-kicker">
    OpenRouter API key
  </h2>

  <!-- Status line -->
  <div class="flex flex-wrap items-center gap-x-4 gap-y-1 text-xs mb-4" style="color: var(--text-secondary);">
    <span>
      API key:
      {#if configured}
        <span class="tag t-good">
          configured
        </span>
        <span style="color: var(--text-ghost);">({source})</span>
      {:else}
        <span class="tag t-urgent">
          not configured
        </span>
      {/if}
    </span>
    <span>
      Cache:
      <strong style="color: var(--text-primary);">{modelCount}</strong>
      models
    </span>
  </div>

  <div class="flex flex-col gap-3">
    <label class="flex flex-col gap-1">
      <span class="field-label">Update API key</span>
      <input
        class="text-input"
        type="password"
        bind:value={keyInput}
        placeholder="sk-or-..."
        autocomplete="off"
      />
    </label>

    <div class="flex flex-wrap items-center gap-2">
      <button
        class="cta"
        onclick={saveKey}
        disabled={saving || keyInput.length === 0}
      >
        {saving ? 'Saving…' : 'Save key'}
      </button>
      {#if msg}
        <span class="note good">{msg}</span>
      {/if}
      {#if errorMsg}
        <span class="err">{errorMsg}</span>
      {/if}
    </div>
  </div>
</section>
