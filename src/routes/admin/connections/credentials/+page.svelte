<svelte:head><title>Keys — Admin</title></svelte:head>
<script lang="ts">
  import type { PageData } from './$types';
  import ApiKeys from '$lib/components/admin/keys/ApiKeys.svelte';
  import PageHeader from '$lib/components/admin/PageHeader.svelte';
  import PageWrap from '$lib/components/admin/PageWrap.svelte';
  import ProviderKeys from '$lib/components/admin/keys/ProviderKeys.svelte';
  import SourceKeys from '$lib/components/admin/keys/SourceKeys.svelte';
  import WorkflowSignIns from '$lib/components/admin/keys/WorkflowSignIns.svelte';
  import { fileKeys } from '$lib/components/admin/keys/file-keys';
  import type { Secret } from '$lib/components/admin/keys/types';

  let { data }: { data: PageData } = $props();

  // Changed by the third group, and read again when the first saves a key one of these points at.
  let secrets = $derived<Secret[]>(data.secrets);
  const uses = $derived(fileKeys(secrets).uses);
  let apiKeys = $state<ReturnType<typeof ApiKeys>>();
</script>

<!-- Three stores with different rules, so three groups: a key is saved where it is shown. -->
<PageWrap>
  {#snippet head()}
    <PageHeader
      title="Keys"
      sub="Every key and sign-in the site holds. A saved value is never shown again; replace it here when it changes."
    />
  {/snippet}

  <nav class="nm-tabs" aria-label="On this page">
    <a class="nm-tab" href="#site-keys">The site’s own</a>
    <a class="nm-tab" href="#research-sources">Research sources</a>
    <a class="nm-tab" href="#workflow-sign-ins">Workflows</a>
    <a class="nm-tab" href="#api-keys">Other APIs</a>
  </nav>

  <ProviderKeys keys={data.keys} {uses} onedit={(handle) => apiKeys?.edit(handle)} />
  <SourceKeys saved={data.sourceKeysSet} />
  <WorkflowSignIns grouped={data.grouped} adapters={data.adapters} />
  <ApiKeys
    bind:this={apiKeys}
    bind:secrets
    refSources={data.refSources}
    credentialSpecs={data.credentialSpecs}
    truelayerLink={data.truelayerLink}
  />
</PageWrap>
