<script lang="ts">
  /**
   * OpenCode Go: whether it can be used, how much of the plan is left, and the
   * two models as site default. The key itself is on /admin/connections/credentials.
   */
  import { invalidateAll } from '$app/navigation';
  import { saveSiteDefaultModel } from '$lib/models/save-model';
  import type { OpencodeGoStatus } from '$lib/server/models/opencode-go-status';
  import OpencodeGoMeters from './OpencodeGoMeters.svelte';

  let { status, defaultModelId }: { status: OpencodeGoStatus; defaultModelId: string } = $props();

  let saving = $state<string | null>(null);
  let errorMsg = $state<string | null>(null);

  async function makeDefault(id: string) {
    saving = id;
    errorMsg = null;
    try {
      await saveSiteDefaultModel(id);
      await invalidateAll();
    } catch (e) {
      errorMsg = e instanceof Error ? e.message : 'It was not saved.';
    } finally {
      saving = null;
    }
  }

  const when = (iso: string) =>
    new Date(iso).toLocaleString('en-GB', { weekday: 'short', hour: '2-digit', minute: '2-digit', timeZone: 'Europe/London' });
</script>

<section class="card plain" id="opencode-go">
  <h2 class="card-kicker">OpenCode Go subscription</h2>

  <p class="line">
    API key:
    {#if status.configured}
      <span class="tag t-good">configured</span>
    {:else}
      <span class="tag t-urgent">not configured</span>
    {/if}
    <a class="link" href="/admin/connections/credentials#opencode-go">{status.configured ? 'Change or test the key' : 'Add the key'}</a>
  </p>

  {#if status.usage}
    <OpencodeGoMeters usage={status.usage} />
  {/if}
  {#if status.problem}
    <p class="line err">{status.problem}</p>
  {/if}
  {#if status.refusal}
    <p class="line">
      <strong>OpenCode turned a call away on {when(status.refusal.at)}</strong> ({status.refusal.model}):
      {status.refusal.message} OpenRouter was asked instead.
      {#if status.refusal.status === 403 && !status.problem}
        The DeepSeek models need the Global region, which the workspace owner turns on in OpenCode under Settings, Privacy, Regions.
      {/if}
    </p>
  {/if}

  <ul class="models">
    {#each status.rows as row (row.id)}
      <li>
        <div>
          <strong>{row.name}</strong> <code>{row.id}</code>
          <p class="line">{row.description}</p>
        </div>
        {#if row.id === defaultModelId}
          <span class="tag t-good">site default</span>
        {:else}
          <button class="btn" onclick={() => makeDefault(row.id)} disabled={!status.configured || saving !== null}>
            {saving === row.id ? 'Saving…' : 'Use as site default'}
          </button>
        {/if}
      </li>
    {/each}
  </ul>
  {#if errorMsg}<p class="line err">{errorMsg}</p>{/if}

  <p class="line">
    Calls inside the plan have no price, so the Spend page counts them without a cost. When an allowance runs out, or
    OpenCode refuses, the same model on OpenRouter answers and is charged there. Builds and the separate apps (Health,
    Drive, Policy Engine) always use the OpenRouter one.
  </p>
</section>

<style>
  .line { margin: 0 0 0.75rem; font-size: var(--fs-body-sm); color: var(--text-secondary); }
  .line:last-child { margin-bottom: 0; }
  .line.err { color: var(--error); }
  .link { color: var(--accent-text); text-decoration: underline; }
  .models { list-style: none; margin: 1rem 0; padding: 0; }
  .models li { display: flex; flex-wrap: wrap; align-items: center; justify-content: space-between; gap: 0.5rem 1rem; padding: 0.75rem 0; border-top: 1px solid var(--line-hair); }
  .models li > div { min-width: 0; }
  .models .line { margin: 0.2rem 0 0; }
  code { font-family: var(--font-mono); font-size: var(--fs-label); overflow-wrap: anywhere; }
</style>
