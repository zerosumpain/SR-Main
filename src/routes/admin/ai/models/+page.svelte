<script lang="ts">
  import ModelRouting from '$lib/components/admin/models/ModelRouting.svelte';
  import OpenRouterConfigPanel from '$lib/components/admin/OpenRouterConfigPanel.svelte';
  import CodexConfigPanel from '$lib/components/admin/CodexConfigPanel.svelte';
  import OpencodeGoConfigPanel from '$lib/components/admin/OpencodeGoConfigPanel.svelte';
  import OpenRouterModelBrowser from '$lib/components/admin/OpenRouterModelBrowser.svelte';
  import PageWrap from '$lib/components/admin/PageWrap.svelte';
  import PageHeader from '$lib/components/admin/PageHeader.svelte';

  let { data } = $props();
</script>

<svelte:head><title>Models — Admin</title></svelte:head>

<PageWrap width="wide">
  {#snippet head()}
    <PageHeader
      title="Models"
      sub="The site default answers any job that has no model of its own. Routing, while it is on, picks the model for a new jkai chat, a WhatsApp group and reading pictures."
    />
  {/snippet}

  <nav class="nm-tabs" aria-label="Models">
    <a class="nm-tab" class:active={!data.routing} aria-current={data.routing ? undefined : 'page'} href="/admin/ai/models" data-sveltekit-noscroll>Catalogue</a>
    <a class="nm-tab" class:active={!!data.routing} aria-current={data.routing ? 'page' : undefined} href="?tab=routing" data-sveltekit-noscroll>Routing</a>
  </nav>

  {#if data.routing}
    <ModelRouting routing={data.routing} />
  {:else}
  <p class="tab-lede">
    Three providers: OpenRouter, billed per token; Codex, on the ChatGPT Pro subscription through the local bridge; and
    OpenCode Go, DeepSeek on a monthly plan. Set the site default and the chat alternate from the table. The best-combo
    score blends tool use, price and speed. What each job runs on now, and what it costs, is on
    <a href="/admin/ops/costs">Spend</a>.
  </p>
  <div class="model-stack">
    <OpenRouterModelBrowser
      defaultModelId={data.chat.defaultModelId}
      chatAltOpenRouterModelId={data.chat.altOpenRouterModelId}
    />
    <OpenRouterConfigPanel
      configured={data.openrouterKey.configured}
      source={data.openrouterKey.source}
      modelCount={data.modelCount}
    />
    <CodexConfigPanel
      enabled={data.codex.enabled}
      health={data.codex.health}
      modelCount={data.codex.modelCount}
    />
    <OpencodeGoConfigPanel status={data.opencodeGo} defaultModelId={data.chat.defaultModelId} />
  </div>
  {/if}
</PageWrap>

<style>
  .tab-lede { font-size: 0.85rem; color: var(--text-secondary); margin: 0 0 0.8rem; }
  .tab-lede a { color: var(--accent-text); }
  .model-stack { display: flex; flex-direction: column; gap: 1rem; }
</style>
