<svelte:head><title>Devices — Admin</title></svelte:head>
<script lang="ts">
  import PageWrap from '$lib/components/admin/PageWrap.svelte';
  import PageHeader from '$lib/components/admin/PageHeader.svelte';
  import Phones from './Phones.svelte';
  import Tvs from './Tvs.svelte';

  let { data, form } = $props();
</script>

<PageWrap>
  {#snippet head()}
    <PageHeader
      title="Devices"
      sub="Every phone with the app, and every TV that can host a games night."
    />
  {/snippet}

  <nav class="nm-tabs" aria-label="Devices">
    <a class="nm-tab" class:active={!data.tvs} aria-current={data.tvs ? undefined : 'page'} href="/admin/access/app" data-sveltekit-noscroll>Phones</a>
    <a class="nm-tab" class:active={!!data.tvs} aria-current={data.tvs ? 'page' : undefined} href="?tab=tvs" data-sveltekit-noscroll>TVs</a>
  </nav>

  {#if data.tvs}
    <Tvs data={data.tvs} {form} />
  {:else if data.phones}
    <Phones data={data.phones} {form} />
  {/if}
</PageWrap>
