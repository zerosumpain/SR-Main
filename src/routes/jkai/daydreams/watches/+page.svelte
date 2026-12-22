<script lang="ts">
  import type { PageData } from './$types';
  import LoadErrorCard from '$lib/components/jkai/daydream/hub/LoadErrorCard.svelte';
  import WatchesPanel from '$lib/components/jkai/daydream/WatchesPanel.svelte';

  let { data }: { data: PageData } = $props();
</script>

<section class="band">
  <div class="inner">
    {#if data.loadError}
      <LoadErrorCard kicker="Your watches did not load" message={data.loadError} />
    {:else}
      <WatchesPanel watches={data.monitors} />
    {/if}
  </div>
</section>

<style>
  .band {
    --band-y-section: 28px;
  }
</style>
