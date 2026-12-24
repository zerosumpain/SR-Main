<svelte:head><title>Spend — Admin</title></svelte:head>
<script lang="ts">
  import PageWrap from '$lib/components/admin/PageWrap.svelte';
  import PageHeader from '$lib/components/admin/PageHeader.svelte';
  import Spend from './Spend.svelte';
  import RunLog from './RunLog.svelte';

  let { data } = $props();
</script>

<PageWrap width="wide">
  {#snippet head()}
    <PageHeader
      title="Spend"
      sub="Every model call the site and its engines make: what each job costs, how much of the provider's bill that covers, and what to change."
    />
  {/snippet}

  <nav class="nm-tabs" aria-label="Spend">
    <a class="nm-tab" class:active={!data.runs} aria-current={data.runs ? undefined : 'page'} href="/admin/ops/costs" data-sveltekit-noscroll>Spend</a>
    <a class="nm-tab" class:active={!!data.runs} aria-current={data.runs ? 'page' : undefined} href="?tab=runs" data-sveltekit-noscroll>Run log</a>
  </nav>

  {#if data.runs}
    <RunLog data={data.runs} />
  {:else if data.spend}
    <Spend data={data.spend} />
  {/if}
</PageWrap>
