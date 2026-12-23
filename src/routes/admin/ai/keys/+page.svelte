<svelte:head><title>Provider keys — Admin</title></svelte:head>
<script lang="ts">

  import type { PageData } from './$types';
  import PageWrap from '$lib/components/admin/PageWrap.svelte';
  import PageHeader from '$lib/components/admin/PageHeader.svelte';
  import SecretsNote from '$lib/components/admin/SecretsNote.svelte';

  let { data }: { data: PageData } = $props();

  let tavilyApiKey = $state('');
  let braveApiKey = $state('');
  let openrouterApiKey = $state('');
  let opencodeApiKey = $state('');
  let embeddingModel = $state(data.keys.embeddingModel);
  let elevenlabsApiKey = $state('');

  let saving = $state(false);
  let saveMsg = $state('');

  let tavilyTest = $state<'idle' | 'testing' | 'pass' | 'fail'>('idle');
  let tavilyTestError = $state('');
  let braveTest = $state<'idle' | 'testing' | 'pass' | 'fail'>('idle');
  let braveTestError = $state('');
  let braveTestNote = $state('');
  let opencodeTest = $state<'idle' | 'testing' | 'pass' | 'fail'>('idle');
  let opencodeTestNote = $state('');

  async function saveKeys() {
    saving = true;
    saveMsg = '';
    try {
      const pending: Promise<Response>[] = [];

      const fileBody: Record<string, string> = { embeddingModel };
      if (tavilyApiKey) fileBody.tavilyApiKey = tavilyApiKey;
      // Only when something here changed: production cannot write keys.json, and
      // an unchanged save must not report the database keys as failed.
      if (tavilyApiKey || embeddingModel !== data.keys.embeddingModel) {
        pending.push(fetch(`/api/admin/deepdive/keys`, {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify(fileBody),
        }));
      }

      // These live in the database (app_settings), not keys.json.
      const settingsBody: Record<string, string> = {};
      if (openrouterApiKey) settingsBody.openrouterApiKey = openrouterApiKey;
      if (opencodeApiKey) settingsBody.opencodeApiKey = opencodeApiKey;
      if (braveApiKey) settingsBody.braveApiKey = braveApiKey;
      if (elevenlabsApiKey) settingsBody.elevenlabsApiKey = elevenlabsApiKey;
      if (Object.keys(settingsBody).length) {
        pending.push(fetch(`/api/admin/models/settings`, {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify(settingsBody),
        }));
      }

      const results = await Promise.all(pending);
      const allOk = results.every((r) => r.ok);

      if (allOk) {
        saveMsg = 'Saved — reload to refresh status badges';
        tavilyApiKey = '';
        braveApiKey = '';
        openrouterApiKey = '';
        opencodeApiKey = '';
        elevenlabsApiKey = '';
        setTimeout(() => (saveMsg = ''), 4000);
      } else {
        saveMsg = 'Save partially failed';
      }
    } finally {
      saving = false;
    }
  }

  async function testTavily() {
    tavilyTest = 'testing';
    tavilyTestError = '';
    try {
      const res = await fetch(`/api/admin/deepdive/test-tavily`, { method: 'POST' });
      const result = await res.json();
      if (result.success) tavilyTest = 'pass';
      else { tavilyTest = 'fail'; tavilyTestError = result.error ?? 'Unknown error'; }
    } catch (e: any) {
      tavilyTest = 'fail';
      tavilyTestError = e.message ?? 'Network error';
    }
  }

  /** Reads the plan's usage with the saved key, which spends nothing. */
  async function testOpencode() {
    opencodeTest = 'testing';
    opencodeTestNote = '';
    try {
      const res = await fetch(`/api/admin/models/opencode-go?fresh=1`);
      const result = await res.json();
      const rolling = result.usage?.windows?.find((w: { id: string }) => w.id === 'rolling');
      if (!result.configured) {
        opencodeTest = 'fail';
        opencodeTestNote = 'No key is saved yet. Save it first, then test.';
      } else if (result.problem) {
        opencodeTest = 'fail';
        opencodeTestNote = result.problem;
      } else {
        opencodeTest = 'pass';
        opencodeTestNote = rolling ? `${Math.round(rolling.usedPercent)}% of the 5 hour allowance used` : '';
      }
    } catch (e: any) {
      opencodeTest = 'fail';
      opencodeTestNote = e.message ?? 'Network error';
    }
  }

  async function testBrave() {
    braveTest = 'testing';
    braveTestError = '';
    braveTestNote = '';
    try {
      const res = await fetch(`/api/admin/deepdive/test-brave`, { method: 'POST' });
      const result = await res.json();
      if (result.success) {
        braveTest = 'pass';
        const m = result.monthly;
        if (m?.limit) braveTestNote = `${(m.remaining ?? 0).toLocaleString('en-GB')} of ${m.limit.toLocaleString('en-GB')} left this month`;
      } else { braveTest = 'fail'; braveTestError = result.error ?? 'Unknown error'; }
    } catch (e: any) {
      braveTest = 'fail';
      braveTestError = e.message ?? 'Network error';
    }
  }
</script>

<PageWrap>
  {#snippet head()}
    <PageHeader
      title="Provider keys"
      sub="One place to update OpenRouter, OpenCode Go, ElevenLabs, Tavily and Brave Search credentials. The test buttons try the key that is saved, so save a new one first."
    >
      {#snippet actions()}
        {#if saveMsg}<span class="save-msg">{saveMsg}</span>{/if}
        <button class="cta" onclick={saveKeys} disabled={saving}>{saving ? 'Saving…' : 'Save'}</button>
      {/snippet}
    </PageHeader>
  {/snippet}

  <SecretsNote />

  <!-- OpenRouter (primary LLM provider) -->
  <section class="nm-sec">
    <div class="nm-sec-hd">
      <span class="sr-label-tight">OpenRouter · LLM provider</span>
      <span class="nm-pill" data-state={data.keys.openrouterConfigured ? 'connected' : 'disconnected'}>
        {data.keys.openrouterConfigured ? `Configured · ${(data.keys as any).openrouterSource}` : 'Not set'}
      </span>
    </div>
    <p class="muted">Primary LLM provider — powers the /jkai orchestrator, deep-dive research, and all chat models (GLM via <code>z-ai/*</code> slugs). Also embeddings (pgvector fact dedup) and image generation (FLUX). Pick models + browse catalogue at <a class="link" href={`/admin/ai/models`}>/admin/ai/models</a>.</p>

    <div class="nm-form-row sr-grid" data-kind="cols">
      <label class="nm-field">
        <span class="sr-label-tight">API Key</span>
        <input class="nm-text-input" type="password" bind:value={openrouterApiKey}
          placeholder={data.keys.openrouterConfigured ? '********' : 'Enter API key'} />
      </label>
      <label class="nm-field">
        <span class="sr-label-tight">Embedding model</span>
        <input class="nm-text-input" type="text" bind:value={embeddingModel} />
      </label>
    </div>
  </section>

  <!-- OpenCode Go (subscription LLM provider) -->
  <section class="nm-sec" id="opencode-go">
    <div class="nm-sec-hd">
      <span class="sr-label-tight">OpenCode Go · DeepSeek subscription</span>
      <span class="nm-pill" data-state={data.keys.opencodeConfigured ? 'connected' : 'disconnected'}>
        {data.keys.opencodeConfigured ? `Configured · ${data.keys.opencodeSource}` : 'Not set'}
      </span>
    </div>
    <p class="muted">DeepSeek on a monthly plan. A key saved here is kept in the database and serves jkai and Workflows too; <code>OPENCODE_API_KEY</code> in the environment is the fallback. Wildmind keeps its own copy. Without a key, anything set to an OpenCode model is answered by the same model on OpenRouter. Pick models and see what is left at <a class="link" href="/admin/ai/models#opencode-go">/admin/ai/models</a>.</p>

    <label class="nm-field">
      <span class="sr-label-tight">API Key</span>
      <input class="nm-text-input" type="password" autocomplete="off" bind:value={opencodeApiKey}
        placeholder={data.keys.opencodeConfigured ? '********' : 'Enter API key'} />
    </label>
    <div class="test-row">
      <button class="nm-btn-ghost" onclick={testOpencode} disabled={opencodeTest === 'testing'}>
        {opencodeTest === 'testing' ? 'Testing…' : 'Test connection'}
      </button>
      {#if opencodeTest === 'pass'}<span class="result-ok">Pass{opencodeTestNote ? ` · ${opencodeTestNote}` : ''}</span>
      {:else if opencodeTest === 'fail'}<span class="result-bad">{opencodeTestNote}</span>
      {/if}
    </div>
  </section>

  <!-- ElevenLabs -->
  <section class="nm-sec">
    <div class="nm-sec-hd">
      <span class="sr-label-tight">ElevenLabs · TTS</span>
      <span class="nm-pill" data-state={data.keys.elevenlabsConfigured ? 'connected' : 'disconnected'}>
        {data.keys.elevenlabsConfigured ? 'Configured' : 'Not set'}
      </span>
    </div>
    <p class="muted">Used by the <code>generate_audio_tts</code> tool in /jkai. Voice/model tuned via <code>JKAI_TTS_VOICE</code> / <code>JKAI_TTS_MODEL</code> env vars.</p>

    <label class="nm-field">
      <span class="sr-label-tight">API Key</span>
      <input class="nm-text-input" type="password" bind:value={elevenlabsApiKey}
        placeholder={data.keys.elevenlabsConfigured ? '********' : 'Enter API key'} />
    </label>
  </section>

  <!-- Tavily -->
  <section class="nm-sec">
    <div class="nm-sec-hd">
      <span class="sr-label-tight">Tavily · Web search</span>
      <span class="nm-pill" data-state={data.keys.tavilyConfigured ? 'connected' : 'disconnected'}>
        {data.keys.tavilyConfigured ? 'Configured' : 'Not set'}
      </span>
    </div>
    <p class="muted">One of the two web search providers behind the search balancer — every search on the site (research, trips, wishlist, the chat and workflow search tools) goes to Tavily or Brave by how much of each allowance is left. Tavily also does page extraction, which Brave cannot. Usage of both at <a class="link" href={`/admin/ops/tavily`}>/admin/ops/tavily</a>.</p>

    <label class="nm-field">
      <span class="sr-label-tight">API Key</span>
      <input class="nm-text-input" type="password" bind:value={tavilyApiKey}
        placeholder={data.keys.tavilyConfigured ? '********' : 'Enter API key'} />
    </label>
    <div class="test-row">
      <button class="nm-btn-ghost" onclick={testTavily} disabled={tavilyTest === 'testing'}>
        {tavilyTest === 'testing' ? 'Testing…' : 'Test connection'}
      </button>
      {#if tavilyTest === 'pass'}<span class="result-ok">Pass</span>
      {:else if tavilyTest === 'fail'}<span class="result-bad">{tavilyTestError}</span>
      {/if}
    </div>
  </section>

  <!-- Brave Search -->
  <section class="nm-sec">
    <div class="nm-sec-hd">
      <span class="sr-label-tight">Brave Search · Web search</span>
      <span class="nm-pill" data-state={data.keys.braveConfigured ? 'connected' : 'disconnected'}>
        {data.keys.braveConfigured ? `Configured · ${data.keys.braveSource}` : 'Not set'}
      </span>
    </div>
    <p class="muted">The second provider behind the search balancer, with the larger monthly allowance, so it takes the larger share of searches. Searches that need a written answer or advanced depth go to Tavily first. A key saved here is kept in the database and serves Workflows too; <code>BRAVE_SEARCH_API_KEY</code> in the environment is the fallback.</p>

    <label class="nm-field">
      <span class="sr-label-tight">API Key</span>
      <input class="nm-text-input" type="password" bind:value={braveApiKey}
        placeholder={data.keys.braveConfigured ? '********' : 'Enter API key'} />
    </label>
    <div class="test-row">
      <button class="nm-btn-ghost" onclick={testBrave} disabled={braveTest === 'testing'}>
        {braveTest === 'testing' ? 'Testing…' : 'Test connection'}
      </button>
      {#if braveTest === 'pass'}<span class="result-ok">Pass{braveTestNote ? ` · ${braveTestNote}` : ''}</span>
      {:else if braveTest === 'fail'}<span class="result-bad">{braveTestError}</span>
      {/if}
    </div>
  </section>
</PageWrap>

<style>
  .muted { margin: 0; font-size: 0.85rem; color: var(--text-secondary); }
  .muted code {
    font-family: var(--font-mono);
    font-size: max(0.85em, var(--fs-label-xs));
    background: var(--code-bg);
    color: var(--code-text);
    padding: 0.08rem 0.38rem;
    border-radius: 0;
  }
  .link { color: var(--accent-text); text-decoration: underline; }
  .test-row { display: flex; gap: 0.7rem; align-items: center; }
  .result-ok { font-family: var(--font-mono); font-size: var(--fs-label-xs); color: var(--success); }
  .result-bad { font-family: var(--font-mono); font-size: var(--fs-label-xs); color: var(--error); }
  .save-msg { font-family: var(--font-mono); font-size: var(--fs-label-xs); color: var(--on-ink-70); }
</style>
